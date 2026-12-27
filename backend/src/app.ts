import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join, resolve } from 'node:path';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  BUCKETS,
  type MatchResult,
  type MyStats,
  type PlayerOfTheMatch,
  type ResultRecord,
  type ScorecardData,
  type SeriesSummary,
} from '../../shared/types';
import { AIService, buildFacts } from './ai';
import { buildFixturePreview, buildResultRecap } from './content';
import { getPlayerById, getRankings, listPlayers, RANKING_CATEGORIES, RANKING_FORMATS } from './cricketData';
import { getTeamById, listTeams } from './teamsData';
import { getMatchSquads } from './squadsData';
import { pickPlayerOfTheMatch } from './playerOfTheMatch';
import { computeGlobalLeaderboard } from './globalBoard';
import { buildScorecard } from './scorecard';
import { createRequireAuth, hashPassword, newUserId, requireAdmin, signToken, verifyPassword } from './auth';
import { userPublic } from './db';
import { DEMO_MATCH_ID, MATCH_SEEDS, SERIES, UPCOMING_FIXTURES } from './demo';
import type { FinishedCycleRow } from './db';
import { loadConfig, type AppConfig } from './env';
import { asyncHandler, errorHandler, HttpError } from './http';
import { createHub, type EventHub } from './hub';
import { LLMClient } from './llm';
import { WebPushNotifier, type PushNotifier } from './push';
import { MemoryRateLimiter, RedisRateLimiter, type RateLimiter } from './rateLimit';
import { dueFixtureReminders } from './reminders';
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

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(10).max(512),
  }),
  /** Matches this browser wants wicket alerts for. Empty means no match alerts. */
  matchIds: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
});

