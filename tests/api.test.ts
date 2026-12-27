import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { Krikbuzz } from '../src/server/app';
import { predictionPoints, runsBucket } from '../src/shared/scoring';
import type { BallEvent, MatchSnapshot } from '../src/shared/types';
import { createTestBackend, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };

let backend: TestBackend;
let ctx: Krikbuzz;
let baseUrl: string;
let wsUrl: string;
const pushWickets: BallEvent[] = [];

async function api(path: string, init: RequestInit = {}): Promise<{ status: number; body: any; headers: Headers }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body, headers: response.headers };
}

function json(token: string | null, body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  };
}

async function signup(name: string, email: string): Promise<{ token: string; user: any }> {
  const res = await api('/api/auth/signup', json(null, { name, email, password: 'password123' }));
  expect(res.status).toBe(201);
  return res.body;
}

async function simulateAs(token: string): Promise<BallEvent> {
  const res = await api('/api/matches/demo/simulate', json(token, {}));
  expect(res.status).toBe(200);
  return res.body.ball as BallEvent;
}

async function getMatch(): Promise<MatchSnapshot> {
  const res = await api('/api/matches/demo');
  expect(res.status).toBe(200);
  return res.body.match as MatchSnapshot;
}

function openSocket(since?: number): Promise<{ ws: WebSocket; messages: any[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsUrl}?matchId=demo${since === undefined ? '' : `&since=${since}`}`);
    const messages: any[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()));
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

beforeAll(async () => {
  backend = await createTestBackend('krikbuzz-test-', {
    autoSimulator: false,
    simulatorLeader: true,
    seedAdmin: true,
    redisUrl: null,
    llm: NO_LLM,
    adminEmail: 'admin@test.local',
    adminPassword: 'adminpass123',
    adminName: 'Test Admin',
    jwtSecret: 'test-secret',
    pushNotifier: {
      configured: true,
      publicKey: 'test-public-key',
      notifyWicket: (ball) => { pushWickets.push(ball); },
      notifyFixtureReminder: () => {},
    },
  });
  ctx = backend.ctx;
  console.log(`[tests] api.test storage: ${ctx.store.kind}`);
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
  wsUrl = `ws://127.0.0.1:${address.port}/ws`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('health, auth and roles', () => {
  it('returns exactly { status: "ok" } on health', async () => {
    const res = await api('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('signs up as fan even when a role is supplied, and logs in', async () => {
    const signupRes = await api('/api/auth/signup', json(null, {
      name: 'Asha Fan', email: 'Asha@Example.com', password: 'password123', role: 'admin',
    }));
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.token).toBeTruthy();
    expect(signupRes.body.user.role).toBe('fan');
    expect(signupRes.body.user.email).toBe('asha@example.com');
    expect(signupRes.body.user.password_hash).toBeUndefined();

    const duplicate = await api('/api/auth/signup', json(null, { name: 'Asha', email: 'asha@example.com', password: 'password123' }));
    expect(duplicate.status).toBe(409);

    const login = await api('/api/auth/login', json(null, { email: 'asha@example.com', password: 'password123' }));
    expect(login.status).toBe(200);
    expect(login.body.user.name).toBe('Asha Fan');

    const badLogin = await api('/api/auth/login', json(null, { email: 'asha@example.com', password: 'wrong-password' }));
    expect(badLogin.status).toBe(401);
  });

  it('seeds an admin and enforces admin-only simulation on the server', async () => {
    const fan = await signup('Fan User', 'fan-role@example.com');
    const noAuth = await api('/api/matches/demo/simulate', json(null, {}));
    expect(noAuth.status).toBe(401);
    const asFan = await api('/api/matches/demo/simulate', json(fan.token, {}));
    expect(asFan.status).toBe(403);

    const adminLogin = await api('/api/auth/login', json(null, { email: 'admin@test.local', password: 'adminpass123' }));
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');

    const asAdmin = await api('/api/matches/demo/simulate', json(adminLogin.body.token, {}));
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.ball.seq).toBeGreaterThanOrEqual(1);
  });
});

