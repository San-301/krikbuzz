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
import {
  Store,
  type CreateUserInput,
  type FinishedCycleRow,
  type InsertChatInput,
  type InsertPredictionInput,
  type InsertPushSubscriptionInput,
  type MatchRow,
  type NewBall,
  type PushSubscriptionRow,
  type UserRow,
} from './db';
import type { DemoMatchSeed } from './demo';
import type { AppConfig } from './env';

export type Awaitable<T> = T | Promise<T>;

/**
 * Storage contract shared by the zero-config SQLite store and the PostgreSQL store.
 * Every method may be synchronous (SQLite) or asynchronous (PostgreSQL), so callers always await.
 */
export interface DataStore {
  readonly kind: 'sqlite' | 'postgres';
  /** Runs fn inside one transaction. In PostgreSQL this uses a dedicated client and row locks. */
  transaction<T>(fn: (tx: DataStore) => Awaitable<T>): Promise<T>;
  close(): Awaitable<void>;

  createUser(input: CreateUserInput): Awaitable<UserRow>;
  getUserByEmail(email: string): Awaitable<UserRow | undefined>;
  getUserById(id: string): Awaitable<UserRow | undefined>;
  setUserRole(id: string, role: Role): Awaitable<void>;
  listUsers(): Awaitable<UserRow[]>;

  ensureMatch(seed: DemoMatchSeed): Awaitable<void>;
  getMatchRow(id: string): Awaitable<MatchRow | undefined>;
  listMatchRows(): Awaitable<MatchRow[]>;
  getMaxSeq(matchId: string): Awaitable<number>;
  getMaxCycle(matchId: string): Awaitable<number>;
  createCycle(matchId: string, cycle: number, startedAt: string): Awaitable<void>;
  finishCycle(matchId: string, cycle: number, result: MatchResult, endedAt: string): Awaitable<void>;
  listFinishedCycles(limit: number): Awaitable<FinishedCycleRow[]>;

  insertBall(ball: NewBall): Awaitable<BallEvent>;
  getBallsSince(matchId: string, since: number): Awaitable<BallEvent[]>;
  getCycleBalls(matchId: string, cycle: number): Awaitable<BallEvent[]>;
  getRecentBalls(matchId: string, cycle: number, limit: number): Awaitable<BallEvent[]>;
  updateBallCommentary(matchId: string, seq: number, commentary: string, source: 'instant' | 'llm'): Awaitable<void>;

  insertPrediction(input: InsertPredictionInput): Awaitable<PredictionRecord>;
  getPrediction(matchId: string, cycle: number, userId: string, innings: number, over: number): Awaitable<PredictionRecord | undefined>;
  scoreOverPredictions(matchId: string, cycle: number, innings: number, over: number, actualRuns: number, scoredAt: string): Awaitable<number>;
  getLeaderboard(matchId: string): Awaitable<LeaderboardEntry[]>;
  getMyPredictions(matchId: string, userId: string, cycle: number, limit?: number): Awaitable<PredictionRecord[]>;
  listPredictions(matchId: string): Awaitable<PredictionRecord[]>;
  getMyPicks(userId: string, limit?: number): Awaitable<MyPick[]>;
  listLeaderboardPicks(): Awaitable<LeaderboardPickRow[]>;

  insertChat(input: InsertChatInput): Awaitable<ChatMessage>;
  listChat(matchId: string, limit?: number): Awaitable<ChatMessage[]>;

  upsertSummary(record: SummaryRecord): Awaitable<SummaryRecord>;
  getLatestSummary(matchId: string): Awaitable<SummaryRecord | null>;

  upsertPushSubscription(input: InsertPushSubscriptionInput): Awaitable<void>;
  deletePushSubscription(endpoint: string, userId: string): Awaitable<void>;
  listPushSubscriptions(): Awaitable<PushSubscriptionRow[]>;

  saveSnapshot(snapshot: MatchSnapshot): Awaitable<void>;
  getSnapshot(matchId: string): Awaitable<MatchSnapshot | null>;
  /** Reads the snapshot while holding a row lock. PostgreSQL uses SELECT ... FOR UPDATE. */
  getSnapshotForUpdate(matchId: string): Awaitable<MatchSnapshot | null>;
}

export async function createStore(
  config: Pick<AppConfig, 'dbPath' | 'databaseUrl' | 'databaseSchema'>,
): Promise<DataStore> {
  if (config.databaseUrl) {
    // Loaded only when a database URL is configured, so SQLite-only setups never open a pg pool.
    const { PgStore } = await import('./pgDb');
    const store = new PgStore(config.databaseUrl, config.databaseSchema);
    await store.init();
    return store;
  }
  return new Store(config.dbPath);
}
