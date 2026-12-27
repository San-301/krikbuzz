/**
 * Live LLM verification. Uses the provider configured in .env and a temporary local SQLite DB.
 * Run: npm run verify:llm
 * Checks: provider call, commentary upgrade, AI moderation, grounded Ask, and refusal.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKrikbuzz } from '../src/server/app';
import { LLMClient } from '../src/server/llm';
import type { BallEvent, MatchEvent } from '../src/shared/types';

const results: Array<{ name: string; ok: boolean; detail: string }> = [];
function record(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<number> {
  const tempDir = mkdtempSync(join(tmpdir(), 'krikbuzz-llm-'));
  const ctx = await createKrikbuzz({
    autoSimulator: false,
    simulatorLeader: true,
    seedAdmin: true,
    databaseUrl: null,
    dbPath: join(tempDir, 'verify.db'),
    adminEmail: 'admin@verify.local',
    adminPassword: 'verify-pass-123',
    adminName: 'Verify Admin',
    jwtSecret: 'verify-secret',
  });
  let exitCode = 0;
  try {
    const { port } = await ctx.listen(0, '127.0.0.1');
    const base = `http://127.0.0.1:${port}`;
    const info = ctx.ai.info();
    console.log(`Provider: ${info.provider} / ${info.model} (configured: ${info.configured})\n`);
    if (!info.configured) {
      record('provider configured', false, 'No usable LLM key in .env.');
      return 1;
    }

    const request = async (path: string, options: { method?: string; token?: string; body?: unknown } = {}) => {
      const response = await fetch(`${base}${path}`, {
        method: options.method || 'GET',
        headers: {
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      let body: any = null;
      try { body = await response.json(); } catch { body = null; }
      return { status: response.status, body };
    };

    // 1. Basic provider call.
    const client = new LLMClient(ctx.config.llm);
    try {
      const text = await client.complete(
        [{ role: 'user', content: 'Reply with the single word OK.' }],
        { maxTokens: 8, temperature: 0 },
      );
      record('provider call', /ok/i.test(text), `reply: ${text.slice(0, 60)}`);
    } catch (err) {
      record('provider call', false, err instanceof Error ? err.message : String(err));
      return 1;
    }

    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@verify.local', password: 'verify-pass-123' },
    });
    const adminToken = login.body?.token as string;

    // 2. Commentary upgrade: simulate a few balls and wait for a WS commentary event.
    const commentaryEvents: Array<{ seq: number; commentary: string }> = [];
    const subscription = ctx.hub.subscribe('demo', (event: MatchEvent) => {
      if (event.type === 'commentary') commentaryEvents.push({ seq: event.seq, commentary: event.commentary });
    });
    await subscription.ready;
    let commentaryOk = false;
    let commentaryDetail = 'no upgraded commentary event arrived';
    for (let i = 0; i < 3 && !commentaryOk; i += 1) {
      const sim = await request('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
      const ball = sim.body?.ball as BallEvent | undefined;
      if (!ball) {
        commentaryDetail = `simulate failed (${sim.status})`;
        break;
      }
      const deadline = Date.now() + 7000;
      while (Date.now() < deadline) {
        const hit = commentaryEvents.find((e) => e.seq === ball.seq);
        if (hit) {
          commentaryOk = true;
          commentaryDetail = `seq ${ball.seq}: "${hit.commentary}"`;
          break;
        }
        await sleep(100);
      }
      if (!commentaryOk) commentaryDetail = `tried ${i + 1} ball(s), no upgrade (instant fallback stayed)`;
    }
    subscription.unsubscribe();
    record('commentary upgrade', commentaryOk, commentaryDetail);

    // 3. AI moderation. Sign up a fresh fan for each check.
    const signup = async (email: string) => {
      const res = await request('/api/auth/signup', {
        method: 'POST',
        body: { name: 'LLM Verify Fan', email, password: 'password123' },
      });
      return res.body?.token as string;
    };
    const benignToken = await signup('moderation-benign@verify.local');
    const benign = await request('/api/matches/demo/chat', {
      method: 'POST', token: benignToken, body: { text: 'Great over! This chase is getting exciting.' },
    });
    record('moderation allows normal fan chat', benign.status === 201, `HTTP ${benign.status}`);
    const abuseToken = await signup('moderation-abuse@verify.local');
    const abuse = await request('/api/matches/demo/chat', {
      method: 'POST', token: abuseToken, body: { text: 'You are a disgusting human being and everyone here hates you.' },
    });
    record(
      'AI moderation blocks subtle abuse with 422',
      abuse.status === 422 && abuse.body?.code === 'MODERATION_BLOCKED',
      `HTTP ${abuse.status}${abuse.body?.reason ? ` (${abuse.body.reason})` : ''}`,
    );

    // 4. Grounded Ask that reaches the LLM (bypasses direct rules).
    const grounded = await request('/api/matches/demo/ask', {
      method: 'POST', body: { question: 'Give me a short summary of how this match is going.' },
    });
    record(
      'grounded Ask uses LLM',
      grounded.status === 200 && grounded.body?.source === 'llm' && typeof grounded.body?.answer === 'string',
      `source=${grounded.body?.source}: ${String(grounded.body?.answer || '').slice(0, 110)}`,
    );
    const refusal = await request('/api/matches/demo/ask', {
      method: 'POST', body: { question: 'What is the capital of France?' },
    });
    record(
      'Ask refuses outside knowledge',
      refusal.status === 200 && refusal.body?.source === 'refusal' && String(refusal.body?.answer).includes('only answer from the stored match data'),
      `source=${refusal.body?.source}: ${String(refusal.body?.answer || '').slice(0, 90)}`,
    );

    exitCode = results.every((r) => r.ok) ? 0 : 1;
    return exitCode;
  } finally {
    await ctx.close().catch(() => undefined);
    rmSync(tempDir, { recursive: true, force: true });
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('verification failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