const pushUnsubscribeSchema = z.object({
  endpoint: z.string().min(1).max(2048),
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
  /** Test seam: replace the Web Push sender with a stub. */
  pushNotifier?: PushNotifier;
}

export interface Krikbuzz {
  app: Express;
  server: Server;
  config: AppConfig;
  store: DataStore;
  hub: EventHub;
  ai: AIService;
  push: PushNotifier;
  /** The demo match simulator. Extra matches live in `simulators`. */
  simulator: MatchSimulator;
  simulators: Map<string, MatchSimulator>;
  rateLimiter: RateLimiter;
  listen: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  close: () => Promise<void>;
}

export async function createKrikbuzz(options: CreateOptions = {}): Promise<Krikbuzz> {
  const base = loadConfig();
  const { autoSimulator, simulatorLeader, seedAdmin = true, pushNotifier, ...overrides } = options;
  const config: AppConfig = { ...base, ...overrides };

  const store = await createStore(config);
  for (const seed of MATCH_SEEDS) await store.ensureMatch(seed);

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
  const push = pushNotifier ?? new WebPushNotifier(store, config.push);
  const lead = simulatorLeader ?? config.simulatorEnabled;
  const auto = autoSimulator ?? config.simulatorEnabled;
  const simulators = new Map<string, MatchSimulator>();
  for (const seed of MATCH_SEEDS) {
    const sim = new MatchSimulator(store, hub, ai, {
      match: seed,
      tickMs: config.simTickMs,
      leader: lead,
      auto,
      onWicket: (ball) => push.notifyWicket(ball),
    });
    simulators.set(seed.id, sim);
    await sim.initialize();
  }
  const simulator = simulators.get(DEMO_MATCH_ID)!;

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
      push: { configured: push.configured, publicKey: push.publicKey },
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

  const seedById = new Map(MATCH_SEEDS.map((seed) => [seed.id, seed]));
  const previewCache = new Map<string, { signature: string; text: string; source: 'data' | 'llm' }>();
  const recapCache = new Map<string, { text: string; source: 'data' | 'llm' }>();

  const toResultRecord = (row: FinishedCycleRow): ResultRecord | null => {
    if (!row.result || !row.ended_at) return null;
    let parsed: MatchResult;
    try {
      parsed = JSON.parse(row.result) as MatchResult;
    } catch {
      return null;
    }
    if (!parsed || typeof parsed.text !== 'string') return null;
    const seed = seedById.get(row.match_id);
    return {
      id: `${row.match_id}:${row.cycle}`,
      matchId: row.match_id,
      cycle: row.cycle,
      title: seed?.title ?? row.match_id,
      homeTeam: seed?.homeTeam ?? 'Home team',
      awayTeam: seed?.awayTeam ?? 'Away team',
      venue: seed?.venue ?? '',
      format: seed?.format ?? 'Krikbuzz T10',
      seriesId: seed?.seriesId ?? 'world-series',
      seriesName: seed?.seriesName ?? 'Krikbuzz T10 World Series',
      result: parsed,
      endedAt: row.ended_at,
      squads: seed ? getMatchSquads(seed.homeTeam, seed.awayTeam) : null,
    };
  };

  const scorecardFor = async (matchId: string, cycle: number, phase: 'live' | 'finished'): Promise<ScorecardData> => {
    const seed = seedById.get(matchId);
    const balls = await store.getCycleBalls(matchId, cycle);
    return buildScorecard({
      matchId,
      cycle,
      phase,
      homeTeam: seed?.homeTeam ?? 'Home team',
      awayTeam: seed?.awayTeam ?? 'Away team',
      homePlayers: seed?.homePlayers ?? [],
      awayPlayers: seed?.awayPlayers ?? [],
      balls,
    });
  };

  // A finished cycle never changes, so its player of the match is cached after the first read.
  const playerOfMatchCache = new Map<string, PlayerOfTheMatch | null>();
  const withPlayerOfTheMatch = async (record: ResultRecord): Promise<ResultRecord> => {
    const key = `${record.matchId}:${record.cycle}`;
    let best = playerOfMatchCache.get(key);
    if (best === undefined) {
      try {
        const scorecard = await scorecardFor(record.matchId, record.cycle, 'finished');
        best = pickPlayerOfTheMatch(scorecard, record.result.winnerTeam);
        playerOfMatchCache.set(key, best);
      } catch {
        // Do not cache a failed read, so the next request can try again.
        return { ...record, playerOfTheMatch: null };
      }
    }
    return { ...record, playerOfTheMatch: best };
  };

  const listResults = async (limit: number): Promise<ResultRecord[]> => {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit) || 20));
    const rows = await store.listFinishedCycles(safeLimit);
    const records = rows.map(toResultRecord).filter((record): record is ResultRecord => record !== null);
    return Promise.all(records.map(withPlayerOfTheMatch));
  };

  app.get('/api/matches/:id/squads', asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    const seed = seedById.get(req.params.id);
    if (!seed) throw new HttpError(404, 'Match not found', 'MATCH_NOT_FOUND');
    res.json({ squads: getMatchSquads(seed.homeTeam, seed.awayTeam) });
  }));

  app.get('/api/results', asyncHandler(async (req, res) => {
    const limit = Number(req.query.limit || 20);
    res.json({ results: await listResults(limit) });
  }));

  app.get('/api/results/:matchId/:cycle', asyncHandler(async (req, res) => {
    const rawCycle = req.params.cycle;
    if (!/^\d+$/.test(rawCycle)) throw new HttpError(400, 'cycle must be a non-negative integer', 'VALIDATION_ERROR');
    const cycle = Number(rawCycle);
    const record = (await listResults(50)).find((item) => item.matchId === req.params.matchId && item.cycle === cycle);
    if (!record) throw new HttpError(404, 'Result not found', 'RESULT_NOT_FOUND');
    const scorecard = await scorecardFor(record.matchId, record.cycle, 'finished');
    const cacheKey = `${record.matchId}:${record.cycle}`;
    let recap = recapCache.get(cacheKey);
    if (!recap) {
      const { facts, instant } = buildResultRecap(record, scorecard);
      recap = await ai.recap(instant, facts);
      recapCache.set(cacheKey, recap);
    }
    res.json({ result: record, scorecard, recap });
  }));

  app.get('/api/upcoming', (_req, res) => {
    res.json({ upcoming: UPCOMING_FIXTURES });
  });

  app.get('/api/upcoming/:id/preview', asyncHandler(async (req, res) => {
    const fixture = UPCOMING_FIXTURES.find((item) => item.id === req.params.id);
    if (!fixture) throw new HttpError(404, 'Upcoming match not found', 'FIXTURE_NOT_FOUND');
    const results = await listResults(50);
    const signature = `${fixture.id}:${results.length}:${results[0]?.endedAt ?? ''}`;
    const cached = previewCache.get(fixture.id);
    if (cached && cached.signature === signature) {
      res.json({ fixtureId: fixture.id, text: cached.text, source: cached.source });
      return;
    }
    const { facts, instant } = buildFixturePreview(fixture, results);
    const preview = await ai.preview(instant, facts);
    // Only cache generated text. The instant facts fallback is cheap to rebuild and should not stick after an error.
    if (preview.source === 'llm') previewCache.set(fixture.id, { signature, ...preview });
    res.json({ fixtureId: fixture.id, text: preview.text, source: preview.source });
  }));

  // ---------- ICC rankings and player profiles ----------

  app.get('/api/rankings', (req, res) => {
    const rawGender = typeof req.query.gender === 'string' ? req.query.gender : 'men';
    if (rawGender !== 'men' && rawGender !== 'women') {
      throw new HttpError(400, 'gender must be men or women', 'VALIDATION_ERROR');
    }
    const defaultFormat = rawGender === 'women' ? 'ODI' : 'Test';
    const rawFormat = typeof req.query.format === 'string' ? req.query.format : defaultFormat;
    if (!RANKING_FORMATS.includes(rawFormat as (typeof RANKING_FORMATS)[number])) {
      throw new HttpError(400, `format must be one of: ${RANKING_FORMATS.join(', ')}`, 'VALIDATION_ERROR');
    }
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : 'batting';
    if (!RANKING_CATEGORIES.includes(rawCategory as (typeof RANKING_CATEGORIES)[number])) {
      throw new HttpError(400, `category must be one of: ${RANKING_CATEGORIES.join(', ')}`, 'VALIDATION_ERROR');
    }
    res.json(getRankings(
      rawGender,
      rawFormat as (typeof RANKING_FORMATS)[number],
      rawCategory as (typeof RANKING_CATEGORIES)[number],
    ));
  });

  app.get('/api/players', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json({ players: listPlayers(q) });
  });

  app.get('/api/players/:id', (req, res) => {
    const player = getPlayerById(req.params.id);
    if (!player) throw new HttpError(404, 'Player not found', 'PLAYER_NOT_FOUND');
    res.json({ player });
  });

  // ---------- Teams ----------

  app.get('/api/teams', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json({ teams: listTeams(q) });
  });

  app.get('/api/teams/:id', (req, res) => {
    const team = getTeamById(req.params.id);
    if (!team) throw new HttpError(404, 'Team not found', 'TEAM_NOT_FOUND');
    res.json({ team });
  });

  app.get('/api/series', asyncHandler(async (_req, res) => {
    const recent = await listResults(200);
    const series: SeriesSummary[] = SERIES.map((item) => ({
      id: item.id,
      name: item.name,
      format: item.format,
      liveMatchIds: MATCH_SEEDS.filter((seed) => seed.seriesId === item.id).map((seed) => seed.id),
      upcoming: UPCOMING_FIXTURES.filter((fx) => fx.seriesId === item.id),
      recent: recent.filter((record) => record.seriesId === item.id).slice(0, 20),
    }));
    res.json({ series });
  }));

  app.get('/api/matches/:id/scorecard', asyncHandler(async (req, res) => {
    const { snapshot } = await ensureMatchSnapshot(req.params.id);
    res.json({ scorecard: await scorecardFor(req.params.id, snapshot.cycle, snapshot.phase) });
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

  app.get('/api/leaderboard/global', asyncHandler(async (_req, res) => {
    const rows = await store.listLeaderboardPicks();
    res.json({ leaderboard: computeGlobalLeaderboard(rows) });
  }));

  app.get('/api/me/summary', requireAuth, asyncHandler(async (req, res) => {
    const user = req.user!;
    const picks = await store.getMyPicks(user.id, 50);
    const leaderboard = computeGlobalLeaderboard(await store.listLeaderboardPicks());
    const entry = leaderboard.find((item) => item.userId === user.id);
    const stats: MyStats = entry
      ? {
        total: entry.scored + entry.pending,
        scored: entry.scored,
        pending: entry.pending,
        points: entry.score,
        correct: entry.correct,
        adjacent: entry.adjacent,
        streak: entry.streak,
        rank: entry.rank,
      }
      : { total: picks.length, scored: 0, pending: picks.length, points: 0, correct: 0, adjacent: 0, streak: 0, rank: null };
    res.json({ picks, stats, leaderboard });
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
    const target = simulators.get(req.params.id);
    if (!target) throw new HttpError(404, 'No simulator runs for this match', 'SIMULATOR_NOT_FOUND');

    if (action === 'stop' || action === 'start') {
      if (!target.isLeader) {
        throw new HttpError(409, 'The simulator runs on another instance.', 'SIMULATOR_REMOTE');
      }
      target.setAuto(action === 'start');
      res.json({ ok: true, action, auto: action === 'start' });
      return;
    }

    if (!target.isLeader) {
      throw new HttpError(409, 'The simulator runs on another instance.', 'SIMULATOR_REMOTE');
    }
    let ball;
    try {
      ball = await target.deliverNow();
    } catch (err) {
      throw new HttpError(503, err instanceof Error ? err.message : 'Simulator unavailable', 'SIMULATOR_UNAVAILABLE');
    }
    const row = await store.getMatchRow(req.params.id);
    const match = (await store.getSnapshot(req.params.id)) ?? (row ? fallbackSnapshot(row) : null);
    res.json({ ok: true, ball, match });
  }));

  // ---------- Cycle balls (replay) ----------

  app.get('/api/matches/:id/cycles/:cycle/balls', asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    const rawCycle = req.params.cycle;
    if (!/^\d+$/.test(rawCycle)) throw new HttpError(400, 'cycle must be a non-negative integer', 'VALIDATION_ERROR');
    const cycle = Number(rawCycle);
    res.json({ balls: await store.getCycleBalls(req.params.id, cycle) });
  }));

  // ---------- Admin console ----------

  app.get('/api/admin/users', requireAuth, requireAdmin, asyncHandler(async (_req, res) => {
    const users = await store.listUsers();
    res.json({ users: users.map(userPublic) });
  }));

  app.get('/api/admin/chat', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
    const matchId = typeof req.query.matchId === 'string' ? req.query.matchId : '';
    if (!matchId) throw new HttpError(400, 'matchId is required', 'VALIDATION_ERROR');
    await ensureMatchSnapshot(matchId);
    res.json({ messages: await store.listChat(matchId, 200) });
  }));

  app.get('/api/admin/predictions', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
    const matchId = typeof req.query.matchId === 'string' ? req.query.matchId : '';
    if (!matchId) throw new HttpError(400, 'matchId is required', 'VALIDATION_ERROR');
    await ensureMatchSnapshot(matchId);
    res.json({ predictions: await store.listPredictions(matchId) });
  }));

  app.post('/api/matches/:id/reset-cycle', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
    await ensureMatchSnapshot(req.params.id);
    const target = simulators.get(req.params.id);
    if (!target) throw new HttpError(404, 'No simulator runs for this match', 'SIMULATOR_NOT_FOUND');
    if (!target.isLeader) throw new HttpError(409, 'The simulator runs on another instance.', 'SIMULATOR_REMOTE');
    await target.resetCycle();
    const row = await store.getMatchRow(req.params.id);
    const match = row ? ((await store.getSnapshot(req.params.id)) ?? fallbackSnapshot(row)) : null;
    res.json({ ok: true, match });
  }));

  // ---------- Web Push wicket alerts ----------

  app.post('/api/push/subscribe', requireAuth, asyncHandler(async (req, res) => {
    if (!push.configured) {
      throw new HttpError(503, 'Push notifications are not configured on this server.', 'PUSH_NOT_CONFIGURED');
    }
    const body = parseBody(pushSubscriptionSchema, req.body);
    const matchIds = [...new Set(body.matchIds)];
    for (const matchId of matchIds) {
      const isLiveMatch = Boolean(await store.getMatchRow(matchId));
      const isUpcoming = UPCOMING_FIXTURES.some((fixture) => fixture.id === matchId);
      if (!isLiveMatch && !isUpcoming) {
        throw new HttpError(400, `Unknown match or fixture: ${matchId}`, 'VALIDATION_ERROR');
      }
    }
    await store.upsertPushSubscription({
      endpoint: body.endpoint,
      userId: req.user!.id,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      matchIds,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ ok: true });
  }));

  app.delete('/api/push/subscribe', requireAuth, asyncHandler(async (req, res) => {
    const body = parseBody(pushUnsubscribeSchema, req.body);
    await store.deletePushSubscription(body.endpoint, req.user!.id);
    res.json({ ok: true });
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

  // Upcoming fixture reminders: one background push before each followed fixture starts.
  const remindedFixtures = new Set<string>();
  let reminderTimer: ReturnType<typeof setInterval> | undefined;
  const checkFixtureReminders = () => {
    const due = dueFixtureReminders(UPCOMING_FIXTURES, Date.now());
    for (const fixture of due) {
      if (remindedFixtures.has(fixture.id)) continue;
      remindedFixtures.add(fixture.id);
      push.notifyFixtureReminder(fixture);
    }
  };

  const listen = (port = config.port, host = config.host): Promise<{ port: number; host: string }> =>
    new Promise((resolveListen, rejectListen) => {
      const onError = (err: Error) => rejectListen(err);
      server.once('error', onError);
      server.listen(port, host, () => {
        server.off('error', onError);
        for (const sim of simulators.values()) sim.start();
        checkFixtureReminders();
        reminderTimer = setInterval(checkFixtureReminders, 30_000);
        reminderTimer.unref?.();
        const address = server.address();
        const actualPort = typeof address === 'object' && address ? address.port : port;
        resolveListen({ port: actualPort, host });
      });
    });

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    if (reminderTimer) {
      clearInterval(reminderTimer);
      reminderTimer = undefined;
    }
    for (const sim of simulators.values()) sim.stop();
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

  return { app, server, config, store, hub, ai, push, simulator, simulators, rateLimiter, listen, close };
}
