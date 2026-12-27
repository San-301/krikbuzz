import type { ResultRecord, ScorecardData, UpcomingFixture } from '../../shared/types';

export interface PreviewFacts {
  fixture: {
    homeTeam: string;
    awayTeam: string;
    venue: string;
    format: string;
    seriesName: string;
    stage: string;
    startsAt: string;
  };
  recentMatches: number;
  homeWins: number;
  awayWins: number;
  recent: Array<{ teams: string; winner: string | null; result: string; endedAt: string }>;
}

/** Preview facts come only from the fixture and stored finished matches. */
export function buildFixturePreview(fixture: UpcomingFixture, results: ResultRecord[]): { facts: PreviewFacts; instant: string } {
  const teams = [fixture.homeTeam, fixture.awayTeam];
  const involving = results
    .filter((record) => teams.includes(record.homeTeam) || teams.includes(record.awayTeam))
    .slice(0, 5);
  let homeWins = 0;
  let awayWins = 0;
  for (const record of involving) {
    if (record.result.winnerTeam === fixture.homeTeam) homeWins += 1;
    if (record.result.winnerTeam === fixture.awayTeam) awayWins += 1;
  }
  const facts: PreviewFacts = {
    fixture: {
      homeTeam: fixture.homeTeam,
      awayTeam: fixture.awayTeam,
      venue: fixture.venue,
      format: fixture.format,
      seriesName: fixture.seriesName,
      stage: fixture.stage,
      startsAt: fixture.startsAt,
    },
    recentMatches: involving.length,
    homeWins,
    awayWins,
    recent: involving.map((record) => ({
      teams: `${record.homeTeam} vs ${record.awayTeam}`,
      winner: record.result.winnerTeam,
      result: record.result.text,
      endedAt: record.endedAt,
    })),
  };
  const base = `${fixture.homeTeam} play ${fixture.awayTeam} in the ${fixture.seriesName} at ${fixture.venue}. It is a ${fixture.format} ${fixture.stage} match.`;
  const form = involving.length === 0
    ? 'No finished matches involving either team are stored yet, so there is no recent form to report.'
    : `In the last ${involving.length} stored result${involving.length === 1 ? '' : 's'} involving these teams, ${fixture.homeTeam} have ${homeWins} win${homeWins === 1 ? '' : 's'} and ${fixture.awayTeam} have ${awayWins} win${awayWins === 1 ? '' : 's'}.`;
  return { facts, instant: `${base} ${form}` };
}

export interface RecapFacts {
  match: {
    homeTeam: string;
    awayTeam: string;
    venue: string;
    format: string;
    seriesName: string;
  };
  result: ResultRecord['result'];
  innings: Array<{
    battingTeam: string;
    runs: number;
    wickets: number;
    overs: string;
    topScorer: string | null;
    topScorerRuns: number;
  }>;
}

/** Recap facts come only from the stored result and its stored deliveries. */
export function buildResultRecap(record: ResultRecord, scorecard: ScorecardData): { facts: RecapFacts; instant: string } {
  const innings = scorecard.innings.map((item) => {
    const top = [...item.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    return {
      battingTeam: item.battingTeam,
      runs: item.runs,
      wickets: item.wickets,
      overs: item.overs,
      topScorer: top && top.runs > 0 ? top.name : null,
      topScorerRuns: top ? top.runs : 0,
    };
  });
  const facts: RecapFacts = {
    match: {
      homeTeam: record.homeTeam,
      awayTeam: record.awayTeam,
      venue: record.venue,
      format: record.format,
      seriesName: record.seriesName,
    },
    result: record.result,
    innings,
  };
  const parts = [`${record.result.text}`, `Venue: ${record.venue}.`];
  for (const item of innings) {
    const line = `${item.battingTeam} made ${item.runs}/${item.wickets} from ${item.overs} overs.`;
    parts.push(item.topScorer ? `${line} ${item.topScorer} top-scored with ${item.topScorerRuns} runs.` : line);
  }
  return { facts, instant: parts.join(' ') };
}
