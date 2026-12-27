import type {
  BallEvent,
  BatterScore,
  BowlerScore,
  Bucket,
  MatchResult,
  MatchSnapshot,
  PredictionTarget,
  ThisOverBall,
} from '../../shared/types';
import { oversFromBalls, runRate as calcRunRate } from '../../shared/scoring';
import type { AIService } from './ai';
import type { MatchRow, NewBall } from './db';
import type { DemoMatchSeed } from './demo';
import type { EventHub } from './hub';
import type { DataStore } from './storage';

const MAX_WICKETS = 10;
const BOWLER_COUNT = 5;
const RECENT_BALLS_IN_SNAPSHOT = 40;

interface BatterState {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
}

interface BowlerState {
  name: string;
  balls: number;
  runs: number;
  wickets: number;
  oversBowled: number;
}

interface SimState {
  cycle: number;
  innings: number;
  over: number;
  ballsInOver: number;
  deliveriesInOver: number;
  score: number;
  wickets: number;
  legalBallsTotal: number;
  target: number | null;
  strikerIndex: number;
  nonStrikerIndex: number;
  nextBatterIndex: number;
  batsmen: BatterState[];
  bowlers: BowlerState[];
  currentBowler: number;
  previousBowler: number;
  thisOver: ThisOverBall[];
  phase: 'live' | 'finished';
  result: MatchResult | null;
  lastSeq: number;
}

interface Outcome {
  batRuns: number;
  extraRuns: number;
  extra: 'wide' | 'no-ball' | 'bye' | 'leg-bye' | null;
  runs: number;
  legal: boolean;
  isWicket: boolean;
  wicketType: string | null;
}

interface ComputedDelivery {
  ball: NewBall;
  nextState: SimState;
  scoreMeta: { cycle: number; innings: number; over: number; actualRuns: number } | null;
  inningsEnded: { cycle: number; innings: number } | null;
  result: { cycle: number; result: MatchResult } | null;
}

