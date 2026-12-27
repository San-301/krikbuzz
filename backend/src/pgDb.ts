import { Client, Pool, type PoolClient, type QueryResultRow } from 'pg';
import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  LeaderboardPickRow,
  MatchResult,
  MatchSnapshot,
  MyPick,
  PredictionRecord,
  Role,
  SummaryRecord,
} from '../../shared/types';
import { predictionPoints } from '../../shared/scoring';
import {
  ballFromRow,
  chatFromRow,
  predictionFromRow,
  summaryFromRow,
  type BallRow,
  type ChatRow,
  type CreateUserInput,
  type FinishedCycleRow,
  type InsertChatInput,
  type InsertPredictionInput,
  type MatchRow,
  type NewBall,
  type PredictionRow,
  type PushSubscriptionRow,
  type InsertPushSubscriptionInput,
  type SummaryRow,
  type UserRow,
} from './db';
import type { DemoMatchSeed } from './demo';
import type { DataStore } from './storage';

type Executor = Pool | PoolClient;

const SCHEMA_NAME = /^[a-z_][a-z0-9_]*$/;

function parseSnapshot(raw: unknown): MatchSnapshot | null {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as MatchSnapshot;
  } catch {
    return null;
  }
}

/**
 * PostgreSQL storage. Same tables and constraints as SQLite, but writes use real row locks:
 * a ball transaction and a prediction transaction both lock the match_state row, so a fan can
 * never slip a prediction into an over that has already started or ended.
 */
export class PgStore implements DataStore {
  readonly kind = 'postgres' as const;
  private readonly url: string;
  private readonly schema: string;
  private readonly executor: Executor;
  /** Root store owns the pool. Transaction stores hold one checked-out client. */
  private readonly pool: Pool | null;
  private readonly client: PoolClient | null;

  constructor(databaseUrl: string, schema = 'public', pool: Pool | null = null, client: PoolClient | null = null) {
    if (!SCHEMA_NAME.test(schema)) {
      throw new Error('PG_SCHEMA must contain only lowercase letters, numbers and underscores.');
    }
    this.url = databaseUrl;
    this.schema = schema;
    this.client = client;
    if (pool) {
      this.pool = pool;
    } else if (client) {
      this.pool = null;
    } else {
      const created = new Pool({
        connectionString: databaseUrl,
        max: 10,
        connectionTimeoutMillis: 5000,
        options: `-c search_path=${schema}`,
      });
      created.on('error', (err) => console.error('[postgres] idle client error:', err.message));
      this.pool = created;
    }
    this.executor = client ?? this.pool!;
  }

  async init(): Promise<void> {
    try {
      if (this.schema !== 'public') {
        const admin = new Client({ connectionString: this.url, connectionTimeoutMillis: 5000 });
        await admin.connect();
        try {
          await admin.query(`CREATE SCHEMA IF NOT EXISTS "${this.schema}"`);
        } finally {
          await admin.end();
        }
      }
      await this.executor.query('SELECT 1');
      await this.migrate();
    } catch (err) {
      const code = (err as { code?: string }).code;
      const hint = code === '3D000'
        ? 'The database does not exist. Create it first (for example: CREATE DATABASE krikbuzz;).'
        : code === '28P01' || code === '28000'
          ? 'The password in DATABASE_URL does not match the role. Run node scripts/setup-postgres.mjs to sync it.'
          : code === '42501'
            ? 'The role needs permission to create tables in this database. Make it the database owner.'
            : code === 'ECONNREFUSED'
              ? 'Check that the PostgreSQL service is running and the host/port are correct.'
              : 'Check DATABASE_URL and that the schema can be created.';
      throw new Error(`PostgreSQL connection failed (${code || 'no code'}). ${hint}`);
    }
  }

