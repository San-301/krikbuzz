import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Krikbuzz } from '../src/server/app';
import type { MatchSnapshot, MatchSquads, ResultRecord, UpcomingFixture } from '../src/shared/types';
import { createTestBackend, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };
const ADMIN_EMAIL = 'admin@squads.local';
const ADMIN_PASSWORD = 'adminpass123';

const SERVER_OPTIONS = {
  autoSimulator: false,
  simulatorLeader: true,
  seedAdmin: true,
  adminEmail: ADMIN_EMAIL,
  adminPassword: ADMIN_PASSWORD,
  redisUrl: null,
  llm: NO_LLM,
  jwtSecret: 'squads-secret',
};

let backend: TestBackend;
let ctx: Krikbuzz;
let baseUrl: string;

async function api(path: string, options: RequestInit = {}): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, options);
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

beforeAll(async () => {
  backend = await createTestBackend('krikbuzz-squads-', SERVER_OPTIONS);
  ctx = backend.ctx;
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('match squads and player of the match', () => {
  it('returns both playing XIs with roles, portraits and captain or keeper marks', async () => {
    const res = await api('/api/matches/demo/squads');
    expect(res.status).toBe(200);
    const squads = res.body.squads as MatchSquads;
    expect(squads.home.team).toBe('India');
    expect(squads.away.team).toBe('Australia');
    for (const team of [squads.home, squads.away]) {
      expect(team.shortName.length).toBeGreaterThan(0);
      expect(team.players).toHaveLength(11);
      expect(team.players.filter((player) => player.captain)).toHaveLength(1);
      expect(team.players.some((player) => player.keeper)).toBe(true);
      for (const player of team.players) {
        expect(player.name.length).toBeGreaterThan(0);
        expect(player.role.length).toBeGreaterThan(0);
        expect(player.image).toMatch(/^\/players\/.+\.svg$/);
        expect(existsSync(join(process.cwd(), 'public', player.image!)), player.image!).toBe(true);
      }
    }
    expect((await api('/api/matches/not-a-match/squads')).status).toBe(404);
  });

  it('adds probable XIs to every upcoming fixture', async () => {
    const res = await api('/api/upcoming');
    expect(res.status).toBe(200);
    const upcoming = res.body.upcoming as UpcomingFixture[];
    expect(upcoming.length).toBeGreaterThan(0);
    for (const fixture of upcoming) {
      expect(fixture.squads, fixture.id).toBeTruthy();
      expect(fixture.squads!.home.team).toBe(fixture.homeTeam);
      expect(fixture.squads!.away.team).toBe(fixture.awayTeam);
      expect(fixture.squads!.home.players).toHaveLength(11);
      expect(fixture.squads!.away.players).toHaveLength(11);
    }
  });

  it('picks a player of the match from the stored scorecard and keeps the squads', async () => {
    const token = await loginAdmin();
    const finished = await finishDemoCycle(token);
    expect(finished.result).not.toBeNull();

    const results = await api('/api/results');
    expect(results.status).toBe(200);
    const record = (results.body.results as ResultRecord[]).find(
      (item) => item.matchId === 'demo' && item.cycle === finished.cycle,
    );
    expect(record).toBeTruthy();
    expect(record!.playerOfTheMatch).toBeTruthy();
    const pom = record!.playerOfTheMatch!;
    expect(pom.name.length).toBeGreaterThan(0);
    expect([record!.homeTeam, record!.awayTeam]).toContain(pom.team);
    const winner = record!.result.winnerTeam;
    if (winner) expect(pom.team).toBe(winner);
    expect(pom.summary.length).toBeGreaterThan(0);
    expect(/runs?|overs?/.test(pom.summary)).toBe(true);
    expect(record!.squads!.home.team).toBe('India');
    expect(record!.squads!.away.team).toBe('Australia');

    const detail = await api(`/api/results/demo/${finished.cycle}`);
    expect(detail.status).toBe(200);
    expect(detail.body.result.playerOfTheMatch).toEqual(pom);
    expect(detail.body.result.squads.home.players).toHaveLength(11);
    // The player of the match must appear in the stored scorecard.
    const names = detail.body.scorecard.innings.flatMap((inning: any) => [
      ...inning.batters.map((b: any) => b.name),
      ...inning.bowlers.map((b: any) => b.name),
    ]);
    expect(names).toContain(pom.name);
  });

  it('uses real player names for the India and Australia demo squads', async () => {
    const res = await api('/api/matches/demo/squads');
    const names = [...res.body.squads.home.players, ...res.body.squads.away.players].map((p: any) => p.name);
    expect(names).toContain('Rohit Sharma');
    expect(names).toContain('Virat Kohli');
    expect(names).toContain('Travis Head');
    expect(names.some((name: string) => name === 'Aarav Mehta' || name === 'Cooper Shaw')).toBe(false);
  });
});