describe('live feed, WebSocket replay and fan-out', () => {
  it('lists matches and replays every ball after since in order', async () => {
    const list = await api('/api/matches');
    expect(list.status).toBe(200);
    expect(list.body.matches[0].id).toBe('demo');

    const all = await api('/api/matches/demo/balls?since=0');
    expect(all.status).toBe(200);
    const balls = all.body.balls as BallEvent[];
    expect(balls.length).toBeGreaterThan(0);
    for (let i = 1; i < balls.length; i++) {
      expect(balls[i].seq).toBeGreaterThan(balls[i - 1].seq);
    }
    const afterFirst = await api(`/api/matches/demo/balls?since=${balls[0].seq}`);
    expect((afterFirst.body.balls as BallEvent[]).map((b) => b.seq)).toEqual(balls.slice(1).map((b) => b.seq));
  });

  it('sends every ball to 50 sockets within one second', async () => {
    const admin = await api('/api/auth/login', json(null, { email: 'admin@test.local', password: 'adminpass123' }));
    const sockets = await Promise.all(Array.from({ length: 50 }, () => openSocket(999999)));
    try {
      const started = Date.now();
      const nextBall = await simulateAs(admin.body.token);
      await waitFor(() => sockets.every(({ messages }) => messages.some((m) => m.type === 'ball' && m.seq === nextBall.seq)), 1000);
      const elapsed = Date.now() - started;
      expect(elapsed).toBeLessThanOrEqual(1000);
      for (const { messages } of sockets) {
        const ball = messages.find((m) => m.type === 'ball' && m.seq === nextBall.seq);
        expect(ball.type).toBe('ball');
        expect(ball.seq).toBe(nextBall.seq);
      }
    } finally {
      for (const { ws } of sockets) ws.close();
    }
  });

  it('replays missed balls in order before any live ball on reconnect', async () => {
    const admin = await api('/api/auth/login', json(null, { email: 'admin@test.local', password: 'adminpass123' }));
    const before = await getMatch();
    const since = before.lastSeq;
    // Two balls happen while the fan is offline.
    const missed1 = await simulateAs(admin.body.token);
    const missed2 = await simulateAs(admin.body.token);
    expect(missed2.seq).toBe(missed1.seq + 1);

    const { ws, messages } = await openSocket(since);
    try {
      await waitFor(() => messages.some((m) => m.type === 'ball' && m.seq === missed2.seq));
      const live = await simulateAs(admin.body.token);
      await waitFor(() => messages.some((m) => m.type === 'ball' && m.seq === live.seq));
      const seqs = messages.filter((m) => m.type === 'ball').map((m) => m.seq);
      expect(seqs).toEqual([missed1.seq, missed2.seq, live.seq]);
    } finally {
      ws.close();
    }
  });
});

describe('predictions and leaderboard', () => {
  it('locks to the open target, rejects duplicates, and scores after the over', async () => {
    const admin = await api('/api/auth/login', json(null, { email: 'admin@test.local', password: 'adminpass123' }));
    const p1 = await signup('Predictor One', 'predict1@example.com');
    const p2 = await signup('Predictor Two', 'predict2@example.com');
    const snapshot = await getMatch();
    const target = snapshot.predictionTarget;
    expect(target).not.toBeNull();
    if (!target) return;

    // Wrong over is locked.
    const wrong = await api('/api/matches/demo/predictions', json(p1.token, {
      innings: target.innings, over: target.over + 1, bucket: '6-10',
    }));
    expect(wrong.status).toBe(409);

    // Unauthenticated is rejected.
    const anon = await api('/api/matches/demo/predictions', json(null, { innings: target.innings, over: target.over, bucket: '6-10' }));
    expect(anon.status).toBe(401);

    const first = await api('/api/matches/demo/predictions', json(p1.token, { innings: target.innings, over: target.over, bucket: '0-5' }));
    expect(first.status).toBe(201);
    expect(first.body.prediction.bucket).toBe('0-5');

    const duplicate = await api('/api/matches/demo/predictions', json(p1.token, { innings: target.innings, over: target.over, bucket: '6-10' }));
    expect(duplicate.status).toBe(409);

    const second = await api('/api/matches/demo/predictions', json(p2.token, { innings: target.innings, over: target.over, bucket: '11+' }));
    expect(second.status).toBe(201);

    // Advance until the target over is complete.
    let ballsBowledInOver = 0;
    for (let i = 0; i < 20; i++) {
      const ball = await simulateAs(admin.body.token);
      if (ball.cycle === snapshot.cycle && ball.innings === target.innings && ball.over === target.over) {
        if (ball.legal) ballsBowledInOver += 1;
        if (ballsBowledInOver === 6) break;
      }
    }
    expect(ballsBowledInOver).toBe(6);

    const allBalls = (await api('/api/matches/demo/balls?since=0')).body.balls as BallEvent[];
    const overRuns = allBalls
      .filter((b) => b.cycle === snapshot.cycle && b.innings === target.innings && b.over === target.over)
      .reduce((sum, b) => sum + b.runs, 0);
    expect(runsBucket(overRuns)).toMatch(/^(0-5|6-10|11\+)$/);

    const board = await api('/api/matches/demo/leaderboard');
    expect(board.status).toBe(200);
    const one = board.body.leaderboard.find((e: any) => e.userId === p1.user.id);
    const two = board.body.leaderboard.find((e: any) => e.userId === p2.user.id);
    expect(one).toBeTruthy();
    expect(two).toBeTruthy();
    expect(one.score).toBe(predictionPoints('0-5', overRuns));
    expect(two.score).toBe(predictionPoints('11+', overRuns));
    expect(one.scored).toBe(1);
    expect(one.pending).toBe(0);
  });
});