  private async migrate(): Promise<void> {
    await this.executor.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        home_team TEXT NOT NULL,
        away_team TEXT NOT NULL,
        venue TEXT NOT NULL,
        format TEXT NOT NULL,
        max_overs INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'live',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS match_cycles (
        id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        result TEXT,
        UNIQUE (match_id, cycle)
      );

      CREATE TABLE IF NOT EXISTS balls (
        id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_no INTEGER NOT NULL,
        ball INTEGER NOT NULL,
        legal INTEGER NOT NULL CHECK (legal IN (0, 1)),
        runs INTEGER NOT NULL,
        bat_runs INTEGER NOT NULL,
        extra_runs INTEGER NOT NULL,
        extra TEXT,
        is_wicket INTEGER NOT NULL CHECK (is_wicket IN (0, 1)),
        wicket_type TEXT,
        dismissed_batter TEXT,
        batter TEXT NOT NULL,
        non_striker TEXT NOT NULL,
        bowler TEXT NOT NULL,
        score_runs INTEGER NOT NULL,
        score_wickets INTEGER NOT NULL,
        legal_balls INTEGER NOT NULL,
        commentary TEXT NOT NULL DEFAULT '',
        commentary_source TEXT NOT NULL DEFAULT 'instant',
        created_at TEXT NOT NULL,
        UNIQUE (match_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq);
      CREATE INDEX IF NOT EXISTS idx_balls_cycle_innings ON balls (match_id, cycle, innings, over_no);

      CREATE TABLE IF NOT EXISTS predictions (
        id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        innings INTEGER NOT NULL,
        over_no INTEGER NOT NULL,
        bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
        points INTEGER NOT NULL DEFAULT 0,
        runs_scored INTEGER,
        scored_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (match_id, cycle, user_id, innings, over_no)
      );
      CREATE INDEX IF NOT EXISTS idx_predictions_over ON predictions (match_id, cycle, innings, over_no);
      CREATE INDEX IF NOT EXISTS idx_predictions_user ON predictions (match_id, user_id);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        match_id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_chat_match_id ON chat_messages (match_id, id);

      CREATE TABLE IF NOT EXISTS summaries (
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        batting_team TEXT NOT NULL,
        summary TEXT NOT NULL,
        highlights TEXT NOT NULL,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (match_id, cycle, innings)
      );

      CREATE TABLE IF NOT EXISTS match_state (
        match_id TEXT PRIMARY KEY,
        cycle INTEGER NOT NULL,
        snapshot TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        match_ids TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions (user_id);
      ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS match_ids TEXT NOT NULL DEFAULT '[]';
    `);
  }

  async close(): Promise<void> {
    // A transaction wrapper does not own the pool and must not close it.
    if (!this.client && this.pool) await this.pool.end();
  }

  private async query<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.executor.query<T>(sql, params);
    return result.rows;
  }

  async transaction<T>(fn: (tx: DataStore) => T | Promise<T>): Promise<T> {
    // A nested transaction joins the current transaction on the same client.
    if (this.client) return fn(this);
    const client = await this.pool!.connect();
    try {
      await client.query('BEGIN');
      const tx = new PgStore(this.url, this.schema, this.pool, client);
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }

  // ---------- Users ----------

  async createUser(input: CreateUserInput): Promise<UserRow> {
    const rows = await this.query<UserRow>(
      `INSERT INTO users (id, email, password_hash, name, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [input.id, input.email, input.passwordHash, input.name, input.role, input.createdAt],
    );
    return rows[0];
  }

  async getUserByEmail(email: string): Promise<UserRow | undefined> {
    const rows = await this.query<UserRow>('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
    return rows[0];
  }

  async getUserById(id: string): Promise<UserRow | undefined> {
    const rows = await this.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0];
  }

  async setUserRole(id: string, role: Role): Promise<void> {
    await this.executor.query('UPDATE users SET role = $1 WHERE id = $2', [role, id]);
  }

  async listUsers(): Promise<UserRow[]> {
    return this.query<UserRow>('SELECT * FROM users ORDER BY created_at ASC');
  }

  // ---------- Matches and cycles ----------

  async ensureMatch(seed: DemoMatchSeed): Promise<void> {
    await this.executor.query(
      `INSERT INTO matches (id, title, home_team, away_team, venue, format, max_overs, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'live', $8)
       ON CONFLICT (id) DO NOTHING`,
      [seed.id, seed.title, seed.homeTeam, seed.awayTeam, seed.venue, seed.format, seed.maxOvers, new Date().toISOString()],
    );
  }

  async getMatchRow(id: string): Promise<MatchRow | undefined> {
    const rows = await this.query<MatchRow>('SELECT * FROM matches WHERE id = $1', [id]);
    return rows[0];
  }

  async listMatchRows(): Promise<MatchRow[]> {
    return this.query<MatchRow>('SELECT * FROM matches ORDER BY created_at ASC, id ASC');
  }

  async getMaxSeq(matchId: string): Promise<number> {
    const rows = await this.query<{ max_seq: number }>(
      'SELECT COALESCE(MAX(seq), 0)::int AS max_seq FROM balls WHERE match_id = $1',
      [matchId],
    );
    return Number(rows[0]?.max_seq || 0);
  }

  async getMaxCycle(matchId: string): Promise<number> {
    const rows = await this.query<{ max_cycle: number }>(
      'SELECT COALESCE(MAX(cycle), 0)::int AS max_cycle FROM match_cycles WHERE match_id = $1',
      [matchId],
    );
    return Number(rows[0]?.max_cycle || 0);
  }

  async createCycle(matchId: string, cycle: number, startedAt: string): Promise<void> {
    await this.executor.query(
      `INSERT INTO match_cycles (match_id, cycle, started_at) VALUES ($1, $2, $3)
       ON CONFLICT (match_id, cycle) DO NOTHING`,
      [matchId, cycle, startedAt],
    );
  }

  async finishCycle(matchId: string, cycle: number, result: MatchResult, endedAt: string): Promise<void> {
    await this.executor.query(
      'UPDATE match_cycles SET ended_at = $1, result = $2 WHERE match_id = $3 AND cycle = $4',
      [endedAt, JSON.stringify(result), matchId, cycle],
    );
  }

  async listFinishedCycles(limit: number): Promise<FinishedCycleRow[]> {
    return this.query<FinishedCycleRow>(
      `SELECT match_id, cycle, result, ended_at FROM match_cycles
       WHERE ended_at IS NOT NULL AND result IS NOT NULL
       ORDER BY ended_at DESC, id DESC LIMIT $1`,
      [limit],
    );
  }

  // ---------- Balls ----------

  async insertBall(ball: NewBall): Promise<BallEvent> {
    const rows = await this.query<BallRow>(
      `INSERT INTO balls (
        match_id, cycle, seq, innings, over_no, ball, legal, runs, bat_runs, extra_runs, extra,
        is_wicket, wicket_type, dismissed_batter, batter, non_striker, bowler,
        score_runs, score_wickets, legal_balls, commentary, commentary_source, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)
      ON CONFLICT (match_id, seq) DO NOTHING
      RETURNING *`,
      [
        ball.matchId,
        ball.cycle,
        ball.seq,
        ball.innings,
        ball.over,
        ball.ball,
        ball.legal ? 1 : 0,
        ball.runs,
        ball.batRuns,
        ball.extraRuns,
        ball.extra,
        ball.isWicket ? 1 : 0,
        ball.wicketType,
        ball.dismissedBatter,
        ball.batter,
        ball.nonStriker,
        ball.bowler,
        ball.scoreRuns,
        ball.scoreWickets,
        ball.legalBalls,
        ball.commentary,
        ball.commentarySource,
        ball.createdAt,
      ],
    );
    if (rows.length > 0) return ballFromRow(rows[0]);
    // Conflict on (match_id, seq): return the ball already stored for that sequence.
    const existing = await this.query<BallRow>(
      'SELECT * FROM balls WHERE match_id = $1 AND seq = $2',
      [ball.matchId, ball.seq],
    );
    return ballFromRow(existing[0]);
  }

  async getBallsSince(matchId: string, since: number): Promise<BallEvent[]> {
    const rows = await this.query<BallRow>(
      'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC',
      [matchId, since],
    );
    return rows.map(ballFromRow);
  }

  async getCycleBalls(matchId: string, cycle: number): Promise<BallEvent[]> {
    const rows = await this.query<BallRow>(
      'SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC',
      [matchId, cycle],
    );
    return rows.map(ballFromRow);
  }

  async getRecentBalls(matchId: string, cycle: number, limit: number): Promise<BallEvent[]> {
    const rows = await this.query<BallRow>(
      `SELECT * FROM (
         SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq DESC LIMIT $3
       ) recent ORDER BY seq ASC`,
      [matchId, cycle, limit],
    );
    return rows.map(ballFromRow);
  }

  async updateBallCommentary(matchId: string, seq: number, commentary: string, source: 'instant' | 'llm'): Promise<void> {
    await this.executor.query(
      'UPDATE balls SET commentary = $1, commentary_source = $2 WHERE match_id = $3 AND seq = $4',
      [commentary, source, matchId, seq],
    );
  }

  // ---------- Predictions ----------

  async insertPrediction(input: InsertPredictionInput): Promise<PredictionRecord> {
    const rows = await this.query<PredictionRow>(
      `INSERT INTO predictions (match_id, cycle, user_id, innings, over_no, bucket, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [input.matchId, input.cycle, input.userId, input.innings, input.over, input.bucket, input.createdAt],
    );
    return predictionFromRow(rows[0]);
  }

  async getPrediction(matchId: string, cycle: number, userId: string, innings: number, over: number): Promise<PredictionRecord | undefined> {
    const rows = await this.query<PredictionRow>(
      `SELECT * FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND user_id = $3 AND innings = $4 AND over_no = $5`,
      [matchId, cycle, userId, innings, over],
    );
    return rows[0] ? predictionFromRow(rows[0]) : undefined;
  }

  async scoreOverPredictions(
    matchId: string,
    cycle: number,
    innings: number,
    over: number,
    actualRuns: number,
    scoredAt: string,
  ): Promise<number> {
    const pending = await this.query<PredictionRow>(
      `SELECT * FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_no = $4 AND scored_at IS NULL
       ORDER BY id ASC FOR UPDATE`,
      [matchId, cycle, innings, over],
    );
    let scored = 0;
    for (const row of pending) {
      const points = predictionPoints(row.bucket, actualRuns);
      const result = await this.executor.query(
        'UPDATE predictions SET points = $1, runs_scored = $2, scored_at = $3 WHERE id = $4 AND scored_at IS NULL',
        [points, actualRuns, scoredAt, row.id],
      );
      scored += result.rowCount || 0;
    }
    return scored;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await this.query<{
      user_id: string;
      name: string;
      score: number;
      correct: number;
      adjacent: number;
      scored: number;
      pending: number;
    }>(
      `SELECT
         u.id AS user_id,
         u.name AS name,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL THEN p.points ELSE 0 END), 0)::int AS score,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL AND p.points = 10 THEN 1 ELSE 0 END), 0)::int AS correct,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL AND p.points = 3 THEN 1 ELSE 0 END), 0)::int AS adjacent,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL THEN 1 ELSE 0 END), 0)::int AS scored,
         COALESCE(SUM(CASE WHEN p.scored_at IS NULL THEN 1 ELSE 0 END), 0)::int AS pending
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY u.id, u.name
       ORDER BY score DESC, correct DESC, scored DESC, LOWER(u.name) ASC`,
      [matchId],
    );
    return rows.map((row, index) => ({
      rank: index + 1,
      userId: row.user_id,
      name: row.name,
      score: Number(row.score),
      correct: Number(row.correct),
      adjacent: Number(row.adjacent),
      scored: Number(row.scored),
      pending: Number(row.pending),
    }));
  }

  async listPredictions(matchId: string): Promise<PredictionRecord[]> {
    const rows = await this.query<PredictionRow>(
      'SELECT * FROM predictions WHERE match_id = $1 ORDER BY id DESC',
      [matchId],
    );
    return rows.map(predictionFromRow);
  }

  async getMyPredictions(matchId: string, userId: string, cycle: number, limit = 12): Promise<PredictionRecord[]> {
    const rows = await this.query<PredictionRow>(
      `SELECT * FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND cycle = $3 ORDER BY id DESC LIMIT $4`,
      [matchId, userId, cycle, limit],
    );
    return rows.map(predictionFromRow);
  }

  async getMyPicks(userId: string, limit = 50): Promise<MyPick[]> {
    const rows = await this.query<PredictionRow & { title: string; home_team: string; away_team: string }>(
      `SELECT p.*, m.title, m.home_team, m.away_team
       FROM predictions p JOIN matches m ON m.id = p.match_id
       WHERE p.user_id = $1 ORDER BY p.created_at DESC, p.id DESC LIMIT $2`,
      [userId, limit],
    );
    return rows.map((row) => ({
      ...predictionFromRow(row),
      title: row.title,
      homeTeam: row.home_team,
      awayTeam: row.away_team,
    }));
  }

  async listLeaderboardPicks(): Promise<LeaderboardPickRow[]> {
    const rows = await this.query<LeaderboardPickRow>(
      `SELECT p.user_id, u.name, p.match_id, p.points, p.scored_at, p.id
       FROM predictions p JOIN users u ON u.id = p.user_id
       ORDER BY p.user_id ASC, p.scored_at ASC, p.id ASC`,
    );
    return rows.map((row) => ({ ...row, points: Number(row.points), id: Number(row.id) }));
  }

  // ---------- Chat ----------

  async insertChat(input: InsertChatInput): Promise<ChatMessage> {
    const rows = await this.query<ChatRow>(
      `WITH inserted AS (
         INSERT INTO chat_messages (match_id, user_id, text, created_at)
         VALUES ($1, $2, $3, $4) RETURNING *
       )
       SELECT i.id, i.match_id, i.user_id, u.name AS user_name, i.text, i.created_at
       FROM inserted i JOIN users u ON u.id = i.user_id`,
      [input.matchId, input.userId, input.text, input.createdAt],
    );
    return chatFromRow(rows[0]);
  }

  async listChat(matchId: string, limit = 60): Promise<ChatMessage[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = await this.query<ChatRow>(
      `SELECT * FROM (
         SELECT c.id, c.match_id, c.user_id, u.name AS user_name, c.text, c.created_at
         FROM chat_messages c JOIN users u ON u.id = c.user_id
         WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT $2
       ) recent ORDER BY id ASC`,
      [matchId, safeLimit],
    );
    return rows.map(chatFromRow);
  }

  // ---------- Summaries ----------

  async upsertSummary(record: SummaryRecord): Promise<SummaryRecord> {
    await this.executor.query(
      `INSERT INTO summaries (match_id, cycle, innings, batting_team, summary, highlights, source, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (match_id, cycle, innings) DO UPDATE SET
         batting_team = EXCLUDED.batting_team,
         summary = EXCLUDED.summary,
         highlights = EXCLUDED.highlights,
         source = EXCLUDED.source,
         created_at = EXCLUDED.created_at`,
      [
        record.matchId,
        record.cycle,
        record.innings,
        record.battingTeam,
        record.summary,
        JSON.stringify(record.highlights),
        record.source,
        record.createdAt,
      ],
    );
    return record;
  }

  async getLatestSummary(matchId: string): Promise<SummaryRecord | null> {
    const rows = await this.query<SummaryRow>(
      'SELECT * FROM summaries WHERE match_id = $1 ORDER BY created_at DESC, cycle DESC, innings DESC LIMIT 1',
      [matchId],
    );
    return rows[0] ? summaryFromRow(rows[0]) : null;
  }

  // ---------- Push subscriptions ----------

  async upsertPushSubscription(input: InsertPushSubscriptionInput): Promise<void> {
    await this.executor.query(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, match_ids, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
         match_ids = EXCLUDED.match_ids, created_at = EXCLUDED.created_at`,
      [input.endpoint, input.userId, input.p256dh, input.auth, JSON.stringify(input.matchIds), input.createdAt],
    );
  }

  async deletePushSubscription(endpoint: string, userId: string): Promise<void> {
    await this.executor.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint, userId]);
  }

  async listPushSubscriptions(): Promise<PushSubscriptionRow[]> {
    return this.query<PushSubscriptionRow>('SELECT * FROM push_subscriptions ORDER BY created_at ASC');
  }

  // ---------- Cached snapshot ----------

  async saveSnapshot(snapshot: MatchSnapshot): Promise<void> {
    await this.executor.query(
      `INSERT INTO match_state (match_id, cycle, snapshot, updated_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (match_id) DO UPDATE SET
         cycle = EXCLUDED.cycle, snapshot = EXCLUDED.snapshot, updated_at = EXCLUDED.updated_at`,
      [snapshot.id, snapshot.cycle, JSON.stringify(snapshot), snapshot.updatedAt],
    );
  }

  async getSnapshot(matchId: string): Promise<MatchSnapshot | null> {
    const rows = await this.query<{ snapshot: string }>(
      'SELECT snapshot FROM match_state WHERE match_id = $1',
      [matchId],
    );
    return parseSnapshot(rows[0]?.snapshot);
  }

  async getSnapshotForUpdate(matchId: string): Promise<MatchSnapshot | null> {
    const rows = await this.query<{ snapshot: string }>(
      'SELECT snapshot FROM match_state WHERE match_id = $1 FOR UPDATE',
      [matchId],
    );
    return parseSnapshot(rows[0]?.snapshot);
  }
}

/** Test helper: remove an isolated schema created for a test run. */
export async function dropPgSchema(databaseUrl: string, schema: string): Promise<void> {
  if (!SCHEMA_NAME.test(schema) || schema === 'public') return;
  const admin = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  try {
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  } finally {
    await admin.end();
  }
}
