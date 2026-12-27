import type {
  BallEvent,
  LeaderboardEntry,
  MatchResult,
  MatchSnapshot,
  PredictionTarget,
  SummaryRecord,
} from '../../shared/types';
import { oversFromBalls } from '../../shared/scoring';
import type { DataStore } from './storage';
import type { EventHub } from './hub';
import type { LLMClient, LLMMessage } from './llm';

export interface PlayerAgg {
  name: string;
  team: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
}

export interface BowlerAgg {
  name: string;
  team: string;
  wickets: number;
  runs: number;
  balls: number;
  economy: number;
  overs: string;
}

export interface Facts {
  match: {
    id: string;
    title: string;
    homeTeam: string;
    awayTeam: string;
    venue: string;
    format: string;
    maxOvers: number;
    cycle: number;
    innings: number;
    battingTeam: string;
    bowlingTeam: string;
    phase: 'live' | 'finished';
    result: MatchResult | null;
  };
  score: MatchSnapshot['score'];
  predictionTarget: PredictionTarget | null;
  currentBatters: MatchSnapshot['batters'];
  currentBowler: MatchSnapshot['bowler'];
  thisOver: MatchSnapshot['thisOver'];
  topScorer: PlayerAgg | null;
  topWicketTaker: BowlerAgg | null;
  inningsStats: {
    fours: number;
    sixes: number;
    extras: number;
    wides: number;
    noBalls: number;
  };
  batters: PlayerAgg[];
  bowlers: BowlerAgg[];
  overSummaries: Array<{ innings: number; over: number; runs: number; wickets: number }>;
  latestBall: BallEvent | null;
  leaderboard: LeaderboardEntry[];
}

export const REFUSAL = 'I can only answer from the stored match data, and that is not in it.';

