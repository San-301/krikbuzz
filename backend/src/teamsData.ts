import type {
  PlayerGender,
  PlayerProfile,
  RankingFormat,
  TeamCategory,
  TeamDetail,
  TeamRoleGroup,
  TeamSquadGroup,
  TeamSquadPlayer,
  TeamStatsFormat,
  TeamStatRow,
  TeamSupportStaff,
  TeamSummary,
} from '../../shared/types';
import { listPlayerProfiles } from './cricketData';
import { staffFor, staffImagePath } from './staffData';
import { EXTRA_SQUADS } from './squadSeeds';
import { playerSlug, TEAM_XI } from './teamXi';

/**
 * Curated team snapshot for the competition demo.
 * Squads, captains, coaches and career tables are sample data, not a live feed.
 */
export const TEAMS_UPDATED = 'Curated demo snapshot · December 2026';

interface TeamDef {
  id: string;
  name: string;
  shortName: string;
  code: string;
  category: TeamCategory;
  gender: PlayerGender;
  format: string;
  bio: string;
  captain: string;
  coach: string;
  founded: string;
  homeVenues: string[];
}

const TEAM_DEFS: TeamDef[] = [
  // ---------- Men's Test teams ----------
  {
    id: 'india',
    name: 'India',
    shortName: 'IND',
    code: 'IN',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'One of the strongest all-format sides in world cricket, with a deep batting line-up and a fast-bowling attack for every surface.',
    captain: 'Rohit Sharma',
    coach: 'Gautam Gambhir',
    founded: 'First Test: 1932',
    homeVenues: ['Wankhede Stadium, Mumbai', 'Eden Gardens, Kolkata', 'M. Chinnaswamy Stadium, Bengaluru'],
  },
  {
    id: 'australia',
    name: 'Australia',
    shortName: 'AUS',
    code: 'AU',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'A six-time ODI World Cup winner and the most successful Test side in history. Strong at home with pace and top-order power.',
    captain: 'Pat Cummins',
    coach: 'Andrew McDonald',
    founded: 'First Test: 1877',
    homeVenues: ['Melbourne Cricket Ground, Melbourne', 'The Gabba, Brisbane', 'Adelaide Oval, Adelaide'],
  },
  {
    id: 'england',
    name: 'England',
    shortName: 'ENG',
    code: 'GB-ENG',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'The home of cricket and a bold, attacking Test side. England play a fast-scoring brand of white-ball cricket too.',
    captain: 'Ben Stokes',
    coach: 'Brendon McCullum',
    founded: 'First Test: 1877',
    homeVenues: ["Lord's, London", 'Edgbaston, Birmingham', 'The Oval, London'],
  },
  {
    id: 'pakistan',
    name: 'Pakistan',
    shortName: 'PAK',
    code: 'PK',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'A side with a rich fast-bowling history and match-winners at the top of the order. Strong in T20 cricket.',
    captain: 'Babar Azam',
    coach: 'Aaqib Javed',
    founded: 'First Test: 1952',
    homeVenues: ['Gaddafi Stadium, Lahore', 'National Stadium, Karachi', 'Rawalpindi Cricket Stadium, Rawalpindi'],
  },
  {
    id: 'south-africa',
    name: 'South Africa',
    shortName: 'SA',
    code: 'ZA',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'A powerful pace attack and a balanced batting order make South Africa a tough side on home pitches.',
    captain: 'Temba Bavuma',
    coach: 'Shukri Conrad',
    founded: 'First Test: 1889',
    homeVenues: ['Newlands, Cape Town', 'The Wanderers, Johannesburg', 'Kingsmead, Durban'],
  },
  {
    id: 'new-zealand',
    name: 'New Zealand',
    shortName: 'NZ',
    code: 'NZ',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'A calm, well-drilled side that plays well as a unit. New Zealand are hard to beat at home in any format.',
    captain: 'Kane Williamson',
    coach: 'Rob Walter',
    founded: 'First Test: 1930',
    homeVenues: ['Eden Park, Auckland', 'Basin Reserve, Wellington', 'Hagley Oval, Christchurch'],
  },
  {
    id: 'sri-lanka',
    name: 'Sri Lanka',
    shortName: 'SL',
    code: 'LK',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'Skilful spin bowling and quick top-order batting. Sri Lanka are strong on home pitches that help spin.',
    captain: 'Charith Asalanka',
    coach: 'Sanath Jayasuriya',
    founded: 'First Test: 1982',
    homeVenues: ['R. Premadasa Stadium, Colombo', 'Galle International Stadium, Galle', 'Pallekele Stadium, Kandy'],
  },
  {
    id: 'west-indies',
    name: 'West Indies',
    shortName: 'WI',
    code: 'WI',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'Two-time T20 World Cup winners with a long line of powerful hitters and fast bowlers.',
    captain: 'Shai Hope',
    coach: 'Daren Sammy',
    founded: 'First Test: 1928',
    homeVenues: ['Kensington Oval, Bridgetown', 'Sabina Park, Kingston', 'Queen’s Park Oval, Port of Spain'],
  },
  {
    id: 'bangladesh',
    name: 'Bangladesh',
    shortName: 'BAN',
    code: 'BD',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'A side that keeps improving, with spin-friendly home pitches and a growing fast-bowling unit.',
    captain: 'Najmul Hossain Shanto',
    coach: 'Phil Simmons',
    founded: 'First Test: 2000',
    homeVenues: ['Sher-e-Bangla Stadium, Dhaka', 'Zahur Ahmed Chowdhury Stadium, Chattogram', 'Sylhet International Stadium, Sylhet'],
  },
  {
    id: 'afghanistan',
    name: 'Afghanistan',
    shortName: 'AFG',
    code: 'AF',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'One of the fastest-rising teams in world cricket, built on world-class spin bowlers and fearless batting.',
    captain: 'Hashmatullah Shahidi',
    coach: 'Jonathan Trott',
    founded: 'First Test: 2018',
    homeVenues: ['Kabul International Stadium, Kabul', 'Greater Noida Ground, Noida'],
  },
  {
    id: 'ireland',
    name: 'Ireland',
    shortName: 'IRE',
    code: 'IE',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'An ambitious Associate side that became a full Test nation in 2018 and keeps pushing for big upsets.',
    captain: 'Paul Stirling',
    coach: 'Heinrich Malan',
    founded: 'First Test: 2018',
    homeVenues: ['Malahide Cricket Club, Dublin', 'Clontarf Cricket Club, Dublin'],
  },
  {
    id: 'zimbabwe',
    name: 'Zimbabwe',
    shortName: 'ZIM',
    code: 'ZW',
    category: 'test',
    gender: 'men',
    format: 'Test · ODI · T20I',
    bio: 'A young side full of spirited performances, with useful all-rounders and fast bowlers.',
    captain: 'Craig Ervine',
    coach: 'Justin Sammons',
    founded: 'First Test: 1992',
    homeVenues: ['Harare Sports Club, Harare', 'Queens Sports Club, Bulawayo'],
  },

  // ---------- Men's Associate teams ----------
  {
    id: 'nepal',
    name: 'Nepal',
    shortName: 'NEP',
    code: 'NP',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A young Associate side with a strong following at home. Known for big T20 wins against higher-ranked teams.',
    captain: 'Rohit Paudel',
    coach: 'Monty Desai',
    founded: 'ODI status: 2018',
    homeVenues: ['Tribhuvan University Ground, Kirtipur', 'Mulpani Cricket Ground, Kathmandu'],
  },
  {
    id: 'netherlands',
    name: 'Netherlands',
    shortName: 'NED',
    code: 'NL',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A well-organised Associate team that has beaten top sides at World Cups, with several county-level players.',
    captain: 'Scott Edwards',
    coach: 'Ryan Cook',
    founded: 'ODI status: 2006',
    homeVenues: ['VRA Amstelveen, Amstelveen', 'Sportpark Het Schootsveld, Deventer'],
  },
  {
    id: 'scotland',
    name: 'Scotland',
    shortName: 'SCO',
    code: 'GB-SCT',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A consistent top Associate side with a competitive batting unit and reliable spin options.',
    captain: 'Richie Berrington',
    coach: 'Doug Watson',
    founded: 'ODI status: 2006',
    homeVenues: ['The Grange, Edinburgh', 'Titwood, Glasgow'],
  },
  {
    id: 'uae',
    name: 'United Arab Emirates',
    shortName: 'UAE',
    code: 'AE',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A fast-improving side with a strong T20 batting line-up and plenty of games at home in Dubai and Sharjah.',
    captain: 'Muhammad Waseem',
    coach: 'Lalchand Rajput',
    founded: 'ODI status: 2014',
    homeVenues: ['Dubai International Stadium, Dubai', 'Sharjah Cricket Stadium, Sharjah'],
  },
  {
    id: 'oman',
    name: 'Oman',
    shortName: 'OMA',
    code: 'OM',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A settled Associate side with experienced all-rounders and good knowledge of slow pitches.',
    captain: 'Aqib Ilyas',
    coach: 'Duleep Mendis',
    founded: 'ODI status: 2019',
    homeVenues: ['Al Amerat Cricket Ground, Muscat'],
  },
  {
    id: 'namibia',
    name: 'Namibia',
    shortName: 'NAM',
    code: 'NA',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A strong African Associate side that reached the T20 World Cup and plays an attacking brand of cricket.',
    captain: 'Gerhard Erasmus',
    coach: 'Pierre de Bruyn',
    founded: 'ODI status: 2019',
    homeVenues: ['Wanderers Cricket Ground, Windhoek', 'Affies Park, Windhoek'],
  },
  {
    id: 'uganda',
    name: 'Uganda',
    shortName: 'UGA',
    code: 'UG',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A rising African side that qualified for its first T20 World Cup and keeps building a young squad.',
    captain: 'Riazat Ali Shah',
    coach: 'Abhay Sharma',
    founded: 'ODI status: 2023',
    homeVenues: ['Lugogo Cricket Oval, Kampala', 'Entebbe Cricket Oval, Entebbe'],
  },
  {
    id: 'usa',
    name: 'United States',
    shortName: 'USA',
    code: 'US',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A growing cricket nation that co-hosted the 2024 T20 World Cup and beat Pakistan on home soil.',
    captain: 'Monank Patel',
    coach: 'Stuart Law',
    founded: 'ODI status: 2023',
    homeVenues: ['Grand Prairie Stadium, Texas', 'Central Broward Park, Florida'],
  },
  {
    id: 'canada',
    name: 'Canada',
    shortName: 'CAN',
    code: 'CA',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'An Associate side on the rise, back at the T20 World Cup with a mix of experienced and young players.',
    captain: 'Nicholas Kirton',
    coach: 'Kieron Pollard',
    founded: 'ODI status: 2006',
    homeVenues: ['Brampton Cricket Ground, Ontario', 'Sunnybrook Park, Toronto'],
  },
  {
    id: 'papua-new-guinea',
    name: 'Papua New Guinea',
    shortName: 'PNG',
    code: 'PG',
    category: 'associate',
    gender: 'men',
    format: 'ODI · T20I',
    bio: 'A physical, hard-hitting team with big support at home. PNG won the 2023 T20 World Cup East Asia-Pacific qualifier.',
    captain: 'Assad Vala',
    coach: 'Tatenda Taibu',
    founded: 'ODI status: 2014',
    homeVenues: ['Amini Park, Port Moresby'],
  },

  // ---------- Women's teams ----------
  {
    id: 'india-women',
    name: 'India Women',
    shortName: 'IND',
    code: 'IN',
    category: 'women',
    gender: 'women',
    format: 'ODI · T20I',
    bio: 'A world-class women’s side with a strong top order, lively spin attack and one of the biggest followings in the game.',
    captain: 'Harmanpreet Kaur',
    coach: 'Amol Muzumdar',
    founded: 'First ODI: 1978',
    homeVenues: ['Wankhede Stadium, Mumbai', 'DY Patil Stadium, Navi Mumbai'],
  },
  {
    id: 'australia-women',
    name: 'Australia Women',
    shortName: 'AUS',
    code: 'AU',
    category: 'women',
    gender: 'women',
    format: 'ODI · T20I',
    bio: 'The most successful women’s team in history, with six T20 World Cup and seven ODI World Cup titles.',
    captain: 'Alyssa Healy',
    coach: 'Shelley Nitschke',
    founded: 'First ODI: 1973',
    homeVenues: ['Melbourne Cricket Ground, Melbourne', 'Adelaide Oval, Adelaide'],
  },
  {
    id: 'england-women',
    name: 'England Women',
    shortName: 'ENG',
    code: 'GB-ENG',
    category: 'women',
    gender: 'women',
    format: 'ODI · T20I',
    bio: 'A strong all-round side with one of the best spin bowlers in the world and a powerful middle order.',
    captain: 'Heather Knight',
    coach: 'Jon Lewis',
    founded: 'First ODI: 1973',
    homeVenues: ["Lord's, London", 'Edgbaston, Birmingham'],
  },
  {
    id: 'south-africa-women',
    name: 'South Africa Women',
    shortName: 'SA',
    code: 'ZA',
    category: 'women',
    gender: 'women',
    format: 'ODI · T20I',
    bio: 'A dangerous team at World Cups, led by a stylish opening batter and a strong pace all-rounder.',
    captain: 'Laura Wolvaardt',
    coach: 'Mandy Yachad',
    founded: 'First ODI: 1997',
    homeVenues: ['Newlands, Cape Town', 'Kingsmead, Durban'],
  },
  {
    id: 'new-zealand-women',
    name: 'New Zealand Women',
    shortName: 'NZ',
    code: 'NZ',
    category: 'women',
    gender: 'women',
    format: 'ODI · T20I',
    bio: 'A balanced side with experienced all-rounders and a proud record at home.',
    captain: 'Sophie Devine',
    coach: 'Ben Sawyer',
    founded: 'First ODI: 1973',
    homeVenues: ['Eden Park, Auckland', 'Basin Reserve, Wellington'],
  },
  {
    id: 'west-indies-women',
    name: 'West Indies Women',
    shortName: 'WI',
    code: 'WI',
    category: 'women',
    gender: 'women',
    format: 'ODI · T20I',
    bio: 'A side with match-winners at the top of the order and a strong record at home in the T20 format.',
    captain: 'Hayley Matthews',
    coach: 'Shane Deitz',
    founded: 'First ODI: 1979',
    homeVenues: ['Kensington Oval, Bridgetown', 'Sabina Park, Kingston'],
  },
];

