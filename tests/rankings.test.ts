import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Krikbuzz } from '../src/server/app';
import type { PlayerProfile, PlayerSummary, RankingsResponse } from '../src/shared/types';
import { createTestBackend, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };

const SERVER_OPTIONS = {
  autoSimulator: false,
  simulatorLeader: true,
  seedAdmin: true,
  redisUrl: null,
  llm: NO_LLM,
  jwtSecret: 'rankings-secret',
};

let backend: TestBackend;
let ctx: Krikbuzz;
let baseUrl: string;

async function api(path: string): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`);
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

beforeAll(async () => {
  backend = await createTestBackend('krikbuzz-rankings-', SERVER_OPTIONS);
  ctx = backend.ctx;
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('ICC rankings and players API', () => {
  it('returns the men Test batting rankings in points order', async () => {
    const res = await api('/api/rankings?gender=men&format=Test&category=batting');
    expect(res.status).toBe(200);
    const data = res.body as RankingsResponse;
    expect(data.gender).toBe('men');
    expect(data.format).toBe('Test');
    expect(data.category).toBe('batting');
    expect(data.rankings.length).toBeGreaterThanOrEqual(7);
    expect(data.rankings.slice(0, 7).map((row) => [row.rank, row.name, row.points])).toEqual([
      [1, 'Joe Root', 875],
      [2, 'Harry Brook', 816],
      [3, 'Travis Head', 803],
      [4, 'Temba Bavuma', 802],
      [5, 'Steven Smith', 774],
      [6, 'Rishabh Pant', 735],
      [7, 'Glenn Phillips', 721],
    ]);
    for (let i = 1; i < data.rankings.length; i += 1) {
      expect(data.rankings[i - 1].points).toBeGreaterThanOrEqual(data.rankings[i].points);
      expect(data.rankings[i - 1].rank).toBeLessThanOrEqual(data.rankings[i].rank);
    }
  });

  it('returns the women ODI batting rankings with the same top seven', async () => {
    const res = await api('/api/rankings?gender=women&format=ODI&category=batting');
    expect(res.status).toBe(200);
    const data = res.body as RankingsResponse;
    expect(data.gender).toBe('women');
    expect(data.rankings.slice(0, 7).map((row) => [row.rank, row.name, row.points])).toEqual([
      [1, 'Smriti Mandhana', 761],
      [2, 'Laura Wolvaardt', 747],
      [3, 'Phoebe Litchfield', 742],
      [4, 'Hayley Matthews', 710],
      [5, 'Maddy Green', 709],
      [6, 'Harmanpreet Kaur', 704],
      [7, 'Beth Mooney', 699],
    ]);
    expect(data.rankings.every((row) => row.image.startsWith('/players/'))).toBe(true);
  });

  it('supports bowling and all-rounder categories and validates filters', async () => {
    const bowling = await api('/api/rankings?gender=men&format=Test&category=bowling');
    expect(bowling.status).toBe(200);
    expect((bowling.body as RankingsResponse).rankings[0].name).toBe('Jasprit Bumrah');

    const allRounder = await api('/api/rankings?gender=women&format=T20I&category=all-rounder');
    expect(allRounder.status).toBe(200);
    expect((allRounder.body as RankingsResponse).rankings[0].name).toBe('Hayley Matthews');

    expect((await api('/api/rankings?gender=other&format=Test&category=batting')).status).toBe(400);
    expect((await api('/api/rankings?gender=men&format=Hundred&category=batting')).status).toBe(400);
    expect((await api('/api/rankings?gender=men&format=Test&category=keeping')).status).toBe(400);
  });

  it('searches players by name, team and role and filters gender', async () => {
    const all = await api('/api/players');
    expect(all.status).toBe(200);
    const allPlayers = all.body.players as PlayerSummary[];
    expect(allPlayers.length).toBeGreaterThanOrEqual(20);
    expect(allPlayers.some((player) => player.gender === 'men')).toBe(true);
    expect(allPlayers.some((player) => player.gender === 'women')).toBe(true);

    const root = await api('/api/players?q=root');
    expect((root.body.players as PlayerSummary[]).map((player) => player.id)).toContain('joe-root');

    const india = await api('/api/players?q=india');
    expect((india.body.players as PlayerSummary[]).length).toBeGreaterThan(2);
    expect((india.body.players as PlayerSummary[]).every((player) => player.team === 'India')).toBe(true);

    const women = await api('/api/players?q=mandhana');
    expect((women.body.players as PlayerSummary[]).map((player) => player.name)).toEqual(['Smriti Mandhana']);

    const none = await api('/api/players?q=zzzz-no-player');
    expect(none.body.players).toEqual([]);
  });

  it('returns a full player profile with bio, rankings, form and career data', async () => {
    const res = await api('/api/players/joe-root');
    expect(res.status).toBe(200);
    const player = res.body.player as PlayerProfile;
    expect(player.name).toBe('Joe Root');
    expect(player.team).toBe('England');
    expect(player.born).toBe('1990-12-30');
    expect(player.birthPlace).toBe('Sheffield, Yorkshire');
    expect(player.battingStyle).toBe('Right Handed Bat');
    expect(player.rankings.find((row) => row.category === 'batting' && row.format === 'Test')).toMatchObject({
      rank: 1,
      bestRank: 1,
      points: 875,
    });
    expect(player.battingForm.length).toBeGreaterThan(0);
    expect(player.bowlingForm.length).toBeGreaterThan(0);
    expect(player.battingCareer.find((row) => row.format === 'Test')).toMatchObject({ matches: 170, runs: 14445 });
    expect(player.bowlingCareer.find((row) => row.format === 'Test')).toMatchObject({ wickets: 74 });
    expect((await api('/api/players/not-a-player')).status).toBe(404);
  });

  it('has a local image file for every player and lists different match formats', async () => {
    const all = await api('/api/players');
    for (const player of all.body.players as PlayerSummary[]) {
      expect(existsSync(join(process.cwd(), 'public', player.image)), player.image).toBe(true);
    }

    const matches = await api('/api/matches');
    expect(matches.status).toBe(200);
    const list = matches.body.matches as Array<{ format: string; maxOvers: number }>;
    expect(new Set(list.map((match) => match.format))).toEqual(new Set(['Krikbuzz T10', 'Krikbuzz T20', 'Krikbuzz ODI']));
    expect(new Set(list.map((match) => match.maxOvers))).toEqual(new Set([10, 20, 50]));

    const upcoming = await api('/api/upcoming');
    const fixtures = upcoming.body.upcoming as Array<{ format: string; seriesName: string }>;
    expect(fixtures.some((fixture) => fixture.seriesName === 'Krikbuzz Test Championship')).toBe(true);
    expect(fixtures.some((fixture) => fixture.format === 'Krikbuzz Test')).toBe(true);
    expect(fixtures.some((fixture) => fixture.format === 'Krikbuzz ODI')).toBe(true);
    expect(fixtures.some((fixture) => fixture.format === 'Krikbuzz T20')).toBe(true);
  });
});
