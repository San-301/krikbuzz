import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type {
  BallEvent,
  Bucket,
  ChatMessage,
  LeaderboardEntry,
  MatchResult,
  MatchSnapshot,
  PredictionRecord,
  Role,
  SummaryRecord,
  UserPublic,
} from '../shared/types';
import { predictionPoints } from '../shared/scoring';
import type { DemoMatchSeed } from './demo';
import type { Awaitable, DataStore } from './storage';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: Role;
  created_at: string;
}

export interface MatchRow {
  id: string;
  title: string;
  home_team: string;
  away_team: string;
  venue: string;
  format: string;
  max_overs: number;
  status: string;
  created_at: string;
}

export interface CreateUserInput {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: Role;
  createdAt: string;
}

export interface InsertPredictionInput {
  matchId: string;
  cycle: number;
  userId: string;
  innings: number;
  over: number;
  bucket: Bucket;
  createdAt: string;
}

export interface InsertChatInput {
  matchId: string;
  userId: string;
  text: string;
  createdAt: string;
}

export interface NewBall {
  matchId: string;
  cycle: number;
  seq: number;
  innings: number;
  over: number;
  ball: number;
  legal: boolean;
  runs: number;
  batRuns: number;
  extraRuns: number;
  extra: string | null;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  scoreRuns: number;
  scoreWickets: number;
  legalBalls: number;
  commentary: string;
  commentarySource: 'instant' | 'llm';
  createdAt: string;
}

export type BallRow = {
  id: number;
  match_id: string;
  cycle: number;
  seq: number;
  innings: number;
  over_no: number;
  ball: number;
  legal: number;
  runs: number;
  bat_runs: number;
  extra_runs: number;
  extra: string | null;
  is_wicket: number;
  wicket_type: string | null;
  dismissed_batter: string | null;
  batter: string;
  non_striker: string;
  bowler: string;
  score_runs: number;
  score_wickets: number;
  legal_balls: number;
  commentary: string;
  commentary_source: 'instant' | 'llm';
  created_at: string;
};

export type PredictionRow = {
  id: number;
  match_id: string;
  cycle: number;
  user_id: string;
  innings: number;
  over_no: number;
  bucket: Bucket;
  points: number;
  runs_scored: number | null;
  scored_at: string | null;
  created_at: string;
};

export type SummaryRow = {
  match_id: string;
  cycle: number;
  innings: number;
  batting_team: string;
  summary: string;
  highlights: string;
  source: 'instant' | 'llm';
  created_at: string;
};

export type ChatRow = {
  id: number;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  created_at: string;
};

export function ballFromRow(row: BallRow): BallEvent {
  const overs = `${Math.floor(row.legal_balls / 6)}.${row.legal_balls % 6}`;
  const rr = row.legal_balls > 0 ? Math.round(((row.score_runs * 6) / row.legal_balls) * 100) / 100 : 0;
  return {
    type: 'ball',
    id: row.id,
    matchId: row.match_id,
    cycle: row.cycle,
    seq: row.seq,
    innings: row.innings,
    over: row.over_no,
    ball: row.ball,
    legal: row.legal === 1,
    runs: row.runs,
    batRuns: row.bat_runs,
    extraRuns: row.extra_runs,
    extra: row.extra,
    isWicket: row.is_wicket === 1,
    wicketType: row.wicket_type,
    dismissedBatter: row.dismissed_batter,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    scoreAfter: {
      runs: row.score_runs,
      wickets: row.score_wickets,
      overs,
      legalBalls: row.legal_balls,
      runRate: rr,
    },
    commentary: row.commentary,
    commentarySource: row.commentary_source,
    createdAt: row.created_at,
  };
}

export function predictionFromRow(row: PredictionRow): PredictionRecord {
  return {
    id: row.id,
    matchId: row.match_id,
    cycle: row.cycle,
    userId: row.user_id,
    innings: row.innings,
    over: row.over_no,
    bucket: row.bucket,
    runsScored: row.runs_scored,
    points: row.points,
    scoredAt: row.scored_at,
    createdAt: row.created_at,
  };
}

