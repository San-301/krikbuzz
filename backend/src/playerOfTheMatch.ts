import type { PlayerOfTheMatch, ScorecardData } from '../../shared/types';
import { oversFromBalls } from '../../shared/scoring';

interface Tally {
  name: string;
  team: string;
  runs: number;
  balls: number;
  wickets: number;
  conceded: number;
  ballsBowled: number;
}

/** Picks the best performer from the stored scorecard. Batting and bowling both count. */
export function pickPlayerOfTheMatch(scorecard: ScorecardData, winnerTeam: string | null): PlayerOfTheMatch | null {
  const tally = new Map<string, Tally>();
  const get = (name: string, team: string): Tally => {
    const key = `${team}|${name}`;
    let row = tally.get(key);
    if (!row) {
      row = { name, team, runs: 0, balls: 0, wickets: 0, conceded: 0, ballsBowled: 0 };
      tally.set(key, row);
    }
    return row;
  };

  for (const innings of scorecard.innings) {
    for (const batter of innings.batters) {
      if (batter.runs === 0 && batter.balls === 0) continue;
      const row = get(batter.name, innings.battingTeam);
      row.runs += batter.runs;
      row.balls += batter.balls;
    }
    for (const bowler of innings.bowlers) {
      if (bowler.balls === 0) continue;
      const row = get(bowler.name, innings.bowlingTeam);
      row.wickets += bowler.wickets;
      row.conceded += bowler.runs;
      row.ballsBowled += bowler.balls;
    }
  }

  const played = [...tally.values()].filter((row) => row.runs > 0 || row.wickets > 0);
  if (played.length === 0) return null;
  const winners = winnerTeam ? played.filter((row) => row.team === winnerTeam) : [];
  const pool = winners.length > 0 ? winners : played;
  const impact = (row: Tally) => row.runs + row.wickets * 25;
  pool.sort(
    (a, b) =>
      impact(b) - impact(a) ||
      b.runs - a.runs ||
      b.wickets - a.wickets ||
      a.name.localeCompare(b.name),
  );
  const best = pool[0];

  const parts: string[] = [];
  if (best.runs > 0) parts.push(`${best.runs} run${best.runs === 1 ? '' : 's'} from ${best.balls} ball${best.balls === 1 ? '' : 's'}`);
  if (best.wickets > 0) {
    parts.push(`${best.wickets}/${best.conceded} in ${oversFromBalls(best.ballsBowled)} over${best.ballsBowled === 6 ? '' : 's'}`);
  }
  return { name: best.name, team: best.team, summary: parts.join(' and ') };
}