const ABUSE_PATTERNS: RegExp[] = [
  /\b(fuck(?:er|ing|ed|s)?|motherfuck(?:er|ing)?|shit(?:ty|ting)?|bullshit|bitch(?:es|ing)?|bastard|asshole|dickhead|cunt|slut|whore)\b/i,
  /\b(nigger|nigga|faggot|retard(?:ed)?|spastic|tranny)\b/i,
  /\b(chutiya|madarchod|bhenchod|behenchod|bhosdike|gandu|harami|kutta|kamina|randi)\b/i,
  /\b(idiot|moron|imbecile|loser|stupid|dumb|ugly|fat|pathetic)\b/i,
  /\b(shut up|nobody cares about you|you suck|you are trash|you're trash|hate you)\b/i,
  /\b(kill you|i will kill|i'll kill|stab you|shoot you|beat you up|find you and)\b/i,
];

export type ModerationResult = {
  blocked: boolean;
  reason: string;
  source: 'rules' | 'llm';
};

export type AskResult = {
  answer: string;
  source: 'data' | 'llm' | 'refusal';
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function aggregateBatting(balls: BallEvent[], homeTeam: string, awayTeam: string): PlayerAgg[] {
  const map = new Map<string, PlayerAgg>();
  for (const ball of balls) {
    const team = ball.innings === 1 ? homeTeam : awayTeam;
    let p = map.get(ball.batter);
    if (!p) {
      p = { name: ball.batter, team, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0 };
      map.set(ball.batter, p);
    }
    p.runs += ball.batRuns;
    if (ball.extra !== 'wide') p.balls += 1;
    if (ball.batRuns === 4) p.fours += 1;
    if (ball.batRuns === 6) p.sixes += 1;
  }
  const list = [...map.values()];
  for (const p of list) p.strikeRate = p.balls > 0 ? round2((p.runs / p.balls) * 100) : 0;
  return list;
}

export function aggregateBowling(balls: BallEvent[], homeTeam: string, awayTeam: string): BowlerAgg[] {
  const map = new Map<string, { name: string; team: string; wickets: number; runs: number; balls: number }>();
  for (const ball of balls) {
    const team = ball.innings === 1 ? awayTeam : homeTeam;
    let p = map.get(ball.bowler);
    if (!p) {
      p = { name: ball.bowler, team, wickets: 0, runs: 0, balls: 0 };
      map.set(ball.bowler, p);
    }
    if (ball.extra !== 'bye' && ball.extra !== 'leg-bye') p.runs += ball.runs;
    if (ball.legal) p.balls += 1;
    if (ball.isWicket && ball.wicketType !== 'run out') p.wickets += 1;
  }
  return [...map.values()].map((p) => ({
    ...p,
    economy: p.balls > 0 ? round2((p.runs * 6) / p.balls) : 0,
    overs: oversFromBalls(p.balls),
  }));
}

export async function buildFacts(store: DataStore, matchId: string, snapshotOverride?: MatchSnapshot): Promise<Facts | null> {
  const snapshot = snapshotOverride ?? (await store.getSnapshot(matchId));
  const match = await store.getMatchRow(matchId);
  if (!snapshot || !match) return null;

  const cycleBalls = await store.getCycleBalls(matchId, snapshot.cycle);
  const batting = aggregateBatting(cycleBalls, match.home_team, match.away_team);
  const bowling = aggregateBowling(cycleBalls, match.home_team, match.away_team);
  const topScorer = [...batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls || a.name.localeCompare(b.name))[0] || null;
  const topWicketTaker = [...bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs || a.balls - b.balls || a.name.localeCompare(b.name))[0] || null;

  const inningsBalls = cycleBalls.filter((b) => b.innings === snapshot.innings);
  const overMap = new Map<string, { innings: number; over: number; runs: number; wickets: number }>();
  for (const ball of cycleBalls) {
    const key = `${ball.innings}:${ball.over}`;
    const entry = overMap.get(key) || { innings: ball.innings, over: ball.over, runs: 0, wickets: 0 };
    entry.runs += ball.runs;
    if (ball.isWicket) entry.wickets += 1;
    overMap.set(key, entry);
  }

  return {
    match: {
      id: match.id,
      title: match.title,
      homeTeam: match.home_team,
      awayTeam: match.away_team,
      venue: match.venue,
      format: match.format,
      maxOvers: match.max_overs,
      cycle: snapshot.cycle,
      innings: snapshot.innings,
      battingTeam: snapshot.battingTeam,
      bowlingTeam: snapshot.bowlingTeam,
      phase: snapshot.phase,
      result: snapshot.result,
    },
    score: snapshot.score,
    predictionTarget: snapshot.predictionTarget,
    currentBatters: snapshot.batters,
    currentBowler: snapshot.bowler,
    thisOver: snapshot.thisOver,
    topScorer,
    topWicketTaker,
    inningsStats: {
      fours: inningsBalls.filter((b) => b.batRuns === 4).length,
      sixes: inningsBalls.filter((b) => b.batRuns === 6).length,
      extras: inningsBalls.reduce((sum, b) => sum + b.extraRuns, 0),
      wides: inningsBalls.filter((b) => b.extra === 'wide').length,
      noBalls: inningsBalls.filter((b) => b.extra === 'no-ball').length,
    },
    batters: [...batting].sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name)),
    bowlers: [...bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs || a.name.localeCompare(b.name)),
    overSummaries: [...overMap.values()].sort((a, b) => a.innings - b.innings || a.over - b.over),
    latestBall: cycleBalls.length ? cycleBalls[cycleBalls.length - 1] : null,
    leaderboard: (await store.getLeaderboard(matchId)).slice(0, 5),
  };
}

function parseJsonLoose(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function collectNumbers(value: unknown, into: Set<number>): void {
  if (typeof value === 'number') {
    if (Number.isFinite(value)) into.add(value);
    return;
  }
  if (typeof value === 'string') {
    const matches = value.match(/\d+(?:\.\d+)?/g) || [];
    for (const m of matches) into.add(Number(m));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, into);
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) collectNumbers(item, into);
  }
}

