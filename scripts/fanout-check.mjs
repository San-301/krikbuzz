/**
 * Fan-out check for any running Krikbuzz Live server (local or public HTTPS).
 * Usage:
 *   npm run verify:fanout -- http://127.0.0.1:4000
 *   npm run verify:fanout -- https://your-app.example.com
 * Opens 50 WebSockets, waits for the next automatic ball, and checks all 50 got it within 1 s.
 */
import WebSocket from 'ws';

const base = (process.argv[2] || process.env.KRIKBUZZ_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const wsBase = base.replace(/^http/i, 'ws');

async function main() {
  let health;
  try {
    const response = await fetch(`${base}/api/health`);
    health = await response.json();
  } catch (err) {
    console.error(`FAIL  cannot reach ${base}: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
  if (health?.status !== 'ok') {
    console.error('FAIL  /api/health did not return { status: "ok" }');
    process.exit(1);
  }
  const matchRes = await fetch(`${base}/api/matches/demo`);
  const matchJson = await matchRes.json();
  const startSeq = matchJson?.match?.lastSeq ?? 0;
  console.log(`Server: ${base} (lastSeq=${startSeq}). Opening 50 WebSockets...`);

  const sockets = [];
  const opened = await Promise.all(Array.from({ length: 50 }, (_, index) => new Promise((resolve) => {
    const ws = new WebSocket(`${wsBase}/ws?matchId=demo`);
    const entry = { ws, index, opened: false, arrivals: new Map() };
    sockets.push(entry);
    ws.on('open', () => {
      entry.opened = true;
      resolve(true);
    });
    ws.on('error', (err) => {
      if (!entry.opened) resolve(false);
      console.error(`socket ${index} error: ${err.message}`);
    });
    ws.on('message', (data) => {
      let event;
      try { event = JSON.parse(data.toString()); } catch { return; }
      if (event.type === 'ball' && typeof event.seq === 'number' && !entry.arrivals.has(event.seq)) {
        entry.arrivals.set(event.seq, Date.now());
      }
    });
    setTimeout(() => { if (!entry.opened) resolve(false); }, 5000);
  })));

  const openCount = opened.filter(Boolean).length;
  if (openCount !== 50) {
    for (const entry of sockets) entry.ws.close();
    console.error(`FAIL  only ${openCount}/50 WebSockets opened.`);
    process.exit(1);
  }

  const deadline = Date.now() + 15000;
  let seq = null;
  while (Date.now() < deadline && seq === null) {
    for (const entry of sockets) {
      for (const candidate of entry.arrivals.keys()) {
        if (candidate > startSeq) { seq = candidate; break; }
      }
      if (seq !== null) break;
    }
    if (seq === null) await new Promise((resolve) => setTimeout(resolve, 25));
  }

  if (seq === null) {
    for (const entry of sockets) entry.ws.close();
    console.error('FAIL  no live ball arrived within 15 s. Is the simulator running?');
    process.exit(1);
  }

  // Wait until every socket received that ball, or 2 s pass.
  const waitUntil = Date.now() + 2000;
  const allHave = () => sockets.every((entry) => entry.arrivals.has(seq));
  while (!allHave() && Date.now() < waitUntil) await new Promise((resolve) => setTimeout(resolve, 10));
  const received = sockets.filter((entry) => entry.arrivals.has(seq));
  for (const entry of sockets) entry.ws.close();

  const times = received.map((entry) => entry.arrivals.get(seq));
  const first = Math.min(...times);
  const last = Math.max(...times);
  const spread = last - first;
  if (received.length !== 50) {
    console.error(`FAIL  ball seq ${seq} reached only ${received.length}/50 sockets.`);
    process.exit(1);
  }
  if (spread > 1000) {
    console.error(`FAIL  ball seq ${seq} reached all 50 sockets, but the spread was ${spread} ms (limit 1000 ms).`);
    process.exit(1);
  }
  console.log(`PASS  ball seq ${seq} reached all 50 sockets. Fan-out spread: ${spread} ms (limit 1000 ms).`);
}

main().catch((err) => {
  console.error('FAIL', err instanceof Error ? err.message : err);
  process.exit(1);
});
