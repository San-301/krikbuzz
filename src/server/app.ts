import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join, resolve } from 'node:path';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { BUCKETS } from '../shared/types';
import { AIService, buildFacts } from './ai';
import { createRequireAuth, hashPassword, newUserId, requireAdmin, signToken, verifyPassword } from './auth';
import { userPublic } from './db';
import { DEMO_MATCH } from './demo';
import { loadConfig, type AppConfig } from './env';
import { asyncHandler, errorHandler, HttpError } from './http';
import { createHub, type EventHub } from './hub';
import { LLMClient } from './llm';
import { MemoryRateLimiter, RedisRateLimiter, type RateLimiter } from './rateLimit';
import { fallbackSnapshot, MatchSimulator } from './simulator';
import { createStore, type DataStore } from './storage';
import { attachWebSocket, type WsAttachment } from './ws';

const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60, 'Name is too long'),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128, 'Password is too long'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required').max(128),
});

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(0).max(1000),
  bucket: z.enum(BUCKETS),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(500, 'Message must be 500 characters or less'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Ask a question').max(500, 'Question must be 500 characters or less'),
});

const simulateSchema = z.object({
  action: z.enum(['ball', 'step', 'start', 'stop']).optional(),
});

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, issue?.message || 'Invalid request body', 'VALIDATION_ERROR');
  }
  return result.data;
}

export interface CreateOptions extends Partial<AppConfig> {
  autoSimulator?: boolean;
  simulatorLeader?: boolean;
  seedAdmin?: boolean;
}

export interface Krikbuzz {
  app: Express;
  server: Server;
  config: AppConfig;
  store: DataStore;
  hub: EventHub;
  ai: AIService;
  simulator: MatchSimulator;
  rateLimiter: RateLimiter;
  listen: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  close: () => Promise<void>;
}