function numberTokens(text: string): number[] {
  return (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

/** Every number in the text must already exist in the stored facts. */
export function numbersAreGrounded(text: string, facts: unknown): boolean {
  const allowed = new Set<number>();
  collectNumbers(facts, allowed);
  return numberTokens(text).every((n) => allowed.has(n));
}

function oneLine(text: string, max = 240): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

function resultText(result: MatchResult): string {
  return result.text;
}

function liveSituation(facts: Facts): string {
  const { score, match } = facts;
  if (match.phase === 'finished' && match.result) return resultText(match.result);
  if (typeof score.runsNeeded === 'number') {
    if (score.runsNeeded <= 0) return `${match.battingTeam} have chased the target.`;
    return `${match.battingTeam} need ${score.runsNeeded} runs from ${score.ballsRemaining} balls to win. Required rate is ${score.requiredRunRate}.`;
  }
  return `${match.battingTeam} are ${score.runs}/${score.wickets} after ${score.overs} overs.`;
}

/** Deterministic answers for the questions fans ask most. No model can change these numbers. */
export function directAnswer(question: string, facts: Facts): string | null {
  const q = question.toLowerCase().replace(/[’']/g, "'").trim();
  const { match, score } = facts;

  // Obvious outside-data topics are refused before any keyword rule can answer the wrong question.
  const outsideData = /\b(world cup|champions trophy|asia cup|ipl|league|season|career|centur(?:y|ies)|man of the match|orange cap|purple cap|weather|tomorrow|yesterday|next match|odds|betting|birthday|age)\b|\b(19|20)\d{2}\b/.test(q);
  if (outsideData) return REFUSAL;

  if (/\b(who won|who has won|match result|final result|what was the result)\b/.test(q)) {
    if (match.phase === 'finished' && match.result) return resultText(match.result);
    return 'The match is still live, so there is no result yet.';
  }

  if (/\b(top scorer|highest scorer|most runs|leading run|top batter|best batter|top batsman)\b/.test(q)) {
    if (!facts.topScorer || facts.topScorer.runs === 0) return 'No runs have been scored yet.';
    const p = facts.topScorer;
    return `${p.name} (${p.team}) is the top scorer with ${p.runs} runs from ${p.balls} balls.`;
  }

  if (/\b(top wicket|most wickets|leading wicket|best bowler|top bowler)\b/.test(q)) {
    if (!facts.topWicketTaker || facts.topWicketTaker.wickets === 0) return 'No wickets have fallen yet.';
    const p = facts.topWicketTaker;
    return `${p.name} (${p.team}) leads the bowling with ${p.wickets} wicket${p.wickets === 1 ? '' : 's'}, conceding ${p.runs} runs.`;
  }

  if (/\b(who is winning|who's winning|who is ahead|who's ahead|match situation|who has the edge)\b/.test(q)) {
    return liveSituation(facts);
  }

  if (/\b(target|chase|runs needed|need to win|required rate|required run rate|equation)\b/.test(q)) {
    if (typeof score.runsNeeded === 'number') {
      if (score.runsNeeded <= 0) return `${match.battingTeam} have chased the target.`;
      return `${match.battingTeam} need ${score.runsNeeded} runs from ${score.ballsRemaining} balls. Required rate is ${score.requiredRunRate}.`;
    }
    return `${match.battingTeam} are ${score.runs}/${score.wickets} after ${score.overs} overs. There is no chase target yet.`;
  }

  if (/\brun rate\b/.test(q)) {
    if (typeof score.requiredRunRate === 'number' && typeof score.runsNeeded === 'number' && score.runsNeeded > 0) {
      return `The current run rate is ${score.runRate}. The required run rate is ${score.requiredRunRate}.`;
    }
    return `The current run rate is ${score.runRate}.`;
  }

  // Player-specific questions. Names come from stored aggregates, and numbers come from those aggregates only.
  const namedBatter = facts.batters.find((p) => q.includes(p.name.toLowerCase()));
  const namedBowler = facts.bowlers.find((p) => q.includes(p.name.toLowerCase()));
  if (namedBatter && /\b(how many runs|runs did|runs has|runs scored|strike rate|how many sixes|how many fours|sixes did|fours did)\b/.test(q)) {
    const p = namedBatter;
    if (/\bstrike rate\b/.test(q)) return `${p.name} (${p.team}) has a strike rate of ${p.strikeRate} from ${p.balls} balls.`;
    if (/\b(sixes?|fours?)\b/.test(q)) {
      if (/\bsixes?\b/.test(q) && !/\bfours?\b/.test(q)) return `${p.name} (${p.team}) has hit ${p.sixes} six${p.sixes === 1 ? '' : 'es'}.`;
      if (/\bfours?\b/.test(q) && !/\bsixes?\b/.test(q)) return `${p.name} (${p.team}) has hit ${p.fours} four${p.fours === 1 ? '' : 's'}.`;
      return `${p.name} (${p.team}) has hit ${p.sixes} six${p.sixes === 1 ? '' : 'es'} and ${p.fours} four${p.fours === 1 ? '' : 's'}.`;
    }
    return `${p.name} (${p.team}) has ${p.runs} runs from ${p.balls} balls in this match.`;
  }
  if (namedBowler && /\b(how many wickets|wickets did|wickets has|economy|bowling figures|how did .* bowl|runs did .* concede)\b/.test(q)) {
    const p = namedBowler;
    if (/\beconomy\b/.test(q)) return `${p.name} (${p.team}) has an economy of ${p.economy} from ${p.overs} overs.`;
    return `${p.name} (${p.team}) has taken ${p.wickets} wicket${p.wickets === 1 ? '' : 's'} for ${p.runs} runs from ${p.overs} overs.`;
  }

  // Over-specific questions. Fans say "over 5" for the fifth over; stored over numbers are 0-based.
  const overAsk = q.match(/\b(?:in|of|for)\s+(?:the\s+)?(?:innings\s+([12])\s+)?over\s+(\d{1,3})\b/);
  if (overAsk && /\bruns?\b/.test(q)) {
    const inningsNo = overAsk[1] ? Number(overAsk[1]) : match.innings;
    const overNo = Number(overAsk[2]) - 1;
    if (overNo < 0) return 'No ball has been bowled yet.';
    const summary = facts.overSummaries.find((o) => o.innings === inningsNo && o.over === overNo);
    if (!summary) {
      if (overNo + 1 > match.maxOvers) return REFUSAL;
      return `Innings ${inningsNo}, over ${overNo + 1} has not been bowled yet.`;
    }
    return `Innings ${inningsNo}, over ${overNo + 1}: ${summary.runs} runs and ${summary.wickets} wicket${summary.wickets === 1 ? '' : 's'}.`;
  }

  if (/\b(how many wickets|wickets fallen|how many runs|total runs)\b/.test(q) || /\b(score|scorecard)\b/.test(q)) {
    let text = `${match.battingTeam} are ${score.runs}/${score.wickets} after ${score.overs} overs. Current run rate is ${score.runRate}.`;
    if (score.equation) text += ` ${score.equation}.`;
    return text;
  }

  if (/\b(who is batting|who's batting|current batters|batsmen|batters|on strike|striker)\b/.test(q)) {
    if (facts.currentBatters.length === 0) return 'No batter is at the crease right now.';
    const parts = facts.currentBatters.map((b) => `${b.name}${b.onStrike ? ' (strike)' : ''} ${b.runs} runs from ${b.balls} balls`);
    return `At the crease: ${parts.join('; ')}.`;
  }

  if (/\b(who is bowling|who's bowling|current bowler|bowling figures|bowler)\b/.test(q)) {
    const b = facts.currentBowler;
    if (!b) return 'No bowler is bowling right now.';
    return `${b.name} is bowling. Figures: ${b.overs} overs, ${b.runs} runs, ${b.wickets} wicket${b.wickets === 1 ? '' : 's'}.`;
  }

  if (/\b(leaderboard|top predictor|who.*predict|prediction leader)\b/.test(q)) {
    const top = facts.leaderboard[0];
    if (!top) return 'No predictions have been scored yet.';
    return `${top.name} leads the prediction leaderboard with ${top.score} points from ${top.scored} scored prediction${top.scored === 1 ? '' : 's'}.`;
  }

  if (/\b(how many sixes|how many fours|sixes|fours|boundaries)\b/.test(q)) {
    return `${match.battingTeam} have hit ${facts.inningsStats.sixes} sixes and ${facts.inningsStats.fours} fours in this innings.`;
  }

  if (/\b(last ball|latest ball|recent ball|what happened)\b/.test(q)) {
    const ball = facts.latestBall;
    if (!ball) return 'No ball has been bowled yet.';
    return ball.commentary || `${ball.batter} scored ${ball.runs} off ${ball.bowler}.`;
  }

  if (/\b(extras|wides|wide|no.?balls?)\b/.test(q)) {
    const s = facts.inningsStats;
    return `${match.battingTeam} have ${s.extras} extras in this innings: ${s.wides} wide${s.wides === 1 ? '' : 's'} and ${s.noBalls} no-ball${s.noBalls === 1 ? '' : 's'}.`;
  }

  if (/\b(prediction target|the next over|which over.*predict|predict.*over)\b/.test(q)) {
    if (!facts.predictionTarget) return 'Predictions are closed until the next over opens.';
    return `The open prediction target is innings ${facts.predictionTarget.innings}, over ${facts.predictionTarget.over + 1}.`;
  }

  if (/\b(venue|stadium|where is the match|where are they playing)\b/.test(q)) {
    return `This match is at ${match.venue}.`;
  }

  if (/\b(who is playing|which teams|teams playing|playing today)\b/.test(q)) {
    return `${match.homeTeam} play ${match.awayTeam} at ${match.venue}.`;
  }

  return null;
}

export class AIService {
  private commentaryChain: Promise<void> = Promise.resolve();

  constructor(private readonly llm: LLMClient) {}

  info(): { configured: boolean; provider: string; model: string | null } {
    return this.llm.info();
  }

  private enqueue(task: () => Promise<void>): void {
    this.commentaryChain = this.commentaryChain
      .then(task)
      .catch((err) => console.warn('[ai] background task failed:', err instanceof Error ? err.message : err));
  }

  /**
   * The live feed already has an instant line. If an LLM is configured, a better line
   * is generated in the background and pushed later. The feed never waits for it.
   */
  scheduleCommentary(
    ball: BallEvent,
    context: { battingTeam: string; bowlingTeam: string; matchTitle: string },
    store: DataStore,
    hub: EventHub,
  ): void {
    if (!this.llm.enabled || ball.commentarySource === 'llm') return;
    this.enqueue(async () => {
      const payload = {
        match: context.matchTitle,
        battingTeam: context.battingTeam,
        bowlingTeam: context.bowlingTeam,
        innings: ball.innings,
        over: ball.over,
        ballInOver: ball.ball,
        batter: ball.batter,
        nonStriker: ball.nonStriker,
        bowler: ball.bowler,
        runsFromThisBall: ball.runs,
        batterRuns: ball.batRuns,
        extra: ball.extra,
        extraRuns: ball.extraRuns,
        isWicket: ball.isWicket,
        wicketType: ball.wicketType,
        dismissedBatter: ball.dismissedBatter,
        scoreAfter: ball.scoreAfter,
      };
      const messages: LLMMessage[] = [
        {
          role: 'system',
          content:
            'You are a live cricket radio commentator. Write ONE line of commentary, at most 18 words, about ONLY this delivery. ' +
            'Use only the names and numbers in the delivery JSON. Do not invent records, history, tournament context or player facts. ' +
            'Be vivid and natural. Return plain text with no quotes and no emojis.',
        },
        { role: 'user', content: JSON.stringify(payload) },
      ];
      try {
        const text = await this.llm.complete(messages, { maxTokens: 70, temperature: 0.65 });
        const line = oneLine(text.replace(/^["“]|["”]$/g, ''), 220);
        if (!line) return;
        // The model may only use numbers that appear in this delivery's data.
        if (!numbersAreGrounded(line, payload)) {
          console.warn('[ai] commentary upgrade rejected: a number was not grounded in the delivery');
          return;
        }
        await store.updateBallCommentary(ball.matchId, ball.seq, line, 'llm');
        hub.publish({
          type: 'commentary',
          matchId: ball.matchId,
          seq: ball.seq,
          commentary: line,
          commentarySource: 'llm',
        });
      } catch (err) {
        console.warn('[ai] commentary fallback kept:', err instanceof Error ? err.message : err);
      }
    });
  }

  async buildInstantSummary(matchId: string, cycle: number, innings: number, store: DataStore): Promise<SummaryRecord | null> {
    const match = await store.getMatchRow(matchId);
    if (!match) return null;
    const balls = (await store.getCycleBalls(matchId, cycle)).filter((b) => b.innings === innings);
    const battingTeam = innings === 1 ? match.home_team : match.away_team;
    const bowlingTeam = innings === 1 ? match.away_team : match.home_team;
    const runs = balls.reduce((sum, b) => sum + b.runs, 0);
    const wickets = balls.filter((b) => b.isWicket).length;
    const legalBalls = balls.filter((b) => b.legal).length;
    const overs = oversFromBalls(legalBalls);
    const batters = aggregateBatting(balls, match.home_team, match.away_team);
    const bowlers = aggregateBowling(balls, match.home_team, match.away_team);
    const top = [...batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    const best = [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs || a.balls - b.balls)[0];
    const fours = balls.filter((b) => b.batRuns === 4).length;
    const sixes = balls.filter((b) => b.batRuns === 6).length;

    const topName = top ? top.name : battingTeam;
    const topRuns = top ? top.runs : 0;
    const topBalls = top ? top.balls : 0;
    const topFours = top ? top.fours : 0;
    const topSixes = top ? top.sixes : 0;
    const bestName = best ? best.name : bowlingTeam;
    const bestWickets = best ? best.wickets : 0;
    const bestRuns = best ? best.runs : 0;
    const bestBalls = best ? best.balls : 0;

    return {
      matchId,
      cycle,
      innings,
      battingTeam,
      summary: `${battingTeam} reached ${runs}/${wickets} from ${overs} overs. ${topName} top-scored with ${topRuns} off ${topBalls} balls.`,
      highlights: [
        `${topName} made ${topRuns} from ${topBalls} balls, with ${topFours} fours and ${topSixes} sixes.`,
        `${bestName} had the best bowling figures: ${bestWickets}/${bestRuns} from ${bestBalls} balls.`,
        `${battingTeam} scored ${runs} runs and hit ${fours} fours and ${sixes} sixes in ${overs} overs.`,
      ],
      source: 'instant',
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Publishes a grounded instant summary immediately, then tries to upgrade it with the LLM.
   */
  async scheduleSummary(store: DataStore, hub: EventHub, matchId: string, cycle: number, innings: number): Promise<void> {
    const fallback = await this.buildInstantSummary(matchId, cycle, innings, store);
    if (!fallback) return;
    await store.upsertSummary(fallback);
    hub.publish({ type: 'summary', ...fallback });
    if (!this.llm.enabled) return;

    this.enqueue(async () => {
      // The live facts describe the next innings. For the innings that just ended, gather its facts directly.
      const match = await store.getMatchRow(matchId);
      if (!match) return;
      const inningsBalls = (await store.getCycleBalls(matchId, cycle)).filter((b) => b.innings === innings);
      const inningsFacts = {
        battingTeam: innings === 1 ? match.home_team : match.away_team,
        bowlingTeam: innings === 1 ? match.away_team : match.home_team,
        score: {
          runs: inningsBalls.reduce((sum, b) => sum + b.runs, 0),
          wickets: inningsBalls.filter((b) => b.isWicket).length,
          overs: oversFromBalls(inningsBalls.filter((b) => b.legal).length),
        },
        batters: aggregateBatting(inningsBalls, match.home_team, match.away_team),
        bowlers: aggregateBowling(inningsBalls, match.home_team, match.away_team),
        fours: inningsBalls.filter((b) => b.batRuns === 4).length,
        sixes: inningsBalls.filter((b) => b.batRuns === 6).length,
        fallback,
      };
      const messages: LLMMessage[] = [
        {
          role: 'system',
          content:
            'You write a short cricket innings summary from a JSON fact sheet. Use ONLY facts in the JSON. ' +
            'Never invent a number, player, record or outside fact. Return ONLY valid JSON with shape ' +
            '{"summary":"two short sentences","highlights":["one sentence","one sentence","one sentence"]}. ' +
            'Use exactly three highlights. Every number you write must appear in the fact sheet.',
        },
        { role: 'user', content: JSON.stringify(inningsFacts) },
      ];
      try {
        const raw = await this.llm.complete(messages, { maxTokens: 260, temperature: 0.3 });
        const parsed = parseJsonLoose(raw) as { summary?: unknown; highlights?: unknown } | null;
        const summary = typeof parsed?.summary === 'string' ? oneLine(parsed.summary, 360) : '';
        const highlights = Array.isArray(parsed?.highlights)
          ? parsed!.highlights
            .filter((h): h is string => typeof h === 'string')
            // The page adds its own numbers, so drop list markers the model may add.
            .map((h) => oneLine(h, 180).replace(/^\s*\d+[.)]\s*/, ''))
            .filter((h) => h.length > 0)
            .slice(0, 3)
          : [];
        if (!summary || highlights.length !== 3) return;
        if (!numbersAreGrounded(`${summary} ${highlights.join(' ')}`, inningsFacts)) {
          console.warn('[ai] summary rejected: a number was not grounded in stored facts');
          return;
        }
        const upgraded: SummaryRecord = {
          ...fallback,
          summary,
          highlights,
          source: 'llm',
          createdAt: new Date().toISOString(),
        };
        await store.upsertSummary(upgraded);
        hub.publish({ type: 'summary', ...upgraded });
      } catch (err) {
        console.warn('[ai] summary upgrade skipped:', err instanceof Error ? err.message : err);
      }
    });
  }

  /** Rule filter runs first for instant blocks. The LLM adds judgement for subtle abuse. */
  async moderate(text: string): Promise<ModerationResult> {
    for (const pattern of ABUSE_PATTERNS) {
      if (pattern.test(text)) {
        return { blocked: true, reason: 'Abusive language is not allowed in fan chat.', source: 'rules' };
      }
    }
    if (!this.llm.enabled) return { blocked: false, reason: '', source: 'rules' };

    const messages: LLMMessage[] = [
      {
        role: 'system',
        content:
          'You moderate live cricket fan chat for a family audience. Block abuse, harassment, hate speech, threats, sexual content and spam. ' +
          'Do NOT block normal excitement, strong opinions about teams or players, or cricket banter such as "India will destroy Australia". ' +
          'Return ONLY JSON: {"blocked":true|false,"reason":"short reason"}.',
      },
      { role: 'user', content: text },
    ];
    try {
      const raw = await this.llm.complete(messages, { maxTokens: 80, temperature: 0, timeoutMs: 3500 });
      const parsed = parseJsonLoose(raw) as { blocked?: unknown; reason?: unknown } | null;
      if (typeof parsed?.blocked === 'boolean') {
        return {
          blocked: parsed.blocked,
          reason: typeof parsed.reason === 'string' ? parsed.reason : parsed.blocked ? 'Message blocked by AI moderation.' : '',
          source: 'llm',
        };
      }
      return { blocked: false, reason: '', source: 'llm' };
    } catch (err) {
      console.warn('[ai] moderation fallback used:', err instanceof Error ? err.message : err);
      return { blocked: false, reason: '', source: 'rules' };
    }
  }

  async answer(question: string, facts: Facts): Promise<AskResult> {
    const direct = directAnswer(question, facts);
    if (direct) return { answer: direct, source: direct === REFUSAL ? 'refusal' : 'data' };
    if (!this.llm.enabled) return { answer: REFUSAL, source: 'refusal' };

    const messages: LLMMessage[] = [
      {
        role: 'system',
        content:
          'You are "Ask the Match" for Krikbuzz Live. Answer the question using ONLY the FACTS JSON. ' +
          'Do not use outside knowledge. Do not guess. If the answer is not in FACTS, reply exactly: ' + REFUSAL + ' ' +
          'Never state a number that is not in FACTS. Keep the answer under 55 words, in simple English. ' +
          'You may do simple arithmetic on numbers in FACTS only when the result is directly about this match.',
      },
      { role: 'user', content: `FACTS JSON:\n${JSON.stringify(facts)}\n\nQUESTION: ${question}` },
    ];
    try {
      const raw = await this.llm.complete(messages, { maxTokens: 150, temperature: 0, timeoutMs: 5000 });
      const answer = oneLine(raw, 500);
      if (!answer) return { answer: REFUSAL, source: 'refusal' };
      if (answer.includes(REFUSAL) || !numbersAreGrounded(answer, facts)) {
        if (answer.includes(REFUSAL)) return { answer: REFUSAL, source: 'refusal' };
        console.warn('[ai] ask answer rejected: ungrounded number');
        return { answer: REFUSAL, source: 'refusal' };
      }
      return { answer, source: 'llm' };
    } catch (err) {
      console.warn('[ai] ask fallback used:', err instanceof Error ? err.message : err);
      return { answer: REFUSAL, source: 'refusal' };
    }
  }

  /** Writes a short generated text, but keeps the instant text if any number is not grounded. */
  private async groundedWrite(
    instant: string,
    facts: unknown,
    systemPrompt: string,
  ): Promise<{ text: string; source: 'data' | 'llm' }> {
    if (!this.llm.enabled) return { text: instant, source: 'data' };
    const messages: LLMMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(facts) },
    ];
    try {
      const raw = await this.llm.complete(messages, { maxTokens: 180, temperature: 0.3, timeoutMs: 5000 });
      const text = oneLine(raw, 520);
      if (!text || !numbersAreGrounded(text, facts)) {
        if (text) console.warn('[ai] generated text rejected: a number was not grounded in facts');
        return { text: instant, source: 'data' };
      }
      return { text, source: 'llm' };
    } catch (err) {
      console.warn('[ai] generated text fallback used:', err instanceof Error ? err.message : err);
      return { text: instant, source: 'data' };
    }
  }

  preview(instant: string, facts: unknown): Promise<{ text: string; source: 'data' | 'llm' }> {
    return this.groundedWrite(
      instant,
      facts,
      'Write a short preview for an upcoming cricket match for Krikbuzz Live. Use ONLY the facts in the JSON. ' +
      'Do not invent numbers, players, records, results, or outside facts. Every number must already appear in the JSON. ' +
      'Keep it under 55 words, in simple English. Return plain text with no quotes or emojis.',
    );
  }

  recap(instant: string, facts: unknown): Promise<{ text: string; source: 'data' | 'llm' }> {
    return this.groundedWrite(
      instant,
      facts,
      'Write a short recap for a finished cricket match for Krikbuzz Live. Use ONLY the facts in the JSON. ' +
      'Do not invent numbers, players, records, results, or outside facts. Every number must already appear in the JSON. ' +
      'Keep it under 55 words, in simple English. Return plain text with no quotes or emojis.',
    );
  }
}