describe('chat moderation, rate limit and realtime', () => {
  it('blocks abuse with 422, broadcasts accepted chat, and enforces 5 messages per 10 seconds', async () => {
    const fan = await signup('Chat Fan', 'chat@example.com');
    const { ws, messages } = await openSocket(999999);
    try {
      const blocked = await api('/api/matches/demo/chat', json(fan.token, { text: 'You are an idiot and I will kill you' }));
      expect(blocked.status).toBe(422);
      expect(blocked.body.code).toBe('MODERATION_BLOCKED');

      for (let i = 1; i <= 5; i++) {
        const res = await api('/api/matches/demo/chat', json(fan.token, { text: `What an over! Number ${i}` }));
        expect(res.status).toBe(201);
        expect(res.body.message.userName).toBe('Chat Fan');
      }
      const limited = await api('/api/matches/demo/chat', json(fan.token, { text: 'Sixth message should fail' }));
      expect(limited.status).toBe(429);
      expect(limited.headers.get('retry-after')).toBeTruthy();

      await waitFor(() => messages.filter((m) => m.type === 'chat').length >= 5);
      const chatEvent = messages.find((m) => m.type === 'chat');
      expect(chatEvent.text).toContain('What an over!');
    } finally {
      ws.close();
    }
  });
});

describe('Web Push wicket alerts', () => {
  it('stores, updates and removes a signed-in fan subscription', async () => {
    const fan = await signup('Push Fan', 'push-fan@example.com');
    const meta = await api('/api/meta');
    expect(meta.body.push.configured).toBe(true);
    expect(meta.body.push.publicKey).toBe('test-public-key');

    const subscription = {
      endpoint: 'https://push.example.test/send/abc123',
      keys: { p256dh: 'BOrT9xTESTKEYp256dh', auth: 'AUTHKEY12345' },
      matchIds: ['demo'],
    };
    const anon = await api('/api/push/subscribe', json(null, subscription));
    expect(anon.status).toBe(401);

    const saved = await api('/api/push/subscribe', json(fan.token, subscription));
    expect(saved.status).toBe(201);
    const rows = await ctx.store.listPushSubscriptions();
    expect(rows).toHaveLength(1);
    expect(rows[0].endpoint).toBe(subscription.endpoint);
    expect(rows[0].user_id).toBe(fan.user.id);
    expect(rows[0].match_ids).toBe('["demo"]');

    // Re-subscribing the same endpoint updates it instead of adding a duplicate.
    const again = await api('/api/push/subscribe', json(fan.token, {
      ...subscription,
      keys: { p256dh: 'BOrT9xTESTKEYUPDATED', auth: 'AUTHKEY67890' },
      matchIds: ['demo', 'eng-sa'],
    }));
    expect(again.status).toBe(201);
    expect(await ctx.store.listPushSubscriptions()).toHaveLength(1);
    expect((await ctx.store.listPushSubscriptions())[0].match_ids).toBe('["demo","eng-sa"]');

    // Upcoming fixture ids are accepted too, so a fan can follow a match reminder.
    const fixtureSaved = await api('/api/push/subscribe', json(fan.token, {
      ...subscription,
      matchIds: ['demo', 'eng-sa', 'up-ind-eng'],
    }));
    expect(fixtureSaved.status).toBe(201);
    expect((await ctx.store.listPushSubscriptions())[0].match_ids).toBe('["demo","eng-sa","up-ind-eng"]');

    const unknownMatch = await api('/api/push/subscribe', json(fan.token, {
      ...subscription,
      endpoint: 'https://push.example.test/send/unknown',
      matchIds: ['not-a-match'],
    }));
    expect(unknownMatch.status).toBe(400);

    const removed = await api('/api/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    expect(removed.status).toBe(200);
    expect(await ctx.store.listPushSubscriptions()).toHaveLength(0);
  });

  it('calls the push sender for a simulated wicket', async () => {
    const admin = await api('/api/auth/login', json(null, { email: 'admin@test.local', password: 'adminpass123' }));
    const before = pushWickets.length;
    let wicket: BallEvent | null = null;
    for (let i = 0; i < 250 && !wicket; i += 1) {
      const ball = await simulateAs(admin.body.token);
      if (ball.isWicket) wicket = ball;
    }
    expect(wicket).not.toBeNull();
    await waitFor(() => pushWickets.length > before);
    const notified = pushWickets[pushWickets.length - 1];
    expect(notified.seq).toBe(wicket!.seq);
    expect(notified.isWicket).toBe(true);
  });
});

describe('Ask the Match', () => {
  it('answers top scorer from stored data without inventing numbers', async () => {
    const allBalls = (await api('/api/matches/demo/balls?since=0')).body.balls as BallEvent[];
    const current = await getMatch();
    const cycleBalls = allBalls.filter((b) => b.cycle === current.cycle);
    const totals = new Map<string, number>();
    for (const ball of cycleBalls) totals.set(ball.batter, (totals.get(ball.batter) || 0) + ball.batRuns);
    const maxRuns = Math.max(...totals.values());
    const topNames = [...totals.entries()].filter(([, runs]) => runs === maxRuns).map(([name]) => name);
    expect(topNames.length).toBeGreaterThan(0);

    const res = await api('/api/matches/demo/ask', json(null, { question: 'Who is the top scorer?' }));
    expect(res.status).toBe(200);
    // A tie on runs is valid; the server breaks it by balls faced, so accept any tied leader.
    expect(topNames.some((name) => res.body.answer.includes(name))).toBe(true);
    expect(res.body.answer).toContain(String(maxRuns));
    expect(res.body.source).toBe('data');

    // A player-specific question must return that same stored run total.
    const playerRes = await api('/api/matches/demo/ask', json(null, { question: `How many runs did ${topNames[0]} score?` }));
    expect(playerRes.status).toBe(200);
    expect(playerRes.body.answer).toContain(topNames[0]);
    expect(playerRes.body.answer).toContain(String(maxRuns));
    expect(playerRes.body.source).toBe('data');
  });

  it('answers an over-specific question from stored over summaries', async () => {
    const allBalls = (await api('/api/matches/demo/balls?since=0')).body.balls as BallEvent[];
    const current = await getMatch();
    const firstBall = allBalls.find((b) => b.cycle === current.cycle);
    expect(firstBall).toBeTruthy();
    if (!firstBall) return;
    const overBall = allBalls.find((b) => b.cycle === current.cycle && b.innings === firstBall.innings && b.over === firstBall.over);
    expect(overBall).toBeTruthy();
    const overRuns = allBalls
      .filter((b) => b.cycle === current.cycle && b.innings === firstBall.innings && b.over === firstBall.over)
      .reduce((sum, b) => sum + b.runs, 0);
    const overWickets = allBalls
      .filter((b) => b.cycle === current.cycle && b.innings === firstBall.innings && b.over === firstBall.over && b.isWicket)
      .length;
    const res = await api('/api/matches/demo/ask', json(null, {
      question: `How many runs in innings ${firstBall.innings} over ${firstBall.over + 1}?`,
    }));
    expect(res.status).toBe(200);
    expect(res.body.answer).toContain(`${overRuns} runs`);
    expect(res.body.answer).toContain(`${overWickets} wicket`);
    expect(res.body.source).toBe('data');
  });

  it('refuses questions the stored data cannot answer', async () => {
    const res = await api('/api/matches/demo/ask', json(null, { question: 'Who won the 2011 Cricket World Cup?' }));
    expect(res.status).toBe(200);
    expect(res.body.answer).toContain('only answer from the stored match data');
    expect(res.body.answer).not.toContain('2011');
    expect(res.body.source).toBe('refusal');
  });
});
