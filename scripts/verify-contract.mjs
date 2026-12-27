/**
 * Manual contract check for any running Krikbuzz Live server.
 * Usage:
 *   npm run verify:contract -- http://127.0.0.1:4000
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run verify:contract -- https://YOUR-APP.onrender.com
 *
 * Checks every required endpoint, WebSocket replay, auth roles, predictions, chat
 * moderation/rate limit and grounded Ask. It also calls /api/matches/demo/simulate as
 * admin when admin credentials are available in the environment or local .env.
 */
import 'dotenv/config';
import WebSocket from 'ws';

const base = (process.argv[2] || process.env.KRIKBUZZ_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const wsBase = base.replace(/^http/i, 'ws');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures += 1;
  return ok;
}

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  let body = null;
  try { body = await response.json(); } catch { body = null; }
  return { status: response.status, body, headers: response.headers };
}

function openSocket(query) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/ws?${query}`);
    const messages = [];
    ws.on('message', (data) => {
      try { messages.push(JSON.parse(data.toString())); } catch { /* ignore non-JSON */ }
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
    setTimeout(() => reject(new Error('WebSocket open timeout')), 5000);
  });
}

async function waitFor(predicate, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (predicate()) return true;
    await sleep(25);
  }
  return predicate();
}

async function main() {
  console.log(`Contract check against ${base}\n`);

  const health = await request('/api/health');
  if (!check('GET /api/health -> {status:"ok"}', health.status === 200 && health.body?.status === 'ok', JSON.stringify(health.body))) return;
  const meta = await request('/api/meta');
  check('GET /api/meta', meta.status === 200, `storage=${meta.body?.storage?.engine}, hub=${meta.body?.realtime?.hub}, llm=${meta.body?.llm?.configured ? meta.body.llm.provider : 'instant'}`);

  const matchList = await request('/api/matches');
  const matches = matchList.body?.matches ?? [];
  check('GET /api/matches lists demo', matchList.status === 200 && matches.some((m) => m.id === 'demo'), `${matches.length} match(es)`);
  const snapshotRes = await request('/api/matches/demo');
  const snapshot = snapshotRes.body?.match;
  check('GET /api/matches/demo scoreboard fields', snapshotRes.status === 200 && snapshot?.id === 'demo' && typeof snapshot.runs === 'number' && typeof snapshot.overs === 'string' && typeof snapshot.runRate === 'number', `${snapshot?.runs}/${snapshot?.wickets} ${snapshot?.overs} ov, phase=${snapshot?.phase}`);

  const ballsRes = await request('/api/matches/demo/balls?since=0');
  const balls = ballsRes.body?.balls ?? [];
  const increasing = balls.every((ball, index) => Number.isInteger(ball.seq) && (index === 0 || ball.seq > balls[index - 1].seq));
  check('GET /api/matches/demo/balls?since=0 returns ordered seqs', ballsRes.status === 200 && Array.isArray(balls) && increasing, `${balls.length} ball(s)`);
  if (balls.length > 0) {
    const tail = balls[balls.length - 1].seq;
    const after = await request(`/api/matches/demo/balls?since=${tail}`);
    check('balls since=<seq> returns only later balls', after.status === 200 && (after.body?.balls ?? []).every((b) => b.seq > tail));
  }
  const badSince = await request('/api/matches/demo/balls?since=abc');
  check('balls rejects invalid since with 400', badSince.status === 400, `HTTP ${badSince.status}`);

  // Live WebSocket: wait for one automatic ball.
  const startSeq = snapshot?.lastSeq ?? 0;
  let liveSocket;
  try {
    liveSocket = await openSocket('matchId=demo');
    const gotLive = await waitFor(
      () => liveSocket.messages.some((m) => m.type === 'ball' && Number.isInteger(m.seq) && m.seq > startSeq),
      12000,
    );
    const liveEvent = liveSocket.messages.find((m) => m.type === 'ball' && m.seq > startSeq);
    check('WS /ws?matchId=demo delivers a live ball in <=12 s', gotLive, liveEvent ? `seq ${liveEvent.seq}` : 'no live ball');
  } finally {
    liveSocket?.ws.close();
  }

  // Reconnect replay: ask for the last few stored balls with since.
  const latest = (await request('/api/matches/demo')).body?.match?.lastSeq ?? 0;
  if (latest > 0) {
    const since = Math.max(0, latest - 2);
    const expected = ((await request(`/api/matches/demo/balls?since=${since}`)).body?.balls ?? []).map((b) => b.seq);
    const replay = await openSocket(`matchId=demo&since=${since}`);
    try {
      if (expected.length > 0) {
        await waitFor(() => replay.messages.some((m) => m.type === 'ball' && m.seq >= expected[expected.length - 1]), 3000);
        const received = replay.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
        check('WS since=<seq> replays missed balls in order', JSON.stringify(received.slice(0, expected.length)) === JSON.stringify(expected), `expected [${expected.join(',')}], got [${received.slice(0, expected.length).join(',')}]`);
      }
    } finally {
      replay.ws.close();
    }
  }

  // Auth and roles.
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const signup = await request('/api/auth/signup', { method: 'POST', body: { name: 'Verify Fan', email: `verify-fan-${suffix}@example.com`, password: 'password123', role: 'admin' } });
  const fanToken = signup.body?.token;
  check('POST /api/auth/signup returns token + user with role fan', signup.status === 201 && Boolean(fanToken) && signup.body?.user?.role === 'fan', `role=${signup.body?.user?.role}`);
  const login = await request('/api/auth/login', { method: 'POST', body: { email: `verify-fan-${suffix}@example.com`, password: 'password123' } });
  check('POST /api/auth/login returns token + user', login.status === 200 && Boolean(login.body?.token) && login.body?.user?.email === `verify-fan-${suffix}@example.com`);
  const me = await request('/api/auth/me', { token: fanToken });
  check('GET /api/auth/me accepts Bearer token', me.status === 200 && me.body?.user?.role === 'fan');

  // Admin-only simulate.
  const anonSim = await request('/api/matches/demo/simulate', { method: 'POST', body: {} });
  check('POST /simulate without token -> 401', anonSim.status === 401, `HTTP ${anonSim.status}`);
  const fanSim = await request('/api/matches/demo/simulate', { method: 'POST', token: fanToken, body: {} });
  check('POST /simulate as fan -> 403', fanSim.status === 403, `HTTP ${fanSim.status}`);
  if (process.env.SKIP_ADMIN === '1') {
    console.log('SKIP  admin simulate success check: SKIP_ADMIN=1 (run without it and with ADMIN_PASSWORD for the full check)');
  } else if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const adminLogin = await request('/api/auth/login', { method: 'POST', body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
    const adminToken = adminLogin.body?.token;
    if (adminLogin.status === 200 && adminToken) {
      const adminSim = await request('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
      check('POST /simulate as admin -> 200 with ball', adminSim.status === 200 && Number.isInteger(adminSim.body?.ball?.seq), `HTTP ${adminSim.status}, seq ${adminSim.body?.ball?.seq ?? '-'}`);
    } else {
      check('Admin login for simulate check', false, `HTTP ${adminLogin.status} (set ADMIN_EMAIL and ADMIN_PASSWORD for the target server)`);
    }
  } else {
    console.log('SKIP  admin simulate success check: set ADMIN_EMAIL and ADMIN_PASSWORD for the target server');
  }

  // Predictions and leaderboard.
  const target = (await request('/api/matches/demo')).body?.match?.predictionTarget;
  if (target) {
    const anonPred = await request('/api/matches/demo/predictions', { method: 'POST', body: { innings: target.innings, over: target.over, bucket: '6-10' } });
    check('POST predictions without token -> 401', anonPred.status === 401, `HTTP ${anonPred.status}`);
    const wrongPred = await request('/api/matches/demo/predictions', { method: 'POST', token: fanToken, body: { innings: target.innings, over: target.over + 1, bucket: '6-10' } });
    check('POST predictions for a locked over -> 409', wrongPred.status === 409, `HTTP ${wrongPred.status}, code=${wrongPred.body?.code}`);
    const pred = await request('/api/matches/demo/predictions', { method: 'POST', token: fanToken, body: { innings: target.innings, over: target.over, bucket: '6-10' } });
    check('POST predictions for the open target -> 201', pred.status === 201 && Boolean(pred.body?.prediction), `target innings ${target.innings}, over ${target.over}`);
    const dup = await request('/api/matches/demo/predictions', { method: 'POST', token: fanToken, body: { innings: target.innings, over: target.over, bucket: '0-5' } });
    check('Duplicate prediction -> 409', dup.status === 409, `HTTP ${dup.status}, code=${dup.body?.code}`);
  } else {
    console.log('SKIP  prediction write check: no open target at this moment');
  }
  const board = await request('/api/matches/demo/leaderboard');
  check('GET leaderboard returns array', board.status === 200 && Array.isArray(board.body?.leaderboard), `${board.body?.leaderboard?.length ?? 0} row(s)`);

  // Chat moderation and rate limit.
  const chatFan = await request('/api/auth/signup', { method: 'POST', body: { name: 'Chat Verify', email: `verify-chat-${suffix}@example.com`, password: 'password123' } });
  const chatToken = chatFan.body?.token;
  const abuse = await request('/api/matches/demo/chat', { method: 'POST', token: chatToken, body: { text: 'You are an idiot and I will kill you' } });
  check('POST chat abuse -> 422 MODERATION_BLOCKED', abuse.status === 422 && abuse.body?.code === 'MODERATION_BLOCKED', `HTTP ${abuse.status}`);
  const statuses = [];
  for (let i = 1; i <= 5; i += 1) {
    const msg = await request('/api/matches/demo/chat', { method: 'POST', token: chatToken, body: { text: `Verify message ${i}` } });
    statuses.push(msg.status);
  }
  check('POST chat accepts 5 messages', statuses.every((status) => status === 201), statuses.join(','));
  const limited = await request('/api/matches/demo/chat', { method: 'POST', token: chatToken, body: { text: 'Verify sixth message' } });
  check('6th chat message -> 429 with Retry-After', limited.status === 429 && Boolean(limited.headers.get('retry-after')), `HTTP ${limited.status}, Retry-After=${limited.headers.get('retry-after') || '-'}`);
  const history = await request('/api/matches/demo/chat?limit=10');
  check('GET chat history is public', history.status === 200 && Array.isArray(history.body?.messages) && history.body.messages.some((m) => m.text === 'Verify message 5'));

  // Ask the Match: grounded answer and refusal.
  const ask = await request('/api/matches/demo/ask', { method: 'POST', body: { question: 'Who is the top scorer?' } });
  check('POST ask top scorer -> grounded answer', ask.status === 200 && typeof ask.body?.answer === 'string' && ask.body.answer.length > 0, `source=${ask.body?.source}`);
  const refusal = await request('/api/matches/demo/ask', { method: 'POST', body: { question: 'Who won the 2011 Cricket World Cup?' } });
  check('POST ask outside data -> refusal', refusal.status === 200 && typeof refusal.body?.answer === 'string' && refusal.body.answer.includes('only answer from the stored match data'), `source=${refusal.body?.source}`);

  // Extra feature smoke checks.
  for (const path of ['/api/upcoming', '/api/series', '/api/rankings?gender=men&format=Test&category=batting', '/api/players?q=root', '/api/teams/india', '/api/matches/demo/scorecard', '/api/matches/demo/squads', '/api/matches/demo/summary/latest']) {
    const res = await request(path);
    check(`GET ${path}`, res.status === 200, `HTTP ${res.status}`);
  }

  console.log(failures === 0 ? '\nContract check PASSED.' : `\nContract check FAILED (${failures} check(s)).`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Contract check error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
