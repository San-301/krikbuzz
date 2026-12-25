export type Role = 'fan' | 'admin';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AuthResponse {
  token: string;
  user: UserPublic;
}

export interface ScoreAfter {
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
}

export interface BallEvent {
  type: 'ball';
  id?: number;
  matchId: string;
  cycle: number;
  seq: number;
  innings: number;
  over: number;
  /** Delivery number in the over (1-based). For a wide, the legal count does not advance. */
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
  scoreAfter: ScoreAfter;
  commentary: string;
  commentarySource: 'instant' | 'llm';
  createdAt: string;
}

export interface BatterScore {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  onStrike: boolean;
}

export interface BowlerScore {
  name: string;
  overs: string;
  balls: number;
  runs: number;
  wickets: number;
  economy: number;
}

export interface ThisOverBall {
  seq: number;
  label: string;
  runs: number;
  isWicket: boolean;
  extra: string | null;
}

export interface ScoreState {
  runs: number;
  wickets: number;
  /** Overs as a cricket string, e.g. "4.2" means 4 overs and 2 legal balls. */
  overs: string;
  legalBalls: number;
  runRate: number;
  target?: number;
  runsNeeded?: number;
  ballsRemaining?: number;
  requiredRunRate?: number;
  equation?: string;
}

export interface PredictionTarget {
  /** 1 or 2 */
  innings: number;
  /** 0-based over index. Display label is over + 1. */
  over: number;
  label: string;
}

export interface MatchResult {
  text: string;
  winnerTeam: string | null;
  margin: string;
}

export interface MatchSnapshot {
  id: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  format: string;
  maxOvers: number;
  status: 'live';
  phase: 'live' | 'finished';
  cycle: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  score: ScoreState;
  // Convenience aliases for clients and contract tests.
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  currentOver: number;
  ballsInOver: number;
  predictionTarget: PredictionTarget | null;
  batters: BatterScore[];
  bowler: BowlerScore | null;
  thisOver: ThisOverBall[];
  recentBalls: BallEvent[];
  result: MatchResult | null;
  lastSeq: number;
  updatedAt: string;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface SummaryRecord {
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  summary: string;
  highlights: string[];
  source: 'instant' | 'llm';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  score: number;
  correct: number;
  adjacent: number;
  scored: number;
  pending: number;
}

export interface LeaderboardResponse {
  leaderboard: LeaderboardEntry[];
  cycle: number;
}

export interface PredictionRecord {
  id: number;
  matchId: string;
  cycle: number;
  userId: string;
  innings: number;
  over: number;
  bucket: Bucket;
  runsScored: number | null;
  points: number;
  scoredAt: string | null;
  createdAt: string;
}

export interface MyPredictionsResponse {
  predictions: PredictionRecord[];
  target: PredictionTarget | null;
  cycle: number;
}

export interface MatchEventMap {
  ball: BallEvent;
  chat: ChatMessage & { type: 'chat' };
  commentary: {
    type: 'commentary';
    matchId: string;
    seq: number;
    commentary: string;
    commentarySource: 'llm';
  };
  summary: SummaryRecord & { type: 'summary' };
  leaderboard: {
    type: 'leaderboard';
    matchId: string;
    cycle: number;
    innings: number;
    over: number;
  };
  result: {
    type: 'result';
    matchId: string;
    cycle: number;
    result: MatchResult;
  };
}

export type MatchEvent = MatchEventMap[keyof MatchEventMap];

export interface ApiErrorBody {
  error: string;
  code?: string;
  reason?: string;
  retryAfterMs?: number;
}
