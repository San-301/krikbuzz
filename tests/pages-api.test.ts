import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Krikbuzz } from '../src/server/app';
import type { MatchSnapshot, ResultRecord, SeriesSummary, UpcomingFixture } from '../src/shared/types';
import { createTestBackend, createTestStorage, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };
const ADMIN_EMAIL = 'admin@pages.local';
const ADMIN_PASSWORD = 'adminpass123';

const SERVER_OPTIONS = {
  autoSimulator: false,
  simulatorLeader: true,
  seedAdmin: true,
  redisUrl: null,
  llm: NO_LLM,
  adminEmail: ADMIN_EMAIL,
  adminPassword: ADMIN_PASSWORD,
  jwtSecret: 'pages-secret',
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

/** Plays the demo match until its current cycle ends and returns the finished snapshot. */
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

beforeAll(async () => {
  backend = await createTestBackend('krikbuzz-pages-', SERVER_OPTIONS);
  ctx = backend.ctx;
  console.log(`[tests] pages-api.test storage: ${ctx.store.kind}`);
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('results, upcoming and series APIs', () => {
  it('returns dated upcoming fixtures grouped by series', async () => {
    const res = await api('/api/upcoming');
    expect(res.status).toBe(200);
    const upcoming = res.body.upcoming as UpcomingFixture[];
    expect(upcoming.length).toBeGreaterThan(0);

    const ids = new Set<string>();
    const now = Date.now();
    for (let i = 0; i < upcoming.length; i += 1) {
      const fixture = upcoming[i];
      expect(fixture.id).toBeTruthy();
      expect(ids.has(fixture.id)).toBe(false);
      ids.add(fixture.id);
      expect(fixture.title).toBe(`${fixture.homeTeam} vs ${fixture.awayTeam}`);
      expect(fixture.venue.length).toBeGreaterThan(0);
      expect(fixture.format.length).toBeGreaterThan(0);
      expect(fixture.seriesId.length).toBeGreaterThan(0);
      expect(fixture.seriesName.length).toBeGreaterThan(0);
      expect(fixture.stage.length).toBeGreaterThan(0);
      // A real date and time in the future, not a placeholder label.
      expect(Number.isNaN(Date.parse(fixture.startsAt))).toBe(false);
      expect(new Date(fixture.startsAt).getTime()).toBeGreaterThan(now);
      if (i > 0) expect(Date.parse(fixture.startsAt)).toBeGreaterThanOrEqual(Date.parse(upcoming[i - 1].startsAt));
    }

    const seriesRes = await api('/api/series');
    expect(seriesRes.status).toBe(200);
    const seriesIds = new Set((seriesRes.body.series as SeriesSummary[]).map((item) => item.id));
    for (const fixture of upcoming) expect(seriesIds.has(fixture.seriesId)).toBe(true);
    expect(seriesIds.size).toBeGreaterThan(1);
  });

  it('starts with no stored results and lists live matches and fixtures per series', async () => {
    const results = await api('/api/results');
    expect(results.status).toBe(200);
    expect(results.body.results).toEqual([]);

    const matchesRes = await api('/api/matches');
    expect(matchesRes.status).toBe(200);
    const liveIds = (matchesRes.body.matches as MatchSnapshot[]).map((match) => match.id);
    expect(liveIds.length).toBeGreaterThan(0);

    const upcoming = (await api('/api/upcoming')).body.upcoming as UpcomingFixture[];
    const seriesRes = await api('/api/series');
    expect(seriesRes.status).toBe(200);
    const series = seriesRes.body.series as SeriesSummary[];
    expect(series.length).toBeGreaterThan(1);

    const assignedLive: string[] = [];
    for (const item of series) {
      expect(item.id).toBeTruthy();
      expect(item.name).toBeTruthy();
      expect(item.format).toBeTruthy();
      expect(item.recent).toEqual([]);
      for (const matchId of item.liveMatchIds) {
        expect(liveIds).toContain(matchId);
        assignedLive.push(matchId);
      }
      expect(item.upcoming).toEqual(upcoming.filter((fixture) => fixture.seriesId === item.id));
    }
    // Every live match belongs to one series, and every fixture is shown once.
    expect([...assignedLive].sort()).toEqual([...liveIds].sort());
    expect(series.reduce((sum, item) => sum + item.upcoming.length, 0)).toBe(upcoming.length);
  });

  it('shows a finished match in results and in its series recent list', async () => {
    const token = await loginAdmin();
    const beforeFinish = Date.now();
    const finished = await finishDemoCycle(token);
    expect(finished.result).not.toBeNull();
    expect(finished.cycle).toBeGreaterThan(0);

    const resultsRes = await api('/api/results');
    expect(resultsRes.status).toBe(200);
    const results = resultsRes.body.results as ResultRecord[];
    const record = results.find((item) => item.matchId === 'demo' && item.cycle === finished.cycle);
    expect(record).toBeTruthy();
    expect(record!.id).toBe(`demo:${finished.cycle}`);
    expect(record!.homeTeam).toBe('India');
    expect(record!.awayTeam).toBe('Australia');
    expect(record!.title).toContain('India vs Australia');
    expect(record!.venue).toBe('Wankhede Stadium, Mumbai');
    expect(record!.format).toBe('Krikbuzz T10');
    expect(record!.seriesId).toBe('world-series');
    expect(record!.seriesName).toBe('Krikbuzz T10 World Series');
    expect(record!.result).toEqual(finished.result);
    expect(record!.result!.text.length).toBeGreaterThan(10);
    expect(Number.isNaN(Date.parse(record!.endedAt))).toBe(false);
    expect(Date.parse(record!.endedAt)).toBeGreaterThanOrEqual(beforeFinish - 1000);
    // Only the match that finished is stored; the other live matches are still playing.
    expect(results.every((item) => item.matchId === 'demo')).toBe(true);

    const limited = await api('/api/results?limit=1');
    expect(limited.status).toBe(200);
    expect(limited.body.results).toHaveLength(1);
    expect(limited.body.results[0].id).toBe(record!.id);

    const seriesRes = await api('/api/series');
    expect(seriesRes.status).toBe(200);
    const series = seriesRes.body.series as SeriesSummary[];
    const world = series.find((item) => item.id === 'world-series');
    const champions = series.find((item) => item.id === 'champions-cup');
    expect(world).toBeTruthy();
    expect(champions).toBeTruthy();
    expect(world!.recent.some((item) => item.id === record!.id)).toBe(true);
    expect(world!.recent[0].result.text).toBe(record!.result.text);
    expect(champions!.recent.some((item) => item.id === record!.id)).toBe(false);
  });
});

describe('finished result survives a restart', () => {
  it('keeps the same stored result in results and series after the server starts again', async () => {
    const storage = await createTestStorage('krikbuzz-restart-');
    let first: Krikbuzz | null = null;
    let second: Krikbuzz | null = null;
    const previousBase = baseUrl;

    try {
      first = await storage.open(SERVER_OPTIONS);
      const firstAddress = await first.listen(0, '127.0.0.1');
      baseUrl = `http://127.0.0.1:${firstAddress.port}`;
      const token = await loginAdmin();
      const finished = await finishDemoCycle(token);

      const beforeRes = await api('/api/results');
      expect(beforeRes.status).toBe(200);
      const before = (beforeRes.body.results as ResultRecord[]).find(
        (item) => item.matchId === 'demo' && item.cycle === finished.cycle,
      );
      expect(before).toBeTruthy();
      expect(before!.result.text).toBe(finished.result!.text);

      await first.close();
      first = null;

      // A new server process opens the same stored data.
      second = await storage.open(SERVER_OPTIONS);
      const secondAddress = await second.listen(0, '127.0.0.1');
      baseUrl = `http://127.0.0.1:${secondAddress.port}`;

      const afterRes = await api('/api/results');
      expect(afterRes.status).toBe(200);
      const after = afterRes.body.results as ResultRecord[];
      expect(after).toContainEqual(before);

      const seriesRes = await api('/api/series');
      expect(seriesRes.status).toBe(200);
      const world = (seriesRes.body.series as SeriesSummary[]).find((item) => item.id === 'world-series');
      expect(world).toBeTruthy();
      expect(world!.recent).toContainEqual(before);
      expect(world!.liveMatchIds).toContain('demo');
    } finally {
      baseUrl = previousBase;
      await first?.close().catch(() => undefined);
      await second?.close().catch(() => undefined);
      await storage.cleanup();
    }
  });
});
