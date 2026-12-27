import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Krikbuzz } from '../src/server/app';
import type { TeamDetail, TeamSummary } from '../src/shared/types';
import { createTestBackend, type TestBackend } from './helpers';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };

const SERVER_OPTIONS = {
  autoSimulator: false,
  simulatorLeader: true,
  seedAdmin: true,
  redisUrl: null,
  llm: NO_LLM,
  jwtSecret: 'teams-secret',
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
  backend = await createTestBackend('krikbuzz-teams-', SERVER_OPTIONS);
  ctx = backend.ctx;
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await backend.cleanup();
});

describe('teams API', () => {
  it('lists Test, Associate and women teams with unique ids', async () => {
    const res = await api('/api/teams');
    expect(res.status).toBe(200);
    const teams = res.body.teams as TeamSummary[];
    const categories = new Set(teams.map((team) => team.category));
    expect(categories).toEqual(new Set(['test', 'associate', 'women']));
    const ids = teams.map((team) => team.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(teams.filter((team) => team.category === 'test').length).toBeGreaterThanOrEqual(12);
    expect(teams.filter((team) => team.category === 'associate').length).toBeGreaterThanOrEqual(8);
    expect(teams.filter((team) => team.category === 'women').length).toBeGreaterThanOrEqual(4);
    for (const team of teams) {
      expect(team.name.length).toBeGreaterThan(0);
      expect(team.shortName.length).toBeGreaterThan(0);
      expect(team.squadSize).toBeGreaterThan(0);
    }
  });

  it('searches teams by name or code', async () => {
    const india = await api('/api/teams?q=india');
    expect((india.body.teams as TeamSummary[]).map((team) => team.id)).toEqual(
      expect.arrayContaining(['india', 'india-women']),
    );
    const aus = await api('/api/teams?q=AUS');
    expect((aus.body.teams as TeamSummary[]).length).toBeGreaterThan(0);
    const none = await api('/api/teams?q=zzzz-no-team');
    expect(none.body.teams).toEqual([]);
  });

  it('returns a team page with facts, grouped squad and career stats', async () => {
    const res = await api('/api/teams/india');
    expect(res.status).toBe(200);
    const team = res.body.team as TeamDetail;
    expect(team.name).toBe('India');
    expect(team.category).toBe('test');
    expect(team.matchTeamName).toBe('India');
    expect(team.captain.length).toBeGreaterThan(0);
    expect(team.homeVenues.length).toBeGreaterThan(0);
    const roles = team.squad.map((group) => group.role);
    expect(roles).toContain('Batters');
    expect(roles).toContain('Bowlers');
    const flat = team.squad.flatMap((group) => group.players);
    expect(flat.some((player) => player.playerId === 'jasprit-bumrah')).toBe(true);
    expect(flat.some((player) => player.playerId === null)).toBe(true);
    expect(new Set(flat.map((player) => player.name)).size).toBe(flat.length);
    const testTable = team.stats.find((table) => table.format === 'Test');
    expect(testTable).toBeTruthy();
    expect(testTable!.bowling[0].name).toBe('Ravindra Jadeja');
    expect(testTable!.bowling.map((row) => row.name)).toContain('Jasprit Bumrah');
    expect(testTable!.batting.length).toBeGreaterThan(0);
  });

  it('shows a playing XI, bench and support staff with local avatars on every team page', async () => {
    const india = (await api('/api/teams/india')).body.team as TeamDetail;
    expect(india.playingXI).toHaveLength(11);
    expect(india.playingXI[0].name).toBe('Rohit Sharma');
    expect(india.playingXI.find((player) => player.captain)?.name).toBe('Rohit Sharma');
    expect(india.playingXI.find((player) => player.keeper)?.name).toBe('Rishabh Pant');
    expect(india.bench.some((player) => player.name === 'Yashasvi Jaiswal')).toBe(true);
    expect(india.bench.some((player) => player.name === 'KL Rahul')).toBe(true);
    expect(india.supportStaff[0]).toMatchObject({ role: 'Head Coach', name: 'Gautam Gambhir' });
    expect(india.supportStaff.length).toBeGreaterThanOrEqual(8);
    for (const player of [...india.playingXI, ...india.bench]) {
      expect(player.image, player.name).toMatch(/^\/players\/.+\.svg$/);
      expect(existsSync(join(process.cwd(), 'public', player.image!)), player.name).toBe(true);
    }
    for (const member of india.supportStaff) {
      expect(member.image, member.name).toMatch(/^\/players\/staff-.+\.svg$/);
      expect(existsSync(join(process.cwd(), 'public', member.image)), member.name).toBe(true);
    }

    const teams = (await api('/api/teams')).body.teams as TeamSummary[];
    for (const summary of teams) {
      const detail = (await api(`/api/teams/${summary.id}`)).body.team as TeamDetail;
      expect(detail.supportStaff.length, summary.id).toBeGreaterThan(0);
      expect(detail.supportStaff[0].role, summary.id).toBe('Head Coach');
      expect(detail.supportStaff[0].name, summary.id).toBe(detail.coach);
      expect(detail.playingXI.length, summary.id).toBeGreaterThan(0);
      expect(detail.bench.length, summary.id).toBeGreaterThan(0);
      for (const player of [...detail.playingXI, ...detail.bench]) {
        expect(player.image, `${summary.id}:${player.name}`).toMatch(/^\/players\/.+\.svg$/);
        expect(existsSync(join(process.cwd(), 'public', player.image!)), `${summary.id}:${player.name}`).toBe(true);
      }
      for (const member of detail.supportStaff) {
        expect(existsSync(join(process.cwd(), 'public', member.image)), `${summary.id}:${member.name}`).toBe(true);
      }
    }
  });

  it('keeps women teams separate and fills their squad with women players', async () => {
    const res = await api('/api/teams/india-women');
    expect(res.status).toBe(200);
    const team = res.body.team as TeamDetail;
    expect(team.gender).toBe('women');
    expect(team.matchTeamName).toBeNull();
    const names = team.squad.flatMap((group) => group.players).map((player) => player.name);
    expect(names).toContain('Smriti Mandhana');
    expect(names).not.toContain('Jasprit Bumrah');
    expect((await api('/api/teams/not-a-team')).status).toBe(404);
  });
});