/** Small deterministic RNG so a match opens in the same warm-up state after each restart. */
function makeWarmupRng(seedText: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shortExtra(extra: string | null): string {
  if (extra === 'wide') return 'wd';
  if (extra === 'no-ball') return 'nb';
  if (extra === 'bye') return 'b';
  if (extra === 'leg-bye') return 'lb';
  return '';
}

export function computePredictionTarget(state: {
  phase: 'live' | 'finished';
  innings: number;
  over: number;
  deliveriesInOver: number;
  maxOvers: number;
}): PredictionTarget | null {
  if (state.phase !== 'live') return null;
  const make = (innings: number, over: number): PredictionTarget => ({
    innings,
    over,
    label: `Innings ${innings} · Over ${over + 1}`,
  });

  // The over has not started yet, so the current over is open.
  if (state.deliveriesInOver === 0) return make(state.innings, state.over);
  // The current over is running, so the next over is open.
  if (state.over + 1 < state.maxOvers) return make(state.innings, state.over + 1);
  if (state.innings === 1) return make(2, 0);
  return null;
}

/** Pure result calculation for the second innings. Home team bats first in the demo match. */
export function calculateResult(
  state: { score: number; wickets: number; target: number | null; legalBallsTotal: number },
  teams: { homeTeam: string; awayTeam: string },
  maxOvers: number,
): MatchResult {
  const target = state.target ?? state.score + 1;
  if (state.score >= target) {
    const wicketsLeft = Math.max(0, MAX_WICKETS - state.wickets);
    const ballsLeft = Math.max(0, maxOvers * 6 - state.legalBallsTotal);
    return {
      text: `${teams.awayTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'} with ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} remaining.`,
      winnerTeam: teams.awayTeam,
      margin: `${wicketsLeft} wickets`,
    };
  }
  if (state.score === target - 1) {
    return { text: 'The match is tied.', winnerTeam: null, margin: 'tie' };
  }
  const runs = target - 1 - state.score;
  return {
    text: `${teams.homeTeam} won by ${runs} run${runs === 1 ? '' : 's'}.`,
    winnerTeam: teams.homeTeam,
    margin: `${runs} runs`,
  };
}

function pickNormalRuns(r: number): number {
  if (r < 0.3) return 0;
  if (r < 0.64) return 1;
  if (r < 0.74) return 2;
  if (r < 0.755) return 3;
  if (r < 0.91) return 4;
  return 6;
}

export function chooseOutcome(rng: () => number): Outcome {
  const r = rng();
  if (r < 0.035) {
    return { batRuns: 0, extraRuns: 1, extra: 'wide', runs: 1, legal: false, isWicket: false, wicketType: null };
  }
  if (r < 0.05) {
    const batRuns = rng() < 0.45 ? 1 : 0;
    return { batRuns, extraRuns: 1, extra: 'no-ball', runs: 1 + batRuns, legal: false, isWicket: false, wicketType: null };
  }
  if (r < 0.062) {
    const extraRuns = rng() < 0.6 ? 1 : 2;
    return { batRuns: 0, extraRuns, extra: 'bye', runs: extraRuns, legal: true, isWicket: false, wicketType: null };
  }
  if (r < 0.075) {
    const extraRuns = rng() < 0.65 ? 1 : 2;
    return { batRuns: 0, extraRuns, extra: 'leg-bye', runs: extraRuns, legal: true, isWicket: false, wicketType: null };
  }
  if (r < 0.125) {
    const types = ['bowled', 'caught', 'lbw', 'stumped'];
    const wicketType = types[Math.min(types.length - 1, Math.floor(rng() * types.length))];
    return { batRuns: 0, extraRuns: 0, extra: null, runs: 0, legal: true, isWicket: true, wicketType };
  }
  const batRuns = pickNormalRuns(rng());
  return { batRuns, extraRuns: 0, extra: null, runs: batRuns, legal: true, isWicket: false, wicketType: null };
}

export function instantCommentary(input: {
  batter: string;
  bowler: string;
  dismissedBatter: string | null;
  battingTeam: string;
  over: number;
  ball: number;
  extra: string | null;
  extraRuns: number;
  runs: number;
  batRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  score: { runs: number; wickets: number; overs: string };
}): string {
  const score = `${input.battingTeam} ${input.score.runs}/${input.score.wickets} after ${input.score.overs} overs`;
  if (input.isWicket) {
    return `${input.bowler} strikes! ${input.dismissedBatter} is out ${input.wicketType}. ${score}.`;
  }
  if (input.extra === 'wide') {
    return `Wide from ${input.bowler}. ${input.battingTeam} move to ${input.score.runs}/${input.score.wickets} after ${input.score.overs} overs.`;
  }
  if (input.extra === 'no-ball') {
    return `No-ball from ${input.bowler}${input.batRuns > 0 ? `, and ${input.batter} takes ${input.batRuns}` : ''}. ${score}.`;
  }
  if (input.extra === 'bye' || input.extra === 'leg-bye') {
    const name = input.extra === 'bye' ? 'bye' : 'leg bye';
    return `${input.extraRuns} ${name}${input.extraRuns === 1 ? '' : 's'} off ${input.bowler}. ${score}.`;
  }
  if (input.batRuns === 6) {
    return `SIX! ${input.batter} launches ${input.bowler} into the stands. ${score}.`;
  }
  if (input.batRuns === 4) {
    return `FOUR! ${input.batter} finds the gap off ${input.bowler}. ${score}.`;
  }
  if (input.runs === 0) {
    return `Dot ball. ${input.bowler} keeps ${input.batter} quiet. ${score}.`;
  }
  return `${input.runs} run${input.runs === 1 ? '' : 's'} for ${input.batter} off ${input.bowler}. ${score}.`;
}

function nextBowlerIndex(bowlers: BowlerState[], previous: number, maxOversPerBowler: number): number {
  const n = bowlers.length;
  if (n === 0) return 0;
  for (let step = 1; step <= n; step++) {
    const idx = (previous + step + n) % n;
    if (idx !== previous && bowlers[idx].oversBowled < maxOversPerBowler) return idx;
  }
  // Everyone reached the soft cap (extras can stretch an innings). Use the least-used bowler.
  let best = (previous + 1 + n) % n;
  for (let step = 1; step <= n; step++) {
    const idx = (previous + step + n) % n;
    if (bowlers[idx].oversBowled < bowlers[best].oversBowled) best = idx;
  }
  return best;
}

export class MatchSimulator {
  private state: SimState | null = null;
  private timer: NodeJS.Timeout | null = null;
  private readonly match: DemoMatchSeed;
  private readonly tickMs: number;
  private readonly leader: boolean;
  private auto: boolean;
  private readonly maxBowlerOvers: number;
  private lastSnapshot: MatchSnapshot | null = null;
  private deliveryChain: Promise<void> = Promise.resolve();
  private readonly onWicket: ((ball: BallEvent) => void) | undefined;

  constructor(
    private readonly store: DataStore,
    private readonly hub: EventHub,
    private readonly ai: AIService,
    options: {
      match: DemoMatchSeed;
      tickMs: number;
      leader: boolean;
      auto: boolean;
      rng?: () => number;
      onWicket?: (ball: BallEvent) => void;
    },
  ) {
    this.match = options.match;
    this.tickMs = options.tickMs;
    this.leader = options.leader;
    this.auto = options.auto;
    this.rng = options.rng || Math.random;
    this.onWicket = options.onWicket;
    this.maxBowlerOvers = Math.max(1, Math.ceil(this.match.maxOvers / BOWLER_COUNT));
  }

  private rng: () => number;

  get isLeader(): boolean {
    return this.leader;
  }

  get currentSnapshot(): MatchSnapshot | null {
    return this.lastSnapshot;
  }

  private matchMeta(): { homeTeam: string; awayTeam: string; title: string; venue: string; format: string; maxOvers: number } {
    return {
      homeTeam: this.match.homeTeam,
      awayTeam: this.match.awayTeam,
      title: this.match.title,
      venue: this.match.venue,
      format: this.match.format,
      maxOvers: this.match.maxOvers,
    };
  }

  private makeInningsState(cycle: number, lastSeq: number, innings: number, target: number | null): SimState {
    const battingPlayers = innings === 1 ? this.match.homePlayers : this.match.awayPlayers;
    const bowlingPlayers = innings === 1 ? this.match.awayPlayers : this.match.homePlayers;
    return {
      cycle,
      innings,
      over: 0,
      ballsInOver: 0,
      deliveriesInOver: 0,
      score: 0,
      wickets: 0,
      legalBallsTotal: 0,
      target,
      strikerIndex: 0,
      nonStrikerIndex: 1,
      nextBatterIndex: 2,
      batsmen: battingPlayers.map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false })),
      bowlers: bowlingPlayers.slice(-BOWLER_COUNT).map((name) => ({ name, balls: 0, runs: 0, wickets: 0, oversBowled: 0 })),
      currentBowler: 0,
      previousBowler: -1,
      thisOver: [],
      phase: 'live',
      result: null,
      lastSeq,
    };
  }

  /**
   * The leader starts a new cycle on every process start, even after a crash.
   * Old balls stay in storage with lower sequence numbers, so replay never breaks.
   */
  async initialize(): Promise<void> {
    if (!this.leader) return;
    const cycle = (await this.store.getMaxCycle(this.match.id)) + 1;
    await this.store.createCycle(this.match.id, cycle, new Date().toISOString());
    const baseSeq = await this.store.getMaxSeq(this.match.id);
    const fresh = this.makeInningsState(cycle, baseSeq, 1, null);
    this.state = await this.warmUp(fresh, this.match.startBalls ?? 0);
    await this.persistSnapshot(this.state);
  }

  /**
   * Plays the opening deliveries of a match privately at startup. Every match seed can use a
   * different count, so the match list shows a spread of stages (early overs, chase, and so on).
   * The balls are stored so the feed and replay stay complete. No live event or push is sent.
   */
  private async warmUp(fresh: SimState, balls: number): Promise<SimState> {
    if (balls <= 0) return fresh;
    const saved = this.rng;
    this.rng = makeWarmupRng(`${this.match.id}:${balls}`);
    try {
      let state = fresh;
      const played: NewBall[] = [];
      for (let i = 0; i < balls; i += 1) {
        if (state.phase === 'finished') break;
        const computed = this.computeDelivery(state, state.lastSeq + 1);
        played.push(computed.ball);
        state = computed.nextState;
        if (state.phase === 'finished') {
          // Match finished during warm-up: discard these deliveries, as before.
          played.length = 0;
          break;
        }
      }
      if (played.length === 0) return fresh;
      // Allocate sequence numbers inside the transaction so a concurrent instance
      // (for example during a rolling deploy) cannot make us reuse a stale number.
      await this.store.transaction(async (tx) => {
        let lastSeq = await tx.getMaxSeq(this.match.id);
        for (const ball of played) {
          lastSeq += 1;
          ball.seq = lastSeq;
          await tx.insertBall(ball);
        }
        state.lastSeq = lastSeq;
      });
      return state;
    } finally {
      this.rng = saved;
    }
  }

  start(): void {
    if (!this.leader || !this.auto || this.timer) return;
    this.timer = setInterval(() => this.tick(), this.tickMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Used by the admin simulate endpoint to pause or resume automatic balls. */
  setAuto(enabled: boolean): void {
    this.auto = enabled;
    if (enabled) this.start();
    else this.stop();
  }

  /** Admin-only: start a fresh cycle for this match without restarting the server. */
  async resetCycle(): Promise<void> {
    if (!this.leader) throw new Error('This instance is not the simulator leader');
    if (!this.state) throw new Error('Simulator is not initialized');
    this.stop();
    const wasAuto = this.auto;
    try {
      const cycle = (await this.store.getMaxCycle(this.match.id)) + 1;
      await this.store.createCycle(this.match.id, cycle, new Date().toISOString());
      const baseSeq = await this.store.getMaxSeq(this.match.id);
      const fresh = this.makeInningsState(cycle, baseSeq, 1, null);
      const warmed = await this.warmUp(fresh, this.match.startBalls ?? 0);
      this.state = warmed;
      await this.persistSnapshot(warmed);
    } finally {
      this.auto = wasAuto;
      if (wasAuto) this.start();
    }
  }

  private tick(): void {
    if (!this.state) return;
    void this.deliverNextBall().catch((err) => {
      console.error('[simulator] tick failed:', err);
    });
  }

  private async startNextCycle(): Promise<void> {
    if (!this.state) throw new Error('Simulator is not initialized');
    const cycle = this.state.cycle + 1;
    const lastSeq = this.state.lastSeq;
    await this.store.createCycle(this.match.id, cycle, new Date().toISOString());
    this.state = this.makeInningsState(cycle, lastSeq, 1, null);
  }

  /** Admin-only endpoint calls this. It delivers one ball immediately. */
  async deliverNow(): Promise<BallEvent> {
    if (!this.leader) throw new Error('This instance is not the simulator leader');
    if (!this.state) throw new Error('Simulator is not initialized');
    return this.deliverNextBall();
  }

  /** All deliveries are serialized so timer and admin calls cannot use the same simulator state. */
  private deliverNextBall(): Promise<BallEvent> {
    const run = this.deliveryChain.then(() => this.deliverBallOnce());
    this.deliveryChain = run.then(() => undefined, () => undefined);
    return run;
  }

  private swapStrike(s: SimState): void {
    const tmp = s.strikerIndex;
    s.strikerIndex = s.nonStrikerIndex;
    s.nonStrikerIndex = tmp;
  }

  private computeDelivery(state: SimState, seq: number): ComputedDelivery {
    // Deep copy via JSON (state is plain data only).
    const s = JSON.parse(JSON.stringify(state)) as SimState;
    s.lastSeq = seq;

    const inningsAtBall = s.innings;
    const overAtBall = s.over;
    const cycleAtBall = s.cycle;
    const striker = s.batsmen[s.strikerIndex];
    const nonStriker = s.batsmen[s.nonStrikerIndex];
    const bowler = s.bowlers[s.currentBowler];
    const outcome = chooseOutcome(this.rng);
    const battingTeam = inningsAtBall === 1 ? this.match.homeTeam : this.match.awayTeam;

    s.deliveriesInOver += 1;
    const deliveryNo = s.deliveriesInOver;
    const isWicket = outcome.isWicket;
    const dismissedBatter = isWicket ? striker.name : null;

    // Batter and bowler stats.
    if (outcome.extra !== 'wide') striker.balls += 1;
    striker.runs += outcome.batRuns;
    if (outcome.batRuns === 4) striker.fours += 1;
    if (outcome.batRuns === 6) striker.sixes += 1;
    if (outcome.extra !== 'bye' && outcome.extra !== 'leg-bye') bowler.runs += outcome.runs;
    if (outcome.legal) {
      bowler.balls += 1;
      s.legalBallsTotal += 1;
      s.ballsInOver += 1;
    }
    s.score += outcome.runs;

    if (isWicket) {
      s.wickets += 1;
      striker.out = true;
      bowler.wickets += 1;
      if (s.nextBatterIndex < s.batsmen.length) {
        s.strikerIndex = s.nextBatterIndex;
        s.nextBatterIndex += 1;
      }
    }

    const label = `${overAtBall}.${deliveryNo}${shortExtra(outcome.extra)}`;
    s.thisOver.push({ seq, label, runs: outcome.runs, isWicket, extra: outcome.extra });

    // Odd runs run by the batters swap strike. Wides do not count as a run run.
    const runsRun = outcome.extra === 'wide' ? 0
      : outcome.extra === 'bye' || outcome.extra === 'leg-bye' ? outcome.extraRuns
        : outcome.batRuns;
    if (!isWicket && runsRun % 2 === 1) this.swapStrike(s);

    const overEnded = outcome.legal && s.ballsInOver === 6;
    const allOut = s.wickets >= MAX_WICKETS;
    const oversFinished = overEnded && overAtBall + 1 >= this.match.maxOvers;

    let inningsEnded = false;
    let matchEnded = false;
    if (inningsAtBall === 1) {
      inningsEnded = oversFinished || allOut;
    } else {
      const chased = s.target !== null && s.score >= s.target;
      inningsEnded = chased || oversFinished || allOut;
      matchEnded = inningsEnded;
    }

    const actualOverRuns = s.thisOver.reduce((sum, b) => sum + b.runs, 0);
    const shouldScoreOver = overEnded || inningsEnded;

    const scoreAfter = {
      runs: s.score,
      wickets: s.wickets,
      overs: oversFromBalls(s.legalBallsTotal),
      legalBalls: s.legalBallsTotal,
      runRate: calcRunRate(s.score, s.legalBallsTotal),
    };

    const commentary = instantCommentary({
      batter: striker.name,
      bowler: bowler.name,
      dismissedBatter,
      battingTeam,
      over: overAtBall,
      ball: deliveryNo,
      extra: outcome.extra,
      extraRuns: outcome.extraRuns,
      runs: outcome.runs,
      batRuns: outcome.batRuns,
      isWicket,
      wicketType: outcome.wicketType,
      score: scoreAfter,
    });

    const createdAt = new Date().toISOString();
    const ball: NewBall = {
      matchId: this.match.id,
      cycle: cycleAtBall,
      seq,
      innings: inningsAtBall,
      over: overAtBall,
      ball: deliveryNo,
      legal: outcome.legal,
      runs: outcome.runs,
      batRuns: outcome.batRuns,
      extraRuns: outcome.extraRuns,
      extra: outcome.extra,
      isWicket,
      wicketType: outcome.wicketType,
      dismissedBatter,
      batter: striker.name,
      nonStriker: nonStriker.name,
      bowler: bowler.name,
      scoreRuns: s.score,
      scoreWickets: s.wickets,
      legalBalls: s.legalBallsTotal,
      commentary,
      commentarySource: 'instant',
      createdAt,
    };

    let nextState: SimState = s;
    let resultMeta: { cycle: number; result: MatchResult } | null = null;

    if (matchEnded) {
      const result = calculateResult(
        { score: s.score, wickets: s.wickets, target: s.target, legalBallsTotal: s.legalBallsTotal },
        { homeTeam: this.match.homeTeam, awayTeam: this.match.awayTeam },
        this.match.maxOvers,
      );
      s.phase = 'finished';
      s.result = result;
      nextState = s;
      resultMeta = { cycle: cycleAtBall, result };
    } else if (inningsEnded) {
      // Innings 1 is over. Innings 2 opens for predictions right away.
      nextState = this.makeInningsState(cycleAtBall, seq, 2, s.score + 1);
    } else if (overEnded) {
      // Normal over boundary: swap ends, close this bowler's over, pick the next bowler.
      this.swapStrike(s);
      bowler.oversBowled += 1;
      s.previousBowler = s.currentBowler;
      s.currentBowler = nextBowlerIndex(s.bowlers, s.currentBowler, this.maxBowlerOvers);
      s.over += 1;
      s.ballsInOver = 0;
      s.deliveriesInOver = 0;
      s.thisOver = [];
      nextState = s;
    }

    return {
      ball,
      nextState,
      scoreMeta: shouldScoreOver ? { cycle: cycleAtBall, innings: inningsAtBall, over: overAtBall, actualRuns: actualOverRuns } : null,
      inningsEnded: inningsEnded ? { cycle: cycleAtBall, innings: inningsAtBall } : null,
      result: resultMeta,
    };
  }

  private async deliverBallOnce(): Promise<BallEvent> {
    if (!this.state) throw new Error('Simulator is not initialized');
    if (this.state.phase === 'finished') await this.startNextCycle();
    const state = this.state!;
    const now = new Date().toISOString();

    const outcome = await this.store.transaction(async (tx) => {
      // Lock the match_state row in PostgreSQL. A prediction request locks the same row,
      // so an over can never be predicted after it starts or scored without the prediction.
      await tx.getSnapshotForUpdate(this.match.id);

      // Allocate the sequence inside the write transaction. Even if another writer moved the
      // sequence forward, this ball gets the next free number instead of retrying forever.
      const nextSeq = (await tx.getMaxSeq(this.match.id)) + 1;
      const computed = this.computeDelivery(state, nextSeq);
      const inserted = await tx.insertBall(computed.ball);
      let scored = 0;
      if (computed.scoreMeta) {
        scored = await tx.scoreOverPredictions(
          this.match.id,
          computed.scoreMeta.cycle,
          computed.scoreMeta.innings,
          computed.scoreMeta.over,
          computed.scoreMeta.actualRuns,
          now,
        );
      }
      if (computed.result) {
        await tx.finishCycle(this.match.id, computed.result.cycle, computed.result.result, now);
      }
      const snapshot = await this.buildSnapshot(computed.nextState, tx);
      await tx.saveSnapshot(snapshot);
      return { computed, inserted, scored, snapshot };
    });

    const { computed, inserted: ball, scored, snapshot } = outcome;
    this.lastSnapshot = snapshot;
    this.state = computed.nextState;

    // Live feed first. Everything else is secondary and never delays the ball.
    this.hub.publish(ball);

    if (ball.isWicket) {
      try {
        this.onWicket?.(ball);
      } catch (err) {
        console.warn('[push] wicket notify failed:', err instanceof Error ? err.message : err);
      }
    }

    if (scored > 0 && computed.scoreMeta) {
      this.hub.publish({
        type: 'leaderboard',
        matchId: this.match.id,
        cycle: computed.scoreMeta.cycle,
        innings: computed.scoreMeta.innings,
        over: computed.scoreMeta.over,
      });
    }

    if (computed.result) {
      this.hub.publish({
        type: 'result',
        matchId: this.match.id,
        cycle: computed.result.cycle,
        result: computed.result.result,
      });
    }

    if (computed.inningsEnded) {
      try {
        await this.ai.scheduleSummary(this.store, this.hub, this.match.id, computed.inningsEnded.cycle, computed.inningsEnded.innings);
      } catch (err) {
        console.warn('[simulator] summary failed:', err instanceof Error ? err.message : err);
      }
    }

    const battingTeam = ball.innings === 1 ? this.match.homeTeam : this.match.awayTeam;
    const bowlingTeam = ball.innings === 1 ? this.match.awayTeam : this.match.homeTeam;
    this.ai.scheduleCommentary(
      ball,
      { battingTeam, bowlingTeam, matchTitle: this.match.title },
      this.store,
      this.hub,
    );

    return ball;
  }

  private buildScore(state: SimState): MatchSnapshot['score'] {
    const overs = oversFromBalls(state.legalBallsTotal);
    const rr = calcRunRate(state.score, state.legalBallsTotal);
    const score: MatchSnapshot['score'] = {
      runs: state.score,
      wickets: state.wickets,
      overs,
      legalBalls: state.legalBallsTotal,
      runRate: rr,
    };
    if (state.innings === 2 && state.target !== null) {
      const ballsRemaining = Math.max(0, this.match.maxOvers * 6 - state.legalBallsTotal);
      const runsNeeded = Math.max(0, state.target - state.score);
      const required = ballsRemaining > 0 ? Math.round(((runsNeeded * 6) / ballsRemaining) * 100) / 100 : 0;
      score.target = state.target;
      score.runsNeeded = runsNeeded;
      score.ballsRemaining = ballsRemaining;
      score.requiredRunRate = required;
      if (state.phase === 'live') {
        const battingTeam = this.match.awayTeam;
        score.equation = runsNeeded <= 0
          ? `${battingTeam} need 0 runs`
          : ballsRemaining > 0
            ? `${battingTeam} need ${runsNeeded} runs from ${ballsRemaining} balls (RRR ${required.toFixed(2)})`
            : `${battingTeam} need ${runsNeeded} runs from 0 balls`;
      }
    }
    return score;
  }

  private async buildSnapshot(state: SimState, store: DataStore = this.store): Promise<MatchSnapshot> {
    const meta = this.matchMeta();
    const battingTeam = state.innings === 1 ? meta.homeTeam : meta.awayTeam;
    const bowlingTeam = state.innings === 1 ? meta.awayTeam : meta.homeTeam;
    const score = this.buildScore(state);

    const batters: BatterScore[] = [];
    const striker = state.batsmen[state.strikerIndex];
    const nonStriker = state.batsmen[state.nonStrikerIndex];
    const toBatter = (b: BatterState, onStrike: boolean): BatterScore => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.balls > 0 ? Math.round((b.runs / b.balls) * 10000) / 100 : 0,
      out: b.out,
      onStrike,
    });
    if (striker && !striker.out) batters.push(toBatter(striker, true));
    if (nonStriker && !nonStriker.out && state.nonStrikerIndex !== state.strikerIndex) batters.push(toBatter(nonStriker, false));

    const bowlerState = state.bowlers[state.currentBowler];
    const bowler: BowlerScore | null = bowlerState
      ? {
        name: bowlerState.name,
        overs: oversFromBalls(bowlerState.balls),
        balls: bowlerState.balls,
        runs: bowlerState.runs,
        wickets: bowlerState.wickets,
        economy: bowlerState.balls > 0 ? Math.round(((bowlerState.runs * 6) / bowlerState.balls) * 100) / 100 : 0,
      }
      : null;

    return {
      id: this.match.id,
      ...meta,
      status: 'live',
      phase: state.phase,
      cycle: state.cycle,
      innings: state.innings,
      battingTeam,
      bowlingTeam,
      score,
      runs: score.runs,
      wickets: score.wickets,
      overs: score.overs,
      runRate: score.runRate,
      currentOver: state.over,
      ballsInOver: state.ballsInOver,
      predictionTarget: computePredictionTarget({
        phase: state.phase,
        innings: state.innings,
        over: state.over,
        deliveriesInOver: state.deliveriesInOver,
        maxOvers: this.match.maxOvers,
      }),
      batters,
      bowler,
      thisOver: [...state.thisOver],
      recentBalls: await store.getRecentBalls(this.match.id, state.cycle, RECENT_BALLS_IN_SNAPSHOT),
      result: state.result,
      lastSeq: state.lastSeq,
      updatedAt: new Date().toISOString(),
    };
  }

  private async persistSnapshot(state: SimState): Promise<void> {
    const snapshot = await this.buildSnapshot(state);
    await this.store.saveSnapshot(snapshot);
    this.lastSnapshot = snapshot;
  }
}

/** Used only when a follower instance starts before the simulator leader has written state. */
export function fallbackSnapshot(row: MatchRow): MatchSnapshot {
  const overs = '0.0';
  return {
    id: row.id,
    title: row.title,
    homeTeam: row.home_team,
    awayTeam: row.away_team,
    venue: row.venue,
    format: row.format,
    maxOvers: row.max_overs,
    status: 'live',
    phase: 'live',
    cycle: 1,
    innings: 1,
    battingTeam: row.home_team,
    bowlingTeam: row.away_team,
    score: { runs: 0, wickets: 0, overs, legalBalls: 0, runRate: 0 },
    runs: 0,
    wickets: 0,
    overs,
    runRate: 0,
    currentOver: 0,
    ballsInOver: 0,
    predictionTarget: { innings: 1, over: 0, label: 'Innings 1 · Over 1' },
    batters: [],
    bowler: null,
    thisOver: [],
    recentBalls: [],
    result: null,
    lastSeq: 0,
    updatedAt: new Date().toISOString(),
  };
}

export type { Bucket };
