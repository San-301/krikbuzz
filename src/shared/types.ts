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

export interface SquadPlayer {
  name: string;
  role: string;
  captain?: boolean;
  keeper?: boolean;
  /** Local portrait path when the player has one. */
  image: string | null;
  /** Set when a full player profile exists for this player. */
  playerId: string | null;
}

export interface MatchSquadTeam {
  team: string;
  shortName: string;
  players: SquadPlayer[];
}

export interface MatchSquads {
  home: MatchSquadTeam;
  away: MatchSquadTeam;
}

export interface PlayerOfTheMatch {
  name: string;
  team: string;
  summary: string;
}

export interface UpcomingFixture {
  id: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  format: string;
  seriesId: string;
  seriesName: string;
  stage: string;
  /** ISO date and time of the first ball. */
  startsAt: string;
  /** Probable XI for both teams when the demo has squad data. */
  squads?: MatchSquads | null;
}

export interface ResultRecord {
  id: string;
  matchId: string;
  cycle: number;
  title: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  format: string;
  seriesId: string;
  seriesName: string;
  result: MatchResult;
  endedAt: string;
  /** Playing XI for both teams from the match seed. */
  squads?: MatchSquads | null;
  /** Best performer of the finished match, built from its stored scorecard. */
  playerOfTheMatch?: PlayerOfTheMatch | null;
}

export interface SeriesSummary {
  id: string;
  name: string;
  format: string;
  liveMatchIds: string[];
  upcoming: UpcomingFixture[];
  recent: ResultRecord[];
}

export interface ScorecardBatter {
  name: string;
  team: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string;
}

export interface ScorecardBowler {
  name: string;
  team: string;
  overs: string;
  balls: number;
  runs: number;
  wickets: number;
  economy: number;
}

export interface FallOfWicket {
  wicket: number;
  runs: number;
  over: string;
  batter: string;
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  extras: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  batters: ScorecardBatter[];
  didNotBat: string[];
  bowlers: ScorecardBowler[];
  fallOfWickets: FallOfWicket[];
}

export interface OverSummary {
  innings: number;
  over: number;
  runs: number;
  wickets: number;
}

export interface ScorecardData {
  matchId: string;
  cycle: number;
  phase: 'live' | 'finished';
  innings: InningsScorecard[];
  overSummaries: OverSummary[];
}

export interface UpcomingPreview {
  fixtureId: string;
  text: string;
  source: 'data' | 'llm';
}

export interface ResultRecap {
  text: string;
  source: 'data' | 'llm';
}

export interface ResultDetailResponse {
  result: ResultRecord;
  scorecard: ScorecardData;
  recap: ResultRecap;
}

export interface GlobalLeaderboardEntry extends LeaderboardEntry {
  /** Correct picks in a row ending at the latest scored pick. */
  streak: number;
  matches: number;
}

/** Flat row used to build the cross-match leaderboard. */
export interface LeaderboardPickRow {
  user_id: string;
  name: string;
  match_id: string;
  points: number;
  scored_at: string | null;
  id: number;
}

export interface MyPick extends PredictionRecord {
  title: string;
  homeTeam: string;
  awayTeam: string;
}

export interface MyStats {
  total: number;
  scored: number;
  pending: number;
  points: number;
  correct: number;
  adjacent: number;
  streak: number;
  rank: number | null;
}

export interface MySummaryResponse {
  picks: MyPick[];
  stats: MyStats;
  leaderboard: GlobalLeaderboardEntry[];
}

export type PlayerGender = 'men' | 'women';
export type RankingCategory = 'batting' | 'bowling' | 'all-rounder';
export type RankingFormat = 'Test' | 'ODI' | 'T20I';

export interface PlayerRankingEntry {
  category: RankingCategory;
  format: RankingFormat;
  rank: number;
  bestRank: number;
  points: number;
  /** Rank movement since the last snapshot: positive is up, negative is down. */
  change: number;
}

export interface FormRow {
  stat: string;
  opponent: string;
  format: string;
  date: string;
}

export interface BattingCareerRow {
  format: string;
  matches: number;
  innings: number;
  runs: number;
  balls: number;
  highest: string;
  average: number;
  strikeRate: number;
}

export interface BowlingCareerRow {
  format: string;
  matches: number;
  innings: number;
  balls: number;
  runs: number;
  wickets: number;
  average: number;
  economy: number;
  strikeRate: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  team: string;
  countryCode: string;
  gender: PlayerGender;
  role: string;
  /** ISO date, for example "1990-12-30". */
  born: string;
  birthPlace: string;
  battingStyle: string;
  bowlingStyle: string;
  image: string;
  rankings: PlayerRankingEntry[];
  battingForm: FormRow[];
  bowlingForm: FormRow[];
  battingCareer: BattingCareerRow[];
  bowlingCareer: BowlingCareerRow[];
}

export interface PlayerSummary {
  id: string;
  name: string;
  team: string;
  countryCode: string;
  gender: PlayerGender;
  role: string;
  image: string;
}

export interface RankingRow {
  rank: number;
  playerId: string;
  name: string;
  team: string;
  countryCode: string;
  image: string;
  points: number;
  bestRank: number;
  change: number;
}

export interface RankingsResponse {
  gender: PlayerGender;
  format: RankingFormat;
  category: RankingCategory;
  updatedAt: string;
  rankings: RankingRow[];
}

export type TeamCategory = 'test' | 'associate' | 'women';

export type TeamRoleGroup = 'Batters' | 'Wicketkeepers' | 'All-rounders' | 'Bowlers';

export interface TeamSummary {
  id: string;
  name: string;
  /** Short team code shown in the badge, for example IND. */
  shortName: string;
  code: string;
  category: TeamCategory;
  gender: PlayerGender;
  /** Formats the team plays, for example Test · ODI · T20I. */
  format: string;
  squadSize: number;
}

export interface TeamSquadPlayer {
  name: string;
  role: string;
  /** Set when a full player profile exists for this squad member. */
  playerId: string | null;
  image: string | null;
  /** True for the team captain in the playing XI. */
  captain?: boolean;
  /** True for the wicketkeeper in the playing XI. */
  keeper?: boolean;
}

export interface TeamSupportStaff {
  name: string;
  role: string;
  image: string;
}

export interface TeamSquadGroup {
  role: TeamRoleGroup;
  players: TeamSquadPlayer[];
}

export interface TeamStatRow {
  playerId: string;
  name: string;
  image: string;
  matches: number;
  innings: number;
  runs?: number;
  average?: number;
  strikeRate?: number;
  highest?: string;
  wickets?: number;
  economy?: number;
}

export interface TeamStatsFormat {
  format: RankingFormat;
  batting: TeamStatRow[];
  bowling: TeamStatRow[];
}

export interface TeamDetail extends TeamSummary {
  bio: string;
  captain: string;
  coach: string;
  founded: string;
  homeVenues: string[];
  /** Team name used by demo matches and fixtures. Null when the demo schedule has no matches for this team. */
  matchTeamName: string | null;
  squad: TeamSquadGroup[];
  /** Best XI for the team, in batting order, with captain and keeper marks. */
  playingXI: TeamSquadPlayer[];
  /** Remaining squad members outside the playing XI. */
  bench: TeamSquadPlayer[];
  /** Head coach and support staff. */
  supportStaff: TeamSupportStaff[];
  stats: TeamStatsFormat[];
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  reason?: string;
  retryAfterMs?: number;
}
