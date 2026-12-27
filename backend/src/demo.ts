import type { MatchSquads } from '../../shared/types';
import { getMatchSquads, squadNames } from './squadsData';

export interface DemoMatchSeed {
  id: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  format: string;
  maxOvers: number;
  seriesId: string;
  seriesName: string;
  /** Warm-up deliveries saved at startup so each match opens at a different stage. */
  startBalls?: number;
  homePlayers: string[];
  awayPlayers: string[];
}

export interface SeriesSeed {
  id: string;
  name: string;
  format: string;
}

export const SERIES: SeriesSeed[] = [
  { id: 'world-series', name: 'Krikbuzz T10 World Series', format: 'Krikbuzz T10' },
  { id: 'champions-cup', name: 'Krikbuzz T20 Champions Cup', format: 'Krikbuzz T20' },
  { id: 'odi-cup', name: 'Krikbuzz ODI Cup', format: 'Krikbuzz ODI' },
  { id: 'test-championship', name: 'Krikbuzz Test Championship', format: 'Krikbuzz Test' },
];

export const DEMO_MATCH_ID = 'demo';

export const DEMO_MATCH: DemoMatchSeed = {
  id: DEMO_MATCH_ID,
  title: 'India vs Australia · Live Demo',
  homeTeam: 'India',
  awayTeam: 'Australia',
  venue: 'Wankhede Stadium, Mumbai',
  format: 'Krikbuzz T10',
  maxOvers: 10,
  seriesId: 'world-series',
  seriesName: 'Krikbuzz T10 World Series',
  homePlayers: squadNames('India'),
  awayPlayers: squadNames('Australia'),
};

export const ENGLAND_SOUTH_AFRICA_MATCH: DemoMatchSeed = {
  id: 'eng-sa',
  title: 'England vs South Africa · Live Demo',
  homeTeam: 'England',
  awayTeam: 'South Africa',
  venue: 'Edgbaston, Birmingham',
  format: 'Krikbuzz T20',
  maxOvers: 20,
  seriesId: 'champions-cup',
  seriesName: 'Krikbuzz T20 Champions Cup',
  startBalls: 22,
  homePlayers: squadNames('England'),
  awayPlayers: squadNames('South Africa'),
};

export const PAKISTAN_NEW_ZEALAND_MATCH: DemoMatchSeed = {
  id: 'pak-nz',
  title: 'Pakistan vs New Zealand · Live Demo',
  homeTeam: 'Pakistan',
  awayTeam: 'New Zealand',
  venue: 'Gaddafi Stadium, Lahore',
  format: 'Krikbuzz ODI',
  maxOvers: 50,
  seriesId: 'odi-cup',
  seriesName: 'Krikbuzz ODI Cup',
  startBalls: 78,
  homePlayers: squadNames('Pakistan'),
  awayPlayers: squadNames('New Zealand'),
};

export const SRI_LANKA_WEST_INDIES_MATCH: DemoMatchSeed = {
  id: 'sl-wi',
  title: 'Sri Lanka vs West Indies · Live Demo',
  homeTeam: 'Sri Lanka',
  awayTeam: 'West Indies',
  venue: 'R. Premadasa Stadium, Colombo',
  format: 'Krikbuzz T20',
  maxOvers: 20,
  seriesId: 'champions-cup',
  seriesName: 'Krikbuzz T20 Champions Cup',
  startBalls: 104,
  homePlayers: squadNames('Sri Lanka'),
  awayPlayers: squadNames('West Indies'),
};

/** The demo match is first, so it stays the default match on load. */
export const MATCH_SEEDS: DemoMatchSeed[] = [
  DEMO_MATCH,
  ENGLAND_SOUTH_AFRICA_MATCH,
  PAKISTAN_NEW_ZEALAND_MATCH,
  SRI_LANKA_WEST_INDIES_MATCH,
];

/** Builds a real calendar date and time a few days from today for an upcoming fixture. */
function daysFromToday(daysAhead: number, hour: number, minute: number): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, hour, minute, 0, 0).toISOString();
}

function fixture(
  id: string,
  homeTeam: string,
  awayTeam: string,
  venue: string,
  seriesId: string,
  stage: string,
  daysAhead: number,
  hour: number,
  minute: number,
): UpcomingFixtureSeed {
  const series = SERIES.find((item) => item.id === seriesId)!;
  return {
    id,
    title: `${homeTeam} vs ${awayTeam}`,
    homeTeam,
    awayTeam,
    venue,
    format: series.format,
    seriesId,
    seriesName: series.name,
    stage,
    startsAt: daysFromToday(daysAhead, hour, minute),
    squads: getMatchSquads(homeTeam, awayTeam),
  };
}

export interface UpcomingFixtureSeed {
  id: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  format: string;
  seriesId: string;
  seriesName: string;
  stage: string;
  startsAt: string;
  squads: MatchSquads | null;
}

/** Real dated fixtures shown on Upcoming, Schedule and Series. They are not simulated. */
export const UPCOMING_FIXTURES: UpcomingFixtureSeed[] = [
  fixture('up-ind-eng', 'India', 'England', 'Wankhede Stadium, Mumbai', 'world-series', 'League stage', 1, 19, 30),
  fixture('up-aus-sa', 'Australia', 'South Africa', 'Melbourne Cricket Ground, Melbourne', 'world-series', 'League stage', 2, 15, 0),
  fixture('up-wi-nz', 'West Indies', 'New Zealand', 'Kensington Oval, Bridgetown', 'champions-cup', 'League stage', 3, 19, 30),
  fixture('up-nz-sl', 'New Zealand', 'Sri Lanka', 'Eden Park, Auckland', 'world-series', 'League stage', 4, 19, 30),
  fixture('up-sa-pak', 'South Africa', 'Pakistan', 'Newlands, Cape Town', 'champions-cup', 'League stage', 5, 15, 0),
  fixture('up-ind-pak', 'India', 'Pakistan', 'Dubai International Stadium, Dubai', 'world-series', 'League stage', 6, 19, 30),
  fixture('up-sl-pak', 'Sri Lanka', 'Pakistan', 'R. Premadasa Stadium, Colombo', 'champions-cup', 'League stage', 7, 19, 30),
  fixture('up-eng-aus', 'England', 'Australia', "Lord's, London", 'world-series', 'League stage', 8, 15, 0),
  fixture('up-wi-sa', 'West Indies', 'South Africa', 'Sabina Park, Kingston', 'champions-cup', 'League stage', 9, 15, 0),
  fixture('up-ind-sa-odi', 'India', 'South Africa', 'Eden Gardens, Kolkata', 'odi-cup', 'League stage', 10, 15, 0),
  fixture('up-aus-pak-odi', 'Australia', 'Pakistan', 'Adelaide Oval, Adelaide', 'odi-cup', 'League stage', 11, 15, 0),
  fixture('up-eng-nz-odi', 'England', 'New Zealand', 'The Oval, London', 'odi-cup', 'League stage', 12, 15, 0),
  fixture('up-ind-eng-test', 'India', 'England', "Lord's, London", 'test-championship', 'Test 1 · Day 1', 13, 10, 0),
  fixture('up-aus-sa-test', 'Australia', 'South Africa', 'The Gabba, Brisbane', 'test-championship', 'Test 1 · Day 1', 14, 10, 0),
];
