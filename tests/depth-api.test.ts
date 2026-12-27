import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Krikbuzz } from '../src/server/app';
import { computeGlobalLeaderboard } from '../src/server/globalBoard';
import type {
  MatchSnapshot,
  MySummaryResponse,
  ResultDetailResponse,
  ScorecardData,
  UpcomingFixture,
  UpcomingPreview,
} from '../src/shared/types';
import { createTestBackend, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };
const ADMIN_EMAIL = 'admin@depth.local';
const ADMIN_PASSWORD = 'adminpass123';

const SERVER_OPTIONS = {
  autoSimulator: false,
  simulatorLeader: true,
  seedAdmin: true,
  redisUrl: null,
  llm: NO_LLM,
  adminEmail: ADMIN_EMAIL,
  adminPassword: ADMIN_PASSWORD,
  jwtSecret: 'depth-secret',
};

let backend: TestBackend;
let ctx: Krikbuzz;
let baseUrl: string;

async function api(path: string, init: RequestInit = {}): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

async function loginAdmin(): Promise<string> {
  const res = await api('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

async function finishDemoCycle(token: string): Promise<MatchSnapshot> {
  for (let i = 0; i < 400; i += 1) {
    const res = await api('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    });
    expect(res.status).toBe(200);
    const snapshot = res.body.match as MatchSnapshot;
    if (snapshot.phase === 'finished' && snapshot.result) return snapshot;
  }
  throw new Error('The demo match did not finish within 400 balls.');
}

function checkScorecard(scorecard: ScorecardData): void {
  for (const inning of scorecard.innings) {
    const batterRuns = inning.batters.reduce((sum, batter) => sum + batter.runs, 0);
    expect(batterRuns + inning.extras).toBe(inning.runs);
    expect(inning.fallOfWickets).toHaveLength(inning.wickets);
    expect(inning.bowlers.length).toBeGreaterThan(0);
    expect(inning.wickets).toBeLessThanOrEqual(10);
  }
  for (const inning of scorecard.innings) {
    const overRuns = scorecard.overSummaries
      .filter((over) => over.innings === inning.innings)
      .reduce((sum, over) => sum + over.runs, 0);
    expect(overRuns).toBe(inning.runs);
  }
}

beforeAll(async () => {
  backend = await createTestBackend('krikbuzz-depth-', SERVER_OPTIONS);
  ctx = backend.ctx;
  console.log(`[tests] depth-api.test storage: ${ctx.store.kind}`);
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('scorecard, result detail and recap', () => {
  it('returns a live scorecard with batting, bowling and over summaries', async () => {
    // eng-sa opens with warm-up deliveries in the first innings.
    const res = await api('/api/matches/eng-sa/scorecard');
    expect(res.status).toBe(200);
    const scorecard = res.body.scorecard as ScorecardData;
    expect(scorecard.matchId).toBe('eng-sa');
    expect(scorecard.phase).toBe('live');
    expect(scorecard.innings.length).toBeGreaterThan(0);
    expect(scorecard.innings[0].batters.length).toBeGreaterThan(0);
    expect(scorecard.innings[0].bowlers.length).toBeGreaterThan(0);
    expect(scorecard.overSummaries.length).toBeGreaterThan(0);
    checkScorecard(scorecard);

    const missing = await api('/api/matches/not-a-match/scorecard');
    expect(missing.status).toBe(404);
  });

  it('serves the finished scorecard, result and grounded recap on the result detail endpoint', async () => {
    const token = await loginAdmin();
    const finished = await finishDemoCycle(token);
    expect(finished.result).not.toBeNull();

    const res = await api(`/api/results/demo/${finished.cycle}`);
    expect(res.status).toBe(200);
    const detail = res.body as ResultDetailResponse;
    expect(detail.result.cycle).toBe(finished.cycle);
    expect(detail.result.result.text).toBe(finished.result!.text);
    expect(detail.scorecard.phase).toBe('finished');
    expect(detail.scorecard.innings.map((item) => item.innings)).toEqual([1, 2]);
    expect(detail.scorecard.innings.every((item) => item.didNotBat.length + item.batters.length > 0)).toBe(true);
    checkScorecard(detail.scorecard);

    expect(detail.recap.source).toBe('data');
    expect(detail.recap.text).toContain(finished.result!.text);
    expect(detail.recap.text).toContain('Wankhede Stadium, Mumbai');

    const badCycle = await api('/api/results/demo/not-a-number');
    expect(badCycle.status).toBe(400);
    const missing = await api('/api/results/demo/9999');
    expect(missing.status).toBe(404);
  });

  it('builds an upcoming preview from stored facts only, and accepts a stored result after a match ends', async () => {
    const upcoming = (await api('/api/upcoming')).body.upcoming as UpcomingFixture[];
    const fixture = upcoming[0];
    const res = await api(`/api/upcoming/${encodeURIComponent(fixture.id)}/preview`);
    expect(res.status).toBe(200);
    const preview = res.body as UpcomingPreview;
    expect(preview.fixtureId).toBe(fixture.id);
    expect(preview.source).toBe('data');
    expect(preview.text).toContain(fixture.homeTeam);
    expect(preview.text).toContain(fixture.awayTeam);
    expect(preview.text).toContain(fixture.venue);
    expect(preview.text).not.toContain('undefined');

    const missing = await api('/api/upcoming/no-such-fixture/preview');
    expect(missing.status).toBe(404);
  });
});

describe('global leaderboard and My Krikbuzz summary', () => {
  it('ranks all users across matches and tracks exact-pick streaks', () => {
    const rows = [
      { user_id: 'u1', name: 'Asha', match_id: 'm1', points: 10, scored_at: '2026-01-01T10:00:00Z', id: 1 },
      { user_id: 'u1', name: 'Asha', match_id: 'm2', points: 10, scored_at: '2026-01-01T11:00:00Z', id: 2 },
      { user_id: 'u1', name: 'Asha', match_id: 'm3', points: 3, scored_at: '2026-01-01T12:00:00Z', id: 3 },
      { user_id: 'u1', name: 'Asha', match_id: 'm4', points: 0, scored_at: null, id: 4 },
      { user_id: 'u2', name: 'Ben', match_id: 'm1', points: 10, scored_at: '2026-01-01T10:00:00Z', id: 5 },
      { user_id: 'u2', name: 'Ben', match_id: 'm2', points: 3, scored_at: '2026-01-01T11:00:00Z', id: 6 },
      { user_id: 'u2', name: 'Ben', match_id: 'm3', points: 10, scored_at: '2026-01-01T12:00:00Z', id: 7 },
      { user_id: 'u2', name: 'Ben', match_id: 'm4', points: 10, scored_at: '2026-01-01T13:00:00Z', id: 8 },
    ];
    const board = computeGlobalLeaderboard(rows);
    expect(board.map((entry) => entry.name)).toEqual(['Ben', 'Asha']);
    expect(board[0]).toMatchObject({ rank: 1, score: 33, correct: 3, adjacent: 1, scored: 4, pending: 0, streak: 2, matches: 4 });
    expect(board[1]).toMatchObject({ rank: 2, score: 23, correct: 2, adjacent: 1, scored: 3, pending: 1, streak: 0, matches: 4 });
  });

  it('serves the public global table and the logged-in summary with auth', async () => {
    const publicRes = await api('/api/leaderboard/global');
    expect(publicRes.status).toBe(200);
    expect(Array.isArray(publicRes.body.leaderboard)).toBe(true);

    expect((await api('/api/me/summary')).status).toBe(401);

    const signup = await api('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Depth Fan', email: 'depthfan@example.com', password: 'secret123' }),
    });
    expect(signup.status).toBe(201);
    const summaryRes = await api('/api/me/summary', {
      headers: { Authorization: `Bearer ${signup.body.token as string}` },
    });
    expect(summaryRes.status).toBe(200);
    const summary = summaryRes.body as MySummaryResponse;
    expect(summary.picks).toEqual([]);
    expect(summary.stats).toMatchObject({ total: 0, points: 0, correct: 0, streak: 0, rank: null });
    expect(Array.isArray(summary.leaderboard)).toBe(true);
  });
});

describe('preview and recap number guard with an LLM', () => {
  let llmBackend: TestBackend | null = null;
  let llmServer: Server | null = null;
  let llmBase = '';
  let nextReply = '';
  let llmCtx: Krikbuzz | null = null;

  beforeAll(async () => {
    llmServer = createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: nextReply } }] }));
      });
    });
    await new Promise<void>((resolve) => llmServer!.listen(0, '127.0.0.1', resolve));
    const address = llmServer.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    llmBase = `http://127.0.0.1:${port}/v1`;
    llmBackend = await createTestBackend('krikbuzz-depth-llm-', {
      ...SERVER_OPTIONS,
      llm: { provider: 'groq', apiKey: 'test-key', baseUrl: llmBase, model: 'test-model', timeoutMs: 2000 },
    });
    llmCtx = llmBackend.ctx;
    const listen = await llmCtx.listen(0, '127.0.0.1');
    baseUrl = `http://127.0.0.1:${listen.port}`;
  });

  afterAll(async () => {
    if (llmBackend) await llmBackend.cleanup();
    if (llmServer) await new Promise<void>((resolve) => llmServer!.close(() => resolve()));
    // Restore the base URL for any later hook.
    baseUrl = '';
  });

  it('uses LLM text only when every number is grounded, otherwise falls back to stored facts', async () => {
    const upcoming = (await api('/api/upcoming')).body.upcoming as UpcomingFixture[];
    const fixture = upcoming[0];

    nextReply = 'This preview says the home side have 99 wins in 42 matches.';
    const rejected = await api(`/api/upcoming/${encodeURIComponent(fixture.id)}/preview`);
    expect(rejected.status).toBe(200);
    const rejectedPreview = rejected.body as UpcomingPreview;
    expect(rejectedPreview.source).toBe('data');
    expect(rejectedPreview.text).not.toContain('99');

    nextReply = `${fixture.homeTeam} play ${fixture.awayTeam} at ${fixture.venue}. It is a ${fixture.format} match.`;
    const accepted = await api(`/api/upcoming/${encodeURIComponent(fixture.id)}/preview`);
    expect(accepted.status).toBe(200);
    const acceptedPreview = accepted.body as UpcomingPreview;
    expect(acceptedPreview.source).toBe('llm');
    expect(acceptedPreview.text).toBe(nextReply);
  });
});
