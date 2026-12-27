/**
 * One-command PostgreSQL setup for local development.
 * Reads the app user, password and database names from DATABASE_URL in .env.
 * Asks only for the PostgreSQL "postgres" superuser password, then:
 *   - creates or updates role krikbuzz so its password matches .env
 *   - creates krikbuzz and krikbuzz_test databases if missing
 *   - verifies the .env connection and the test database connection
 */
import 'dotenv/config';
import readline from 'node:readline';
import pg from 'pg';

function fail(message) {
  console.error('ERROR: ' + message);
  process.exit(1);
}

const rawUrl = (process.env.DATABASE_URL || '').trim();
if (!rawUrl) fail('DATABASE_URL is not set in .env.');
let url;
try {
  url = new URL(rawUrl);
} catch {
  fail('DATABASE_URL is not a valid URL.');
}
const appUser = decodeURIComponent(url.username);
const appPassword = decodeURIComponent(url.password);
const host = url.hostname || '127.0.0.1';
const port = Number(url.port || 5432);
const appDb = decodeURIComponent(url.pathname.replace(/^\//, ''));
if (!appUser || !appDb) fail('DATABASE_URL must include a user name and database name.');
const testDb = `${appDb}_test`;
const ident = (name) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) fail(`Unsupported name in DATABASE_URL: ${name}`);
  return `"${name}"`;
};
const literal = (value) => `'${String(value).replace(/'/g, "''")}'`;

function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      let data = '';
      process.stdout.write(question);
      stdin.setEncoding('utf8');
      stdin.on('data', (chunk) => {
        data += chunk;
        if (data.includes('\n')) resolve(data.split(/\r?\n/)[0]);
      });
      return;
    }
    process.stdout.write(question);
    readline.emitKeypressEvents(stdin);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    let value = '';
    const cleanup = () => {
      stdin.off('keypress', onKeypress);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };
    const onKeypress = (str, key) => {
      if (key && (key.name === 'return' || key.name === 'enter')) {
        cleanup();
        process.stdout.write('\n');
        resolve(value);
      } else if (key && key.name === 'backspace') {
        value = value.slice(0, -1);
      } else if (key && key.ctrl && key.name === 'c') {
        cleanup();
        process.stdout.write('\n');
        process.exit(130);
      } else if (str && !(key && (key.ctrl || key.meta))) {
        value += str;
      }
    };
    stdin.on('keypress', onKeypress);
  });
}

async function main() {
  const superPassword = await askHidden(`PostgreSQL superuser (postgres) password for ${host}:${port}: `);
  if (!superPassword) fail('No superuser password entered.');
  const admin = new pg.Client({ host, port, user: 'postgres', password: superPassword, database: 'postgres', connectionTimeoutMillis: 6000 });
  try {
    await admin.connect();
  } catch (err) {
    const code = err && err.code ? err.code : err.message;
    fail(`Could not connect as postgres (${code}). Check the superuser password and that PostgreSQL is running.`);
  }
  try {
    const role = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [appUser]);
    if (role.rowCount === 0) {
      await admin.query(`CREATE ROLE ${ident(appUser)} LOGIN PASSWORD ${literal(appPassword)}`);
      console.log(`Created role ${appUser}.`);
    } else {
      await admin.query(`ALTER ROLE ${ident(appUser)} WITH LOGIN PASSWORD ${literal(appPassword)}`);
      console.log(`Updated role ${appUser} password to match .env.`);
    }
    for (const db of [appDb, testDb]) {
      const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
      if (found.rowCount === 0) {
        await admin.query(`CREATE DATABASE ${ident(db)} OWNER ${ident(appUser)}`);
        console.log(`Created database ${db}.`);
      } else {
        await admin.query(`ALTER DATABASE ${ident(db)} OWNER TO ${ident(appUser)}`);
        console.log(`Database ${db} already exists.`);
      }
    }
  } finally {
    await admin.end();
  }

  for (const [label, database] of [['app', appDb], ['test', testDb]]) {
    const target = new URL(rawUrl);
    target.pathname = `/${encodeURIComponent(database)}`;
    const client = new pg.Client({ connectionString: target.toString(), connectionTimeoutMillis: 6000 });
    try {
      await client.connect();
      const info = await client.query('SELECT current_user AS user, current_database() AS db');
      console.log(`OK ${label} connection: ${info.rows[0].user}@${info.rows[0].db}`);
    } catch (err) {
      fail(`${label} connection with DATABASE_URL failed (${err.code || err.message}). Check the password encoding in DATABASE_URL.`);
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  console.log('PostgreSQL is ready. Run: npm run build && npm start');
}

main().catch((err) => fail(err.message));