export function summaryFromRow(row: SummaryRow): SummaryRecord {
  let highlights: string[] = [];
  try {
    const parsed = JSON.parse(row.highlights);
    if (Array.isArray(parsed)) highlights = parsed.filter((h): h is string => typeof h === 'string');
  } catch {
    highlights = [];
  }
  return {
    matchId: row.match_id,
    cycle: row.cycle,
    innings: row.innings,
    battingTeam: row.batting_team,
    summary: row.summary,
    highlights,
    source: row.source,
    createdAt: row.created_at,
  };
}

// Loaded at runtime so test runners and bundlers do not need to resolve the built-in module.
const nodeRequire = createRequire(import.meta.url);
const { DatabaseSync } = nodeRequire('node:sqlite') as {
  DatabaseSync: new (path: string) => DatabaseSyncType;
};

export function userPublic(row: UserRow): UserPublic {
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export function chatFromRow(row: ChatRow): ChatMessage {
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    createdAt: row.created_at,
  };
}

export class Store implements DataStore {
  readonly kind = 'sqlite' as const;
  readonly db: DatabaseSyncType;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  /** Serializes a unit of work. SQLite takes the write lock up front. */
  async transaction<T>(fn: (tx: DataStore) => Awaitable<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw err;
    }
  }

  private migrate(): void {
    this.db.exec(`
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
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        result TEXT,
        UNIQUE (match_id, cycle)
      );

      CREATE TABLE IF NOT EXISTS balls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_no INTEGER NOT NULL,
        ball INTEGER NOT NULL,
        legal INTEGER NOT NULL,
        runs INTEGER NOT NULL,
        bat_runs INTEGER NOT NULL,
        extra_runs INTEGER NOT NULL,
        extra TEXT,
        is_wicket INTEGER NOT NULL,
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
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        user_id TEXT NOT NULL,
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
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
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
    `);
  }

  close(): void {
    this.db.close();
  }

  // ---------- Users ----------

  createUser(input: CreateUserInput): UserRow {
    this.db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(input.id, input.email, input.passwordHash, input.name, input.role, input.createdAt);
    return this.getUserById(input.id)!;
  }

  getUserByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as UserRow | undefined;
  }

  getUserById(id: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  setUserRole(id: string, role: Role): void {
    this.db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  }

  // ---------- Matches and cycles ----------

  ensureMatch(seed: DemoMatchSeed): void {
    this.db.prepare(
      `INSERT OR IGNORE INTO matches (id, title, home_team, away_team, venue, format, max_overs, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'live', ?)`,
    ).run(seed.id, seed.title, seed.homeTeam, seed.awayTeam, seed.venue, seed.format, seed.maxOvers, new Date().toISOString());
  }

  getMatchRow(id: string): MatchRow | undefined {
    return this.db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as MatchRow | undefined;
  }

  listMatchRows(): MatchRow[] {
    return this.db.prepare('SELECT * FROM matches ORDER BY created_at ASC').all() as unknown as MatchRow[];
  }

  getMaxSeq(matchId: string): number {
    const row = this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?').get(matchId) as { max_seq: number };
    return Number(row.max_seq);
  }

  getMaxCycle(matchId: string): number {
    const row = this.db.prepare('SELECT COALESCE(MAX(cycle), 0) AS max_cycle FROM match_cycles WHERE match_id = ?').get(matchId) as { max_cycle: number };
    return Number(row.max_cycle);
  }

  createCycle(matchId: string, cycle: number, startedAt: string): void {
    this.db.prepare('INSERT OR IGNORE INTO match_cycles (match_id, cycle, started_at) VALUES (?, ?, ?)').run(matchId, cycle, startedAt);
  }

  finishCycle(matchId: string, cycle: number, result: MatchResult, endedAt: string): void {
    this.db.prepare('UPDATE match_cycles SET ended_at = ?, result = ? WHERE match_id = ? AND cycle = ?').run(
      endedAt,
      JSON.stringify(result),
      matchId,
      cycle,
    );
  }

  // ---------- Balls ----------

  insertBall(ball: NewBall): BallEvent {
    const result = this.db.prepare(
      `INSERT INTO balls (
        match_id, cycle, seq, innings, over_no, ball, legal, runs, bat_runs, extra_runs, extra,
        is_wicket, wicket_type, dismissed_batter, batter, non_striker, bowler,
        score_runs, score_wickets, legal_balls, commentary, commentary_source, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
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
    );
    const row = this.db.prepare('SELECT * FROM balls WHERE id = ?').get(Number(result.lastInsertRowid)) as BallRow;
    return ballFromRow(row);
  }

  getBallBySeq(matchId: string, seq: number): BallEvent | undefined {
    const row = this.db.prepare('SELECT * FROM balls WHERE match_id = ? AND seq = ?').get(matchId, seq) as BallRow | undefined;
    return row ? ballFromRow(row) : undefined;
  }

  getBallsSince(matchId: string, since: number): BallEvent[] {
    const rows = this.db.prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC').all(matchId, since) as unknown as BallRow[];
    return rows.map(ballFromRow);
  }

  getCycleBalls(matchId: string, cycle: number): BallEvent[] {
    const rows = this.db.prepare('SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC').all(matchId, cycle) as unknown as BallRow[];
    return rows.map(ballFromRow);
  }

  getRecentBalls(matchId: string, cycle: number, limit: number): BallEvent[] {
    const rows = this.db.prepare(
      'SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq DESC LIMIT ?',
    ).all(matchId, cycle, limit) as unknown as BallRow[];
    return rows.reverse().map(ballFromRow);
  }

  updateBallCommentary(matchId: string, seq: number, commentary: string, source: 'instant' | 'llm'): void {
    this.db.prepare('UPDATE balls SET commentary = ?, commentary_source = ? WHERE match_id = ? AND seq = ?').run(
      commentary,
      source,
      matchId,
      seq,
    );
  }

  // ---------- Predictions ----------

  insertPrediction(input: InsertPredictionInput): PredictionRecord {
    const result = this.db.prepare(
      `INSERT INTO predictions (match_id, cycle, user_id, innings, over_no, bucket, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(input.matchId, input.cycle, input.userId, input.innings, input.over, input.bucket, input.createdAt);
    const row = this.db.prepare('SELECT * FROM predictions WHERE id = ?').get(Number(result.lastInsertRowid)) as PredictionRow;
    return predictionFromRow(row);
  }

  getPrediction(matchId: string, cycle: number, userId: string, innings: number, over: number): PredictionRecord | undefined {
    const row = this.db.prepare(
      'SELECT * FROM predictions WHERE match_id = ? AND cycle = ? AND user_id = ? AND innings = ? AND over_no = ?',
    ).get(matchId, cycle, userId, innings, over) as PredictionRow | undefined;
    return row ? predictionFromRow(row) : undefined;
  }

  getPredictionsForOver(matchId: string, cycle: number, innings: number, over: number): PredictionRecord[] {
    const rows = this.db.prepare(
      'SELECT * FROM predictions WHERE match_id = ? AND cycle = ? AND innings = ? AND over_no = ? ORDER BY id ASC',
    ).all(matchId, cycle, innings, over) as unknown as PredictionRow[];
    return rows.map(predictionFromRow);
  }

  scoreOverPredictions(matchId: string, cycle: number, innings: number, over: number, actualRuns: number, scoredAt: string): number {
    const pending = this.getPredictionsForOver(matchId, cycle, innings, over).filter((p) => p.scoredAt === null);
    if (pending.length === 0) return 0;
    const update = this.db.prepare(
      'UPDATE predictions SET points = ?, runs_scored = ?, scored_at = ? WHERE id = ? AND scored_at IS NULL',
    );
    let scored = 0;
    for (const prediction of pending) {
      const points = predictionPoints(prediction.bucket, actualRuns);
      const result = update.run(points, actualRuns, scoredAt, prediction.id);
      scored += Number(result.changes);
    }
    return scored;
  }

  getLeaderboard(matchId: string): LeaderboardEntry[] {
    const rows = this.db.prepare(
      `SELECT
         u.id AS user_id,
         u.name AS name,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL THEN p.points ELSE 0 END), 0) AS score,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL AND p.points = 10 THEN 1 ELSE 0 END), 0) AS correct,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL AND p.points = 3 THEN 1 ELSE 0 END), 0) AS adjacent,
         COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS scored,
         COALESCE(SUM(CASE WHEN p.scored_at IS NULL THEN 1 ELSE 0 END), 0) AS pending
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = ?
       GROUP BY u.id, u.name
       ORDER BY score DESC, correct DESC, scored DESC, u.name COLLATE NOCASE ASC`,
    ).all(matchId) as unknown as Array<{
      user_id: string;
      name: string;
      score: number;
      correct: number;
      adjacent: number;
      scored: number;
      pending: number;
    }>;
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

  getMyPredictions(matchId: string, userId: string, cycle: number, limit = 12): PredictionRecord[] {
    const rows = this.db.prepare(
      'SELECT * FROM predictions WHERE match_id = ? AND user_id = ? AND cycle = ? ORDER BY id DESC LIMIT ?',
    ).all(matchId, userId, cycle, limit) as unknown as PredictionRow[];
    return rows.map(predictionFromRow);
  }

  // ---------- Chat ----------

  insertChat(input: InsertChatInput): ChatMessage {
    const result = this.db.prepare(
      'INSERT INTO chat_messages (match_id, user_id, text, created_at) VALUES (?, ?, ?, ?)',
    ).run(input.matchId, input.userId, input.text, input.createdAt);
    const row = this.db.prepare(
      `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, c.text, c.created_at
       FROM chat_messages c JOIN users u ON u.id = c.user_id WHERE c.id = ?`,
    ).get(Number(result.lastInsertRowid)) as ChatRow;
    return chatFromRow(row);
  }

  listChat(matchId: string, limit = 60): ChatMessage[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db.prepare(
      `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, c.text, c.created_at
       FROM chat_messages c JOIN users u ON u.id = c.user_id
       WHERE c.match_id = ? ORDER BY c.id DESC LIMIT ?`,
    ).all(matchId, safeLimit) as unknown as ChatRow[];
    return rows.reverse().map((row) => chatFromRow(row));
  }

  // ---------- Summaries ----------

  upsertSummary(record: SummaryRecord): SummaryRecord {
    this.db.prepare(
      `INSERT INTO summaries (match_id, cycle, innings, batting_team, summary, highlights, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (match_id, cycle, innings) DO UPDATE SET
         batting_team = excluded.batting_team,
         summary = excluded.summary,
         highlights = excluded.highlights,
         source = excluded.source,
         created_at = excluded.created_at`,
    ).run(
      record.matchId,
      record.cycle,
      record.innings,
      record.battingTeam,
      record.summary,
      JSON.stringify(record.highlights),
      record.source,
      record.createdAt,
    );
    return record;
  }

  getSummary(matchId: string, cycle: number, innings: number): SummaryRecord | null {
    const row = this.db.prepare('SELECT * FROM summaries WHERE match_id = ? AND cycle = ? AND innings = ?').get(matchId, cycle, innings) as SummaryRow | undefined;
    return row ? summaryFromRow(row) : null;
  }

  getLatestSummary(matchId: string): SummaryRecord | null {
    const row = this.db.prepare(
      'SELECT * FROM summaries WHERE match_id = ? ORDER BY created_at DESC, cycle DESC, innings DESC LIMIT 1',
    ).get(matchId) as SummaryRow | undefined;
    return row ? summaryFromRow(row) : null;
  }

  // ---------- Cached snapshot ----------

  saveSnapshot(snapshot: MatchSnapshot): void {
    this.db.prepare(
      `INSERT INTO match_state (match_id, cycle, snapshot, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (match_id) DO UPDATE SET cycle = excluded.cycle, snapshot = excluded.snapshot, updated_at = excluded.updated_at`,
    ).run(snapshot.id, snapshot.cycle, JSON.stringify(snapshot), snapshot.updatedAt);
  }

  getSnapshot(matchId: string): MatchSnapshot | null {
    const row = this.db.prepare('SELECT snapshot FROM match_state WHERE match_id = ?').get(matchId) as { snapshot: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.snapshot) as MatchSnapshot;
    } catch {
      return null;
    }
  }

  /** SQLite's BEGIN IMMEDIATE already locks writers, so this is the same read. */
  getSnapshotForUpdate(matchId: string): MatchSnapshot | null {
    return this.getSnapshot(matchId);
  }
}
