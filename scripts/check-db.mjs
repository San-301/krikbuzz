/**
 * Inspect the Krikbuzz Live database used by the server.
 * SQLite (default):   npm run db:check
 * PostgreSQL:         DATABASE_URL=... npm run db:check   (set PG_SCHEMA if not public)
 * Use the same DATABASE_URL / DB_PATH that the running server uses.
 */
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Client } = pg;
const databaseUrl = (process.env.DATABASE_URL || '').trim();
const TABLES = ['users', 'matches', 'match_cycles', 'balls', 'predictions', 'chat_messages', 'summaries', 'match_state', 'push_subscriptions'];
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures += 1;
};

async function inspect(run, label) {
  console.log(`Database: ${label}\n`);
  const counts = {};
  for (const table of TABLES) {
    const rows = await run(`SELECT COUNT(*) AS n FROM ${run.table(table)}`);
    counts[table] = Number(rows[0].n);
  }
  console.log('Table row counts:');
  for (const table of TABLES) console.log(`  ${table.padEnd(20)} ${counts[table]}`);
  console.log('');

  check('all tables exist', Object.values(counts).every((n) => Number.isFinite(n)));
  const demoMatches = await run(`SELECT id FROM ${run.table('matches')} WHERE id = 'demo'`);
  check('demo match row exists', demoMatches.length === 1);
  const roles = await run(`SELECT role, COUNT(*) AS n FROM ${run.table('users')} GROUP BY role ORDER BY role`);
  console.log('Users by role:', roles.map((r) => `${r.role}=${r.n}`).join(', ') || '(none)');
  check('seeded admin exists', roles.some((r) => r.role === 'admin' && Number(r.n) > 0));
  const ballStats = await run(`SELECT COUNT(*) AS n, COUNT(DISTINCT seq) AS distinct_seq, MAX(seq) AS max_seq FROM ${run.table('balls')} WHERE match_id = 'demo'`);
  const stats = ballStats[0] || {};
  const total = Number(stats.n || 0);
  const distinct = Number(stats.distinct_seq || 0);
  console.log(`Demo balls: ${total} (distinct seq=${distinct}, max seq=${stats.max_seq ?? 0})`);
  check('demo ball seq values are unique', total === distinct);
  const lastBalls = await run(`SELECT seq, cycle, innings, over_no, score_runs, score_wickets, commentary FROM ${run.table('balls')} WHERE match_id = 'demo' ORDER BY seq DESC LIMIT 3`);
  for (const ball of lastBalls) {
    console.log(`  seq ${ball.seq}: cycle ${ball.cycle}, innings ${ball.innings}, over ${Number(ball.over_no) + 1}, ${ball.score_runs}/${ball.score_wickets} — ${String(ball.commentary).slice(0, 60)}`);
  }
  const snap = await run(`SELECT cycle, snapshot FROM ${run.table('match_state')} WHERE match_id = 'demo'`);
  if (snap.length > 0) {
    try {
      const parsed = JSON.parse(snap[0].snapshot);
      console.log(`Match state snapshot: cycle ${parsed.cycle}, ${parsed.runs}/${parsed.wickets} ${parsed.overs} ov, phase ${parsed.phase}`);
      check('match_state snapshot is valid JSON', typeof parsed.runs === 'number' && typeof parsed.overs === 'string');
    } catch {
      check('match_state snapshot is valid JSON', false);
    }
  } else {
    check('match_state has a demo snapshot', false, 'start the server once to create it');
  }
  const predictions = await run(`SELECT COUNT(*) AS total, SUM(CASE WHEN points > 0 THEN 1 ELSE 0 END) AS scored FROM ${run.table('predictions')}`);
  console.log(`Predictions: ${predictions[0]?.total ?? 0} total, ${predictions[0]?.scored ?? 0} scored with points`);
  const chat = await run(`SELECT COUNT(*) AS n FROM ${run.table('chat_messages')}`);
  console.log(`Chat messages: ${chat[0]?.n ?? 0}`);
  console.log(failures === 0 ? '\nDatabase check PASSED.' : `\nDatabase check FAILED (${failures} check(s)).`);
  return failures;
}

async function main() {
  if (databaseUrl) {
    const schema = (process.env.PG_SCHEMA || 'public').replace(/[^a-z0-9_]/g, '');
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const qualified = (name) => `"${schema}"."${name}"`;
      const run = async (sql) => (await client.query(sql)).rows;
      run.table = qualified;
      await inspect(run, `PostgreSQL schema "${schema}"`);
    } finally {
      await client.end();
    }
  } else {
    const dbPath = process.env.DB_PATH || './data/krikbuzz.db';
    if (!existsSync(dbPath)) {
      console.error(`SQLite file not found: ${dbPath}. Start the server once or set DB_PATH.`);
      process.exit(1);
    }
    const db = new DatabaseSync(dbPath);
    try {
      const run = (sql) => db.prepare(sql).all();
      run.table = (name) => `"${name}"`;
      await inspect(run, `SQLite ${dbPath}`);
    } finally {
      db.close();
    }
  }
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Database check error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
