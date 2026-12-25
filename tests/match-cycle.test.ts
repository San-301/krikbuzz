import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKrikbuzz, type Krikbuzz } from '../src/server/app';
import type { BallEvent, MatchSnapshot, SummaryRecord } from '../src/shared/types';

const NO_LLM = { provider: 'none' as const, apiKey: '', baseUrl: '', model: '', timeoutMs: 1000 };
let ctx: Krikbuzz;
let baseUrl: string;
let tempDir: string;
let adminToken: string;

async function api(path: string, init: RequestInit = {}): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  return { status: response.status, body: await response.json() };
}

async function simulate(): Promise<BallEvent> {
  const res = await api('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: '{}',
  });
  expect(res.status).toBe(200);
  return res.body.ball as BallEvent;
}

beforeAll(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'krikbuzz-cycle-'));
  ctx = await createKrikbuzz({
    dbPath: join(tempDir, 'cycle.db'),
    autoSimulator: false,
    simulatorLeader: true,
    seedAdmin: true,
    redisUrl: null,
    llm: NO_LLM,
    adminEmail: 'admin@cycle.local',
    adminPassword: 'adminpass123',
    jwtSecret: 'cycle-secret',
  });
  const address = await ctx.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const login = await api('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@cycle.local', password: 'adminpass123' }),
  });
  adminToken = login.body.token;
});

afterAll(async () => {
  await ctx.close();
  rmSync(tempDir, { recursive: true, force: true });
});

describe('full demo match cycle', () => {
  it('keeps a correct scorecard, ends both innings, publishes a summary and loops with higher seqs', async () => {
    const start = (await api('/api/matches/demo')).body.match as MatchSnapshot;
    const firstCycle = start.cycle;
    let lastBall: BallEvent | null = null;
    let lastCycleOneSeq = 0;
    let sawFinished = false;
    let resultText = '';
    let inningsSeen = new Set<number>();
    let nextCycleBall: BallEvent | null = null;

    for (let i = 0; i < 500; i++) {
      const ball = await simulate();
      if (lastBall) expect(ball.seq).toBe(lastBall.seq + 1);
      lastBall = ball;
      inningsSeen.add(ball.innings);
      if (ball.cycle === firstCycle) lastCycleOneSeq = ball.seq;

      const res = await api('/api/matches/demo');
      const snapshot = res.body.match as MatchSnapshot;
      if (ball.cycle === firstCycle && snapshot.phase === 'finished' && snapshot.result) {
        sawFinished = true;
        resultText = snapshot.result.text;
      }
      if (ball.cycle === firstCycle + 1) {
        nextCycleBall = ball;
        break;
      }
    }

    expect(sawFinished).toBe(true);
    expect(resultText.length).toBeGreaterThan(10);
    expect([...inningsSeen].sort()).toEqual([1, 2]);
    expect(nextCycleBall).not.toBeNull();
    expect(nextCycleBall!.seq).toBe(lastCycleOneSeq + 1);
    expect(nextCycleBall!.cycle).toBe(firstCycle + 1);

    const allBalls = (await api('/api/matches/demo/balls?since=0')).body.balls as BallEvent[];
    expect(allBalls.length).toBeGreaterThanOrEqual(2);

    // Rebuild every innings score from deliveries and compare with each stored scoreAfter.
    const running = new Map<string, { runs: number; wickets: number; legal: number }>();
    let maxSeq = 0;
    for (const ball of allBalls) {
      expect(ball.seq).toBeGreaterThan(maxSeq);
      maxSeq = ball.seq;
      expect(ball.commentary.trim().length).toBeGreaterThan(0);
      const key = `${ball.cycle}:${ball.innings}`;
      const state = running.get(key) || { runs: 0, wickets: 0, legal: 0 };
      state.runs += ball.runs;
      if (ball.isWicket) state.wickets += 1;
      if (ball.legal) state.legal += 1;
      running.set(key, state);
      expect(ball.scoreAfter.runs).toBe(state.runs);
      expect(ball.scoreAfter.wickets).toBe(state.wickets);
      expect(ball.scoreAfter.legalBalls).toBe(state.legal);
      expect(ball.scoreAfter.overs).toBe(`${Math.floor(state.legal / 6)}.${state.legal % 6}`);
      const expectedRate = state.legal > 0 ? Math.round(((state.runs * 6) / state.legal) * 100) / 100 : 0;
      expect(ball.scoreAfter.runRate).toBe(expectedRate);
    }

    const summaryRes = await api('/api/matches/demo/summary/latest');
    expect(summaryRes.status).toBe(200);
    const summary = summaryRes.body.summary as SummaryRecord;
    expect(summary).toBeTruthy();
    expect(summary.cycle).toBe(firstCycle);
    expect(summary.innings).toBe(2);
    expect(summary.highlights).toHaveLength(3);
    expect(summary.summary.length).toBeGreaterThan(20);

    // The second cycle starts at 0/0 and keeps the globally increasing sequence.
    const fresh = (await api('/api/matches/demo')).body.match as MatchSnapshot;
    expect(fresh.cycle).toBe(firstCycle + 1);
    expect(fresh.lastSeq).toBe(nextCycleBall!.seq);
  });
});
