import type {
  BallEvent,
  FallOfWicket,
  InningsScorecard,
  OverSummary,
  ScorecardBatter,
  ScorecardData,
} from '../../shared/types';
import { oversFromBalls } from '../../shared/scoring';
import { aggregateBowling } from './ai';

function extraShort(extra: string | null): string {
  if (extra === 'wide') return 'wd';
  if (extra === 'no-ball') return 'nb';
  if (extra === 'bye') return 'b';
  if (extra === 'leg-bye') return 'lb';
  return '';
}

export interface ScorecardInput {
  matchId: string;
  cycle: number;
  phase: 'live' | 'finished';
  homeTeam: string;
  awayTeam: string;
  homePlayers: string[];
  awayPlayers: string[];
  balls: BallEvent[];
}

/** Builds a full scorecard for one match cycle from the stored deliveries only. */
export function buildScorecard(input: ScorecardInput): ScorecardData {
  const { balls, homeTeam, awayTeam } = input;
  const inningsNumbers = [1, 2].filter((n) => balls.some((b) => b.innings === n));
  const innings: InningsScorecard[] = inningsNumbers.map((n) => {
    const inningsBalls = balls.filter((b) => b.innings === n);
    const battingTeam = n === 1 ? homeTeam : awayTeam;
    const bowlingTeam = n === 1 ? awayTeam : homeTeam;
    const players = n === 1 ? input.homePlayers : input.awayPlayers;

    interface BattingLine {
      name: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      out: boolean;
      dismissal: string;
    }
    const order: string[] = [];
    const lines = new Map<string, BattingLine>();
    const addBatter = (name: string) => {
      if (!lines.has(name)) {
        lines.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: 'not out' });
      }
      if (!order.includes(name)) order.push(name);
    };
    for (const ball of inningsBalls) {
      addBatter(ball.batter);
      addBatter(ball.nonStriker);
      const line = lines.get(ball.batter)!;
      line.runs += ball.batRuns;
      if (ball.extra !== 'wide') line.balls += 1;
      if (ball.batRuns === 4) line.fours += 1;
      if (ball.batRuns === 6) line.sixes += 1;
      if (ball.isWicket) {
        const dismissed = ball.dismissedBatter || ball.batter;
        addBatter(dismissed);
        const target = lines.get(dismissed)!;
        target.out = true;
        target.dismissal = `${ball.wicketType || 'out'} · ${ball.bowler}`;
      }
    }
    // Keep the team's batting order for players who came to the crease.
    const batters: ScorecardBatter[] = [];
    for (const name of players) {
      if (lines.has(name)) batters.push(toScorecardBatter(lines.get(name)!, battingTeam));
    }
    for (const name of order) {
      if (!players.includes(name)) batters.push(toScorecardBatter(lines.get(name)!, battingTeam));
    }
    const didNotBat = players.filter((name) => !lines.has(name));

    const fallOfWickets: FallOfWicket[] = [];
    let wicketCount = 0;
    for (const ball of inningsBalls) {
      if (!ball.isWicket) continue;
      wicketCount += 1;
      fallOfWickets.push({
        wicket: wicketCount,
        runs: ball.scoreAfter.runs,
        over: `${ball.over}.${ball.ball}${extraShort(ball.extra)}`,
        batter: ball.dismissedBatter || ball.batter,
      });
    }

    const bowlers = aggregateBowling(inningsBalls, homeTeam, awayTeam).map((b) => ({
      name: b.name,
      team: b.team,
      overs: b.overs,
      balls: b.balls,
      runs: b.runs,
      wickets: b.wickets,
      economy: b.economy,
    }));

    const runs = inningsBalls.reduce((sum, b) => sum + b.runs, 0);
    const wickets = inningsBalls.filter((b) => b.isWicket).length;
    const legalBalls = inningsBalls.filter((b) => b.legal).length;

    return {
      innings: n,
      battingTeam,
      bowlingTeam,
      runs,
      wickets,
      overs: oversFromBalls(legalBalls),
      legalBalls,
      runRate: legalBalls > 0 ? Math.round(((runs * 6) / legalBalls) * 100) / 100 : 0,
      extras: inningsBalls.reduce((sum, b) => sum + b.extraRuns, 0),
      wides: inningsBalls.filter((b) => b.extra === 'wide').length,
      noBalls: inningsBalls.filter((b) => b.extra === 'no-ball').length,
      byes: inningsBalls.filter((b) => b.extra === 'bye').reduce((sum, b) => sum + b.extraRuns, 0),
      legByes: inningsBalls.filter((b) => b.extra === 'leg-bye').reduce((sum, b) => sum + b.extraRuns, 0),
      batters,
      didNotBat,
      bowlers,
      fallOfWickets,
    };
  });

  const overMap = new Map<string, OverSummary>();
  for (const ball of balls) {
    const key = `${ball.innings}:${ball.over}`;
    const entry = overMap.get(key) || { innings: ball.innings, over: ball.over, runs: 0, wickets: 0 };
    entry.runs += ball.runs;
    if (ball.isWicket) entry.wickets += 1;
    overMap.set(key, entry);
  }
  const overSummaries = [...overMap.values()].sort((a, b) => a.innings - b.innings || a.over - b.over);

  return {
    matchId: input.matchId,
    cycle: input.cycle,
    phase: input.phase,
    innings,
    overSummaries,
  };
}

function toScorecardBatter(line: {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal: string;
}, team: string): ScorecardBatter {
  return {
    name: line.name,
    team,
    runs: line.runs,
    balls: line.balls,
    fours: line.fours,
    sixes: line.sixes,
    strikeRate: line.balls > 0 ? Math.round((line.runs / line.balls) * 10000) / 100 : 0,
    out: line.out,
    dismissal: line.dismissal,
  };
}