export async function createKrikbuzz(options: CreateOptions = {}): Promise<Krikbuzz> {
  const base = loadConfig();
  const { autoSimulator, simulatorLeader, seedAdmin = true, ...overrides } = options;
  const config: AppConfig = { ...base, ...overrides };

  const store = await createStore(config);
  await store.ensureMatch(DEMO_MATCH);

  if (seedAdmin) {
    const existing = await store.getUserByEmail(config.adminEmail);
    if (!existing) {
      await store.createUser({
        id: newUserId(),
        email: config.adminEmail,
        passwordHash: await hashPassword(config.adminPassword),
        name: config.adminName,
        role: 'admin',
        createdAt: new Date().toISOString(),
      });
    } else if (existing.role !== 'admin') {
      await store.setUserRole(existing.id, 'admin');
    }
  }

  const hub = await createHub(config.redisUrl);
  const ai = new AIService(new LLMClient(config.llm));
  const lead = simulatorLeader ?? config.simulatorEnabled;
  const auto = autoSimulator ?? config.simulatorEnabled;
  const simulator = new MatchSimulator(store, hub, ai, {
    match: DEMO_MATCH,
    tickMs: config.simTickMs,
    leader: lead,
    auto,
  });
  await simulator.initialize();

  const rateLimiter: RateLimiter = hub.kind === 'redis' && hub.commandClient
    ? new RedisRateLimiter(hub.commandClient)
    : new MemoryRateLimiter();

  const requireAuth = createRequireAuth(store, config.jwtSecret);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()) }));
  app.use(express.json({ limit: '32kb' }));

  const ensureMatchSnapshot = async (matchId: string) => {
    const row = await store.getMatchRow(matchId);
    if (!row) throw new HttpError(404, 'Match not found', 'MATCH_NOT_FOUND');
    const snapshot = (await store.getSnapshot(matchId)) ?? fallbackSnapshot(row);
    return { row, snapshot };
  };

  // ---------- Health and metadata ----------

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      llm: ai.info(),
      realtime: { transport: 'websocket', hub: hub.kind },
      storage: { engine: store.kind },
      simulator: { tickMs: config.simTickMs, leader: simulator.isLeader },
      buckets: BUCKETS,
      scoring: { exact: 10, adjacent: 3 },
    });
  });

  // ---------- Auth ----------

  app.post('/api/auth/signup', asyncHandler(async (req, res) => {
    const body = parseBody(signupSchema, req.body);
    if (await store.getUserByEmail(body.email)) {
      throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
    }
    const row = await store.createUser({
      id: newUserId(),
      email: body.email,
      passwordHash: await hashPassword(body.password),
      name: body.name,
      // Role is always fan on signup. Admin is seeded by the server or changed in storage.
      role: 'fan',
      createdAt: new Date().toISOString(),
    });
    const user = userPublic(row);
    res.status(201).json({ token: signToken(user, config.jwtSecret), user });
  }));

  app.post('/api/auth/login', asyncHandler(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    const row = await store.getUserByEmail(body.email);
    const ok = row ? await verifyPassword(body.password, row.password_hash) : false;
    if (!row || !ok) throw new HttpError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    const user = userPublic(row);
    res.json({ token: signToken(user, config.jwtSecret), user });
  }));

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // ---------- Matches ----------

  app.get('/api/matches', asyncHandler(async (_req, res) => {
    const rows = await store.listMatchRows();
    const matches = await Promise.all(
      rows.map(async (row) => (await store.getSnapshot(row.id)) ?? fallbackSnapshot(row)),
    );
    res.json({ matches });
  }));

  app.get('/api/matches/:id', asyncHandler(async (req, res) => {
    const { snapshot } = await ensureMatchSnapshot(req.params.id);
    res.json({ match: snapshot });
  }));

  app.get('/api/matches/:id/balls', asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    let since = 0;
    if (req.query.since !== undefined) {
      const raw = Array.isArray(req.query.since) ? req.query.since[0] : req.query.since;
      if (!/^\d+$/.test(String(raw))) {
        throw new HttpError(400, 'since must be a non-negative integer', 'VALIDATION_ERROR');
      }
      since = Number(raw);
      if (!Number.isSafeInteger(since)) throw new HttpError(400, 'since is too large', 'VALIDATION_ERROR');
    }
    res.json({ balls: await store.getBallsSince(req.params.id, since) });
  }));

  // ---------- Predictions ----------

  app.post('/api/matches/:id/predictions', requireAuth, asyncHandler(async (req, res) => {
    const body = parseBody(predictionSchema, req.body);
    const user = req.user!;
    const matchRow = await store.getMatchRow(req.params.id);
    if (!matchRow) throw new HttpError(404, 'Match not found', 'MATCH_NOT_FOUND');

    // Both this transaction and the simulator's ball transaction lock the match_state row.
    // The open target is read under that lock, so a prediction cannot slip in after the over starts.
    const result = await store.transaction(async (tx) => {
      const snapshot = (await tx.getSnapshotForUpdate(req.params.id)) ?? fallbackSnapshot(matchRow);
      const target = snapshot.predictionTarget;
      if (!target) {
        throw new HttpError(409, 'Predictions are closed. Wait for the next over.', 'PREDICTIONS_CLOSED');
      }
      if (body.innings !== target.innings || body.over !== target.over) {
        throw new HttpError(
          409,
          `This over is locked or not open. The open target is innings ${target.innings}, over ${target.over}.`,
          'OVER_LOCKED',
          { target },
        );
      }
      const existing = await tx.getPrediction(req.params.id, snapshot.cycle, user.id, body.innings, body.over);
      if (existing) {
        throw new HttpError(409, 'You already predicted this over.', 'ALREADY_PREDICTED', { prediction: existing });
      }
      const prediction = await tx.insertPrediction({
        matchId: req.params.id,
        cycle: snapshot.cycle,
        userId: user.id,
        innings: body.innings,
        over: body.over,
        bucket: body.bucket,
        createdAt: new Date().toISOString(),
      });
      return { prediction, target };
    });
    res.status(201).json(result);
  }));

  app.get('/api/matches/:id/predictions/me', requireAuth, asyncHandler(async (req, res) => {
    const { snapshot } = await ensureMatchSnapshot(req.params.id);
    res.json({
      predictions: await store.getMyPredictions(req.params.id, req.user!.id, snapshot.cycle),
      target: snapshot.predictionTarget,
      cycle: snapshot.cycle,
    });
  }));

  app.get('/api/matches/:id/leaderboard', asyncHandler(async (req, res) => {
    const { snapshot } = await ensureMatchSnapshot(req.params.id);
    res.json({ leaderboard: await store.getLeaderboard(req.params.id), cycle: snapshot.cycle });
  }));

  // ---------- Chat ----------

  app.get('/api/matches/:id/chat', asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    const raw = Number(req.query.limit || 60);
    const limit = Number.isFinite(raw) ? raw : 60;
    res.json({ messages: await store.listChat(req.params.id, limit) });
  }));

  app.post('/api/matches/:id/chat', requireAuth, asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    const body = parseBody(chatSchema, req.body);
    const user = req.user!;
    const text = body.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (!text) throw new HttpError(400, 'Message cannot be empty', 'VALIDATION_ERROR');

    // 1. AI moderation. Blocked messages never consume a fan's rate-limit allowance.
    const moderation = await ai.moderate(text);
    if (moderation.blocked) {
      throw new HttpError(422, 'Message blocked by AI moderation.', 'MODERATION_BLOCKED', {
        reason: moderation.reason || 'Abusive language is not allowed in fan chat.',
      });
    }

    // 2. Sliding-window rate limit: 5 accepted messages per 10 seconds, per fan and match.
    const limit = await rateLimiter.consume(`chat:${req.params.id}:${user.id}`, 5, 10_000);
    if (!limit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpError(429, 'Slow down. You can send 5 messages every 10 seconds.', 'RATE_LIMITED', {
        retryAfterMs: limit.retryAfterMs,
      });
    }

    const message = await store.insertChat({
      matchId: req.params.id,
      userId: user.id,
      text,
      createdAt: new Date().toISOString(),
    });
    hub.publish({ type: 'chat', ...message });
    res.status(201).json({ message });
  }));

  // ---------- Ask the Match ----------

  app.post('/api/matches/:id/ask', asyncHandler(async (req, res) => {
    const { snapshot } = await ensureMatchSnapshot(req.params.id);
    const body = parseBody(askSchema, req.body);
    const facts = await buildFacts(store, req.params.id, snapshot);
    if (!facts) throw new HttpError(409, 'Match data is not ready yet', 'MATCH_NOT_READY');
    const result = await ai.answer(body.question, facts);
    res.json({ answer: result.answer, source: result.source });
  }));

  // ---------- Admin simulation ----------

  app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    const body = parseBody(simulateSchema, req.body);
    const action = body.action || 'ball';

    if (action === 'stop' || action === 'start') {
      if (!simulator.isLeader) {
        throw new HttpError(409, 'The simulator runs on another instance.', 'SIMULATOR_REMOTE');
      }
      simulator.setAuto(action === 'start');
      res.json({ ok: true, action, auto: action === 'start' });
      return;
    }

    if (!simulator.isLeader) {
      throw new HttpError(409, 'The simulator runs on another instance.', 'SIMULATOR_REMOTE');
    }
    let ball;
    try {
      ball = await simulator.deliverNow();
    } catch (err) {
      throw new HttpError(503, err instanceof Error ? err.message : 'Simulator unavailable', 'SIMULATOR_UNAVAILABLE');
    }
    const row = await store.getMatchRow(req.params.id);
    const match = (await store.getSnapshot(req.params.id)) ?? (row ? fallbackSnapshot(row) : null);
    res.json({ ok: true, ball, match });
  }));

  // ---------- AI summaries (bonus) ----------

  app.get('/api/matches/:id/summary/latest', asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    res.json({ summary: await store.getLatestSummary(req.params.id) });
  }));

  // ---------- API 404 and static web app ----------

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
  });

  const webDist = resolve(process.cwd(), 'dist/web');
  const indexFile = join(webDist, 'index.html');
  if (existsSync(indexFile)) {
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(indexFile);
    });
  }

  app.use(errorHandler);

  const server = createServer(app);
  const ws = attachWebSocket(server, store, hub);
  let wsClosed = false;
  let closed = false;

  const listen = (port = config.port, host = config.host): Promise<{ port: number; host: string }> =>
    new Promise((resolveListen, rejectListen) => {
      const onError = (err: Error) => rejectListen(err);
      server.once('error', onError);
      server.listen(port, host, () => {
        server.off('error', onError);
        simulator.start();
        const address = server.address();
        const actualPort = typeof address === 'object' && address ? address.port : port;
        resolveListen({ port: actualPort, host });
      });
    });

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    simulator.stop();
    rateLimiter.close?.();
    if (!wsClosed) {
      wsClosed = true;
      await ws.close();
    }
    await new Promise<void>((resolveClose) => {
      if (!server.listening) {
        resolveClose();
        return;
      }
      server.close(() => resolveClose());
    });
    await hub.close();
    await store.close();
  };

  return { app, server, config, store, hub, ai, simulator, rateLimiter, listen, close };
}
