/**
 * Cluster check: two Krikbuzz Live instances sharing PostgreSQL and Redis.
 * Usage:
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run verify:cluster -- http://127.0.0.1:4100 http://127.0.0.1:4101
 * Checks:
 *   1. Both instances report PostgreSQL + redis hub, and only one simulator leader.
 *   2. A ball from the leader reaches WebSockets on BOTH instances.
 *   3. A follower /simulate call returns 409 SIMULATOR_REMOTE.
 *   4. Chat fan-out reaches both instances, and the 5-per-10s limit is shared across both.
 */
import WebSocket from 'ws';

const bases = process.argv.slice(2);
if (bases.length < 2) {
  console.error('Usage: npm run verify:cluster -- <leaderUrl> <followerUrl>');
  process.exit(1);
}
const [leader, follower] = bases.map((b) => b.replace(/\/+$/, ''));
const adminEmail = process.env.ADMIN_EMAIL || 'admin@krikbuzz.dev';
const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

const api = async (base, path, options = {}) => {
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
};

const openWs = (base, { since } = {}) => new Promise((resolve, reject) => {
  const wsUrl = `${base.replace(/^http/i, 'ws')}/ws?matchId=demo${since === undefined ? '' : `&since=${since}`}`;
  const ws = new WebSocket(wsUrl);
  const messages = [];
  ws.on('message', (data) => {
    try { messages.push(JSON.parse(data.toString())); } catch { /* ignore */ }
  });
  ws.once('open', () => resolve({ ws, messages }));
  ws.once('error', reject);
});
const waitFor = async (predicate, timeoutMs, label) => {
  const end = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > end) throw new Error(`timeout waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 20));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures += 1;
};

async function main() {
  const metaA = await api(leader, '/api/meta');
  const metaB = await api(follower, '/api/meta');
  check('leader storage + hub', metaA.body?.storage?.engine === 'postgres' && metaA.body?.realtime?.hub === 'redis', JSON.stringify({ storage: metaA.body?.storage, hub: metaA.body?.realtime?.hub, leader: metaA.body?.simulator?.leader }));
  check('follower storage + hub', metaB.body?.storage?.engine === 'postgres' && metaB.body?.realtime?.hub === 'redis', JSON.stringify({ storage: metaB.body?.storage, hub: metaB.body?.realtime?.hub, leader: metaB.body?.simulator?.leader }));
  if (metaA.body?.simulator?.leader && metaB.body?.simulator?.leader) {
    check('only one simulator leader', false, 'both instances have SIMULATOR_ENABLED=true');
  } else {
    check('only one simulator leader', true);
  }

  const adminLogin = await api(leader, '/api/auth/login', { method: 'POST', body: { email: adminEmail, password: adminPassword } });
  const adminToken = adminLogin.body?.token;

  const wsA = await openWs(leader);
  const wsB = await openWs(follower);
  try {
    await sleep(150);

    let ballSeq = null;
    if (adminToken) {
      const sim = await api(leader, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
      ballSeq = sim.body?.ball?.seq ?? null;
      check('leader delivers admin ball', sim.status === 200 && typeof ballSeq === 'number', `seq ${ballSeq}`);
      if (typeof ballSeq === 'number') {
        await waitFor(() => wsA.messages.some((m) => m.type === 'ball' && m.seq === ballSeq) && wsB.messages.some((m) => m.type === 'ball' && m.seq === ballSeq), 2000, 'ball on both sockets');
        check('ball reaches both instances through Redis', true, `seq ${ballSeq}`);
      }
    } else {
      // No admin login: wait for the next automatic ball.
      const before = (await api(leader, '/api/matches/demo')).body?.match?.lastSeq ?? 0;
      await waitFor(() => wsA.messages.some((m) => m.type === 'ball' && m.seq > before) && wsB.messages.some((m) => m.type === 'ball' && m.seq > before), 12000, 'automatic ball on both sockets');
      ballSeq = Math.max(...wsA.messages.filter((m) => m.type === 'ball').map((m) => m.seq));
      check('automatic ball reaches both instances through Redis', true, `seq ${ballSeq}`);
    }

    if (adminToken) {
      const remote = await api(follower, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
      check('follower rejects simulate with 409 SIMULATOR_REMOTE', remote.status === 409 && remote.body?.code === 'SIMULATOR_REMOTE', `HTTP ${remote.status} ${remote.body?.code || ''}`);
    }

    // Shared chat rate limit: 5 accepted, 6th rejected, alternating instances.
    const stamp = Date.now();
    const signup = await api(leader, '/api/auth/signup', { method: 'POST', body: { name: 'Cluster Fan', email: `cluster-${stamp}@example.local`, password: 'password123' } });
    const token = signup.body?.token;
    check('fan signup on leader', signup.status === 201 && Boolean(token), `HTTP ${signup.status}`);
    if (token) {
      const statuses = [];
      for (let i = 1; i <= 5; i += 1) {
        const target = i % 2 === 1 ? leader : follower;
        const res = await api(target, '/api/matches/demo/chat', { method: 'POST', token, body: { text: `Shared limit check message ${i}` } });
        statuses.push(res.status);
      }
      check('5 chat messages accepted across both instances', statuses.every((s) => s === 201), statuses.join(', '));
      const limited = await api(follower, '/api/matches/demo/chat', { method: 'POST', token, body: { text: 'Sixth message must be blocked' } });
      check('6th chat message gets 429 on the other instance', limited.status === 429 && Boolean(limited.headers.get('retry-after')), `HTTP ${limited.status}, Retry-After ${limited.headers.get('retry-after') || '-'}`);
      await waitFor(() => wsA.messages.some((m) => m.type === 'chat' && m.text === 'Shared limit check message 5') && wsB.messages.some((m) => m.type === 'chat' && m.text === 'Shared limit check message 5'), 2000, 'chat on both sockets');
      check('chat reaches both instances through Redis', true);
    }
  } finally {
    wsA.ws.close();
    wsB.ws.close();
  }

  // Replay on the follower: reconnect with an old since and get missed balls in order.
  const all = await api(follower, '/api/matches/demo/balls?since=0');
  const balls = all.body?.balls ?? [];
  if (balls.length >= 2) {
    const since = balls[balls.length - 2].seq;
    const expected = balls[balls.length - 1].seq;
    const replay = await openWs(follower, { since });
    try {
      await waitFor(() => replay.messages.some((m) => m.type === 'ball' && m.seq === expected), 2000, 'follower replay');
      const seqs = replay.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
      check('follower replays missed balls in order', seqs[0] === expected, `seqs ${seqs.slice(0, 3).join(', ')}`);
    } finally {
      replay.ws.close();
    }
  }

  console.log(failures === 0 ? '\nCluster check PASSED.' : `\nCluster check FAILED (${failures} checks).`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Cluster check error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
