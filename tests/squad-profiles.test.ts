import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Krikbuzz } from '../src/server/app';
import type { MatchSquads, PlayerProfile, PlayerSummary, TeamDetail } from '../src/shared/types';
import { TEAM_XI } from '../src/server/teamXi';
import { createTestBackend, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };

const SERVER_OPTIONS = {
  autoSimulator: false,
  simulatorLeader: true,
  seedAdmin: true,
  redisUrl: null,
  llm: NO_LLM,
  jwtSecret: 'squad-profiles-secret',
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
  backend = await createTestBackend('krikbuzz-squad-profiles-', SERVER_OPTIONS);
  ctx = backend.ctx;
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('squad player profiles', () => {
  it('lists every player from the eight demo playing XIs', async () => {
    const res = await api('/api/players');
    expect(res.status).toBe(200);
    const players = res.body.players as PlayerSummary[];
    const names = new Set(players.map((player) => player.name));
    let total = 0;
    for (const xi of Object.values(TEAM_XI)) {
      expect(xi.players).toHaveLength(11);
      for (const item of xi.players) {
        total += 1;
        expect(names.has(item.name), item.name).toBe(true);
      }
    }
    expect(new Set(players.map((player) => player.id)).size).toBe(players.length);
    expect(players.length).toBeGreaterThanOrEqual(total);
    expect(players.filter((player) => player.gender === 'men').length).toBeGreaterThanOrEqual(total);
    expect(players.some((player) => player.gender === 'women')).toBe(true);
  });

  it('serves a full profile with local portrait, form and career rows for squad players', async () => {
    const res = await api('/api/players');
    const players = res.body.players as PlayerSummary[];
    for (const player of players) {
      expect(existsSync(join(process.cwd(), 'public', player.image)), player.image).toBe(true);
    }
    for (const name of ['Rohit Sharma', 'Virat Kohli', 'Ben Stokes', 'Pat Cummins', 'Babar Azam', 'Kane Williamson', 'Wanindu Hasaranga', 'Nicholas Pooran']) {
      const summary = players.find((player) => player.name === name);
      expect(summary, name).toBeTruthy();
      const detail = await api(`/api/players/${summary!.id}`);
      expect(detail.status, name).toBe(200);
      const profile = detail.body.player as PlayerProfile;
      expect(profile.name).toBe(name);
      expect(profile.born).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(profile.birthPlace.length).toBeGreaterThan(0);
      expect(profile.battingStyle.length).toBeGreaterThan(0);
      expect(profile.bowlingStyle.length).toBeGreaterThan(0);
      expect(profile.battingCareer.length).toBeGreaterThanOrEqual(3);
      expect(profile.battingForm.length).toBeGreaterThan(0);
      for (const row of profile.battingCareer) {
        expect(row.runs).toBeGreaterThanOrEqual(0);
        expect(row.average).toBeGreaterThan(0);
        expect(row.strikeRate).toBeGreaterThan(0);
      }
      for (const row of profile.bowlingCareer) {
        expect(row.wickets).toBeGreaterThan(0);
        expect(row.economy).toBeGreaterThan(0);
      }
      if (profile.role.toLowerCase().includes('bowler')) {
        expect(profile.bowlingCareer.length).toBeGreaterThanOrEqual(2);
        expect(profile.bowlingForm.length).toBeGreaterThan(0);
      }
    }
  });

  it('links every playing XI player to a profile and keeps team stats sensible', async () => {
    const squads = (await api('/api/matches/demo/squads')).body.squads as MatchSquads;
    for (const team of [squads.home, squads.away]) {
      for (const player of team.players) {
        expect(player.playerId, player.name).toBeTruthy();
        expect((await api(`/api/players/${player.playerId}`)).status).toBe(200);
      }
    }

    const india = (await api('/api/teams/india')).body.team as TeamDetail;
    const flat = india.squad.flatMap((group) => group.players);
    for (const name of ['Rohit Sharma', 'Virat Kohli', 'Hardik Pandya', 'Mohammed Siraj']) {
      const entry = flat.find((player) => player.name === name);
      expect(entry?.playerId, name).toBeTruthy();
      expect(entry?.image, name).toMatch(/^\/players\/.+\.svg$/);
    }
    const testTable = india.stats.find((table) => table.format === 'Test');
    expect(testTable).toBeTruthy();
    expect(testTable!.bowling[0].name).toBe('Ravindra Jadeja');
    expect(testTable!.bowling.some((row) => row.name === 'Jasprit Bumrah')).toBe(true);
  });
});