const ROLE_GROUP_ORDER: TeamRoleGroup[] = ['Batters', 'Wicketkeepers', 'All-rounders', 'Bowlers'];
const STAT_FORMAT_ORDER: RankingFormat[] = ['Test', 'ODI', 'T20I'];

function roleGroup(role: string): TeamRoleGroup {
  const lower = role.toLowerCase();
  if (lower.includes('wicketkeeper')) return 'Wicketkeepers';
  if (lower.includes('allrounder') || lower.includes('all-rounder')) return 'All-rounders';
  if (lower.includes('bowler')) return 'Bowlers';
  return 'Batters';
}

/** Curated profiles belong to a team when the country name matches and the gender matches. */
function profilesFor(team: TeamDef): PlayerProfile[] {
  const country = team.gender === 'women' ? team.name.replace(/ Women$/, '') : team.name;
  return listPlayerProfiles().filter((player) => player.team === country && player.gender === team.gender);
}

function buildSquad(team: TeamDef, profiles: PlayerProfile[]): TeamSquadGroup[] {
  const seen = new Set<string>();
  const groups = new Map<TeamRoleGroup, TeamSquadPlayer[]>();
  const add = (name: string, role: string, profile: PlayerProfile | null) => {
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const group = roleGroup(role);
    const list = groups.get(group) ?? [];
    list.push({ name, role, playerId: profile?.id ?? null, image: profile?.image ?? `/players/${playerSlug(name)}.svg` });
    groups.set(group, list);
  };
  for (const profile of profiles) add(profile.name, profile.role, profile);
  for (const [name, role] of EXTRA_SQUADS[team.id] ?? []) add(name, role, null);
  return ROLE_GROUP_ORDER
    .map((role) => ({
      role,
      players: (groups.get(role) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((group) => group.players.length > 0);
}

function buildStats(profiles: PlayerProfile[]): TeamStatsFormat[] {
  const tables: TeamStatsFormat[] = [];
  for (const format of STAT_FORMAT_ORDER) {
    const batting: TeamStatRow[] = [];
    const bowling: TeamStatRow[] = [];
    for (const player of profiles) {
      const bat = player.battingCareer.find((row) => row.format === format);
      if (bat) {
        batting.push({
          playerId: player.id,
          name: player.name,
          image: player.image,
          matches: bat.matches,
          innings: bat.innings,
          runs: bat.runs,
          average: bat.average,
          strikeRate: bat.strikeRate,
          highest: bat.highest,
        });
      }
      const bowl = player.bowlingCareer.find((row) => row.format === format && row.wickets > 0);
      if (bowl) {
        bowling.push({
          playerId: player.id,
          name: player.name,
          image: player.image,
          matches: bowl.matches,
          innings: bowl.innings,
          wickets: bowl.wickets,
          average: bowl.average,
          economy: bowl.economy,
        });
      }
    }
    if (batting.length === 0 && bowling.length === 0) continue;
    batting.sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0) || a.name.localeCompare(b.name));
    bowling.sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || a.name.localeCompare(b.name));
    tables.push({ format, batting, bowling });
  }
  return tables;
}

interface BuiltTeam {
  summary: TeamSummary;
  detail: TeamDetail;
}

function buildLineup(
  team: TeamDef,
  squad: TeamSquadGroup[],
): { playingXI: TeamSquadPlayer[]; bench: TeamSquadPlayer[] } {
  const squadPlayers = squad.flatMap((group) => group.players);
  const xi = team.category === 'women' ? undefined : TEAM_XI[team.name];
  if (xi) {
    const byName = new Map(squadPlayers.map((player) => [player.name.toLowerCase(), player]));
    const used = new Set<string>();
    const playingXI = xi.players.map((item) => {
      const key = item.name.toLowerCase();
      used.add(key);
      const base = byName.get(key);
      return {
        ...(base ?? {
          name: item.name,
          role: item.role,
          playerId: null,
          image: `/players/${playerSlug(item.name)}.svg`,
        }),
        role: item.role,
        ...(item.captain ? { captain: true } : {}),
        ...(item.keeper ? { keeper: true } : {}),
      };
    });
    return {
      playingXI,
      bench: squadPlayers.filter((player) => !used.has(player.name.toLowerCase())),
    };
  }
  // Other teams use the first 11 squad members in role order as the demo XI.
  const xiCount = Math.min(11, squadPlayers.length);
  const keeperName = squadPlayers.slice(0, xiCount).find((player) => player.role.toLowerCase().includes('wicketkeeper'))?.name;
  const playingXI = squadPlayers.slice(0, xiCount).map((player) => ({
    ...player,
    ...(player.name === team.captain ? { captain: true } : {}),
    ...(player.name === keeperName ? { keeper: true } : {}),
  }));
  return { playingXI, bench: squadPlayers.slice(xiCount) };
}

function buildTeam(team: TeamDef): BuiltTeam {
  const profiles = profilesFor(team);
  const squad = buildSquad(team, profiles);
  const squadSize = squad.reduce((sum, group) => sum + group.players.length, 0);
  const { playingXI, bench } = buildLineup(team, squad);
  const supportStaff: TeamSupportStaff[] = staffFor(team.id).map((member) => ({
    name: member.name,
    role: member.role,
    image: staffImagePath(team.id, member.name),
  }));
  const summary: TeamSummary = {
    id: team.id,
    name: team.name,
    shortName: team.shortName,
    code: team.code,
    category: team.category,
    gender: team.gender,
    format: team.format,
    squadSize,
  };
  const detail: TeamDetail = {
    ...summary,
    bio: team.bio,
    captain: team.captain,
    coach: team.coach,
    founded: team.founded,
    homeVenues: team.homeVenues,
    // Demo live matches and fixtures use men's team names only.
    matchTeamName: team.category === 'women' ? null : team.name,
    squad,
    playingXI,
    bench,
    supportStaff,
    stats: buildStats(profiles),
  };
  return { summary, detail };
}

const BUILT_TEAMS = TEAM_DEFS.map(buildTeam);

export const TEAM_COUNT = BUILT_TEAMS.length;

export function listTeams(query = ''): TeamSummary[] {
  const needle = query.trim().toLowerCase();
  const teams = needle
    ? BUILT_TEAMS.filter(({ summary }) => (
      summary.name.toLowerCase().includes(needle)
      || summary.shortName.toLowerCase().includes(needle)
      || summary.category.includes(needle)
    ))
    : BUILT_TEAMS;
  return teams.map(({ summary }) => summary);
}

export function getTeamById(id: string): TeamDetail | null {
  return BUILT_TEAMS.find(({ summary }) => summary.id === id)?.detail ?? null;
}
