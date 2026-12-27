import type {
  BattingCareerRow,
  BowlingCareerRow,
  FormRow,
  PlayerProfile,
} from '../../shared/types';
import { playerSlug, TEAM_XI, type XiDef } from './teamXi';

/**
 * Sample profiles for the eight demo playing XIs.
 * Every number here is generated sample data for the competition demo, not a live feed.
 */

type RoleKind = 'batter' | 'keeper' | 'allrounder' | 'bowler';

interface TeamMeta {
  countryCode: string;
  cities: string[];
  rivals: string[];
}

const TEAM_META: Record<string, TeamMeta> = {
  India: {
    countryCode: 'IN',
    cities: ['Mumbai, Maharashtra', 'Delhi', 'Chennai, Tamil Nadu', 'Kolkata, West Bengal', 'Ahmedabad, Gujarat', 'Bengaluru, Karnataka', 'Hyderabad, Telangana'],
    rivals: ['AUS', 'ENG', 'SA', 'PAK', 'NZ', 'SL', 'WI'],
  },
  Australia: {
    countryCode: 'AU',
    cities: ['Sydney, New South Wales', 'Melbourne, Victoria', 'Adelaide, South Australia', 'Brisbane, Queensland', 'Perth, Western Australia'],
    rivals: ['ENG', 'IND', 'SA', 'NZ', 'PAK', 'SL', 'WI'],
  },
  England: {
    countryCode: 'GB-ENG',
    cities: ['London', 'Sheffield, Yorkshire', 'Manchester, Lancashire', 'Birmingham, Warwickshire', 'Nottingham, Nottinghamshire', 'Southampton, Hampshire'],
    rivals: ['AUS', 'IND', 'SA', 'NZ', 'PAK', 'SL', 'WI'],
  },
  'South Africa': {
    countryCode: 'ZA',
    cities: ['Cape Town, Western Cape', 'Johannesburg, Gauteng', 'Durban, KwaZulu-Natal', 'Pretoria, Gauteng', 'Port Elizabeth, Eastern Cape'],
    rivals: ['AUS', 'IND', 'ENG', 'NZ', 'PAK', 'SL', 'WI'],
  },
  Pakistan: {
    countryCode: 'PK',
    cities: ['Lahore, Punjab', 'Karachi, Sindh', 'Rawalpindi, Punjab', 'Peshawar, Khyber Pakhtunkhwa', 'Multan, Punjab', 'Faisalabad, Punjab'],
    rivals: ['IND', 'AUS', 'ENG', 'SA', 'NZ', 'SL', 'WI'],
  },
  'New Zealand': {
    countryCode: 'NZ',
    cities: ['Auckland', 'Wellington', 'Christchurch, Canterbury', 'Hamilton, Waikato', 'Dunedin, Otago', "Napier, Hawke's Bay"],
    rivals: ['AUS', 'IND', 'ENG', 'SA', 'PAK', 'SL', 'WI'],
  },
  'Sri Lanka': {
    countryCode: 'LK',
    cities: ['Colombo', 'Kandy, Central Province', 'Galle, Southern Province', 'Matara, Southern Province', 'Negombo, Western Province', 'Kurunegala, North Western Province'],
    rivals: ['IND', 'AUS', 'ENG', 'SA', 'PAK', 'NZ', 'WI'],
  },
  'West Indies': {
    countryCode: 'WI',
    cities: ['Bridgetown, Barbados', 'Kingston, Jamaica', 'Port of Spain, Trinidad', "St John's, Antigua", 'Georgetown, Guyana', 'Castries, St Lucia'],
    rivals: ['IND', 'AUS', 'ENG', 'SA', 'PAK', 'NZ', 'SL'],
  },
};

const FORM_DATES = ['17 Dec 26', '13 Dec 26', '06 Dec 26', '29 Nov 26', '22 Nov 26'];
const FORM_FORMATS = ['Test', 'ODI', 'ODI', 'T20I', 'ODI'];

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Deterministic number in [min, max] from a seed and a salt string. */
function span(seed: number, salt: string, min: number, max: number): number {
  const mixed = hash(`${seed}:${salt}`);
  return min + (mixed % 1000) / 1000 * (max - min);
}

function roleKind(role: string): RoleKind {
  const lower = role.toLowerCase();
  if (lower.includes('wicketkeeper')) return 'keeper';
  if (lower.includes('all-rounder') || lower.includes('allrounder')) return 'allrounder';
  if (lower.includes('bowler')) return 'bowler';
  return 'batter';
}

function battingStyle(seed: number): string {
  return hash(`${seed}:hand`) % 4 === 0 ? 'Left Handed Bat' : 'Right Handed Bat';
}

function bowlingStyle(seed: number, kind: RoleKind, leftHanded: boolean): string {
  if (kind === 'keeper') return 'Does not bowl';
  const arm = leftHanded ? 'Left-arm' : 'Right-arm';
  const index = hash(`${seed}:arm`) % 4;
  if (kind === 'bowler') {
    return [`${arm} fast`, `${arm} fast-medium`, `${arm} medium-fast`, leftHanded ? 'Left-arm orthodox' : 'Right-arm offbreak'][index];
  }
  if (kind === 'allrounder') {
    return [`${arm} medium`, leftHanded ? 'Left-arm orthodox' : 'Right-arm offbreak', 'Right-arm legbreak', `${arm} fast-medium`][index];
  }
  return [leftHanded ? 'Left-arm orthodox' : 'Right-arm offbreak', `${arm} medium`, 'Does not bowl', 'Right-arm legbreak'][index];
}

function bornDate(seed: number): string {
  const year = 1988 + (hash(`${seed}:year`) % 13);
  const month = 1 + (hash(`${seed}:month`) % 12);
  const day = 1 + (hash(`${seed}:day`) % 28);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function batRow(
  format: string,
  matches: number,
  average: number,
  strikeRate: number,
  highest: number,
  seed: number,
): BattingCareerRow {
  const innings = Math.max(1, Math.round(matches * (format === 'Test' ? 1.75 : format === 'ODI' ? 0.92 : 0.85)));
  const runs = Math.max(4, Math.round(average * innings * (format === 'Test' ? 0.86 : 0.9)));
  const balls = Math.max(1, Math.round(runs * 100 / strikeRate));
  return {
    format,
    matches,
    innings,
    runs,
    balls,
    highest: `${highest}${hash(`${seed}:${format}:no`) % 9 === 0 ? '*' : ''}`,
    average: round2(average),
    strikeRate: round2(strikeRate),
  };
}

function bowlRow(
  format: string,
  matches: number,
  wickets: number,
  economy: number,
): BowlingCareerRow {
  const ballsPerMatch = format === 'Test' ? 156 : format === 'ODI' ? 48 : 21;
  const balls = matches * ballsPerMatch;
  const safeWickets = Math.max(1, Math.min(wickets, format === 'Test' ? 68 : 180));
  const runs = Math.round(balls * economy / 6);
  return {
    format,
    matches,
    innings: matches,
    balls,
    runs,
    wickets: safeWickets,
    average: round2(runs / safeWickets),
    economy: round2(economy),
    strikeRate: round2(balls / safeWickets),
  };
}

function battingFormRows(name: string, kind: RoleKind, rivals: string[]): FormRow[] {
  const seed = hash(`${name}:batting-form`);
  const rows: FormRow[] = [];
  for (let i = 0; i < 4; i += 1) {
    const format = FORM_FORMATS[i];
    const opponent = rivals[(seed + i * 3) % rivals.length];
    if (kind === 'bowler' && i === 0) {
      rows.push({ stat: 'DNB', opponent, format, date: FORM_DATES[i] });
      continue;
    }
    const maxRuns = format === 'Test' ? 120 : format === 'ODI' ? 95 : 70;
    const minRuns = kind === 'bowler' ? 0 : 8;
    const runs = Math.round(span(seed, `bf-runs-${i}`, minRuns, maxRuns));
    const notOut = hash(`${seed}:bf-no-${i}`) % 4 === 0;
    if (format === 'Test') {
      const second = runs > 20 && hash(`${seed}:bf-pair-${i}`) % 3 === 0
        ? ` & ${Math.round(span(seed, `bf-2-${i}`, 4, 45))}`
        : '';
      rows.push({ stat: `${runs}${notOut ? '*' : ''}${second}`, opponent, format, date: FORM_DATES[i] });
    } else {
      const sr = format === 'T20I' ? span(seed, `bf-sr-${i}`, 115, 175) : span(seed, `bf-sr-${i}`, 72, 115);
      const balls = Math.max(1, Math.round(runs * 100 / sr));
      rows.push({ stat: `${runs}${notOut ? '*' : ''}(${balls})`, opponent, format, date: FORM_DATES[i] });
    }
  }
  return rows;
}

function bowlingFormRows(name: string, kind: RoleKind, rivals: string[]): FormRow[] {
  if (kind === 'keeper' || kind === 'batter') return [];
  const seed = hash(`${name}:bowling-form`);
  const rows: FormRow[] = [];
  for (let i = 0; i < 3; i += 1) {
    const format = FORM_FORMATS[i];
    const opponent = rivals[(seed + i * 5 + 1) % rivals.length];
    const maxWickets = kind === 'bowler' ? 4 : 2;
    const wickets = Math.floor(span(seed, `bo-w-${i}`, 0, maxWickets + 0.7));
    const runs = Math.round(span(seed, `bo-r-${i}`, 14, 52));
    rows.push({ stat: `${wickets}-${runs}`, opponent, format, date: FORM_DATES[i] });
  }
  return rows;
}

function buildProfile(team: string, item: XiDef): PlayerProfile {
  const meta = TEAM_META[team];
  const kind = roleKind(item.role);
  const seed = hash(item.name);
  const id = playerSlug(item.name);
  const leftHanded = hash(`${seed}:hand`) % 4 === 0;

  const testMatches = 16 + (hash(`${seed}:tm`) % 32);
  const odiMatches = 24 + (hash(`${seed}:om`) % 60);
  const t20Matches = 15 + (hash(`${seed}:t20m`) % 50);

  const batProfile = kind === 'bowler'
    ? { testAvg: span(seed, 'ta', 8, 18), odiAvg: span(seed, 'oa', 8, 17), t20Avg: span(seed, 't20a', 6, 14), testSr: span(seed, 'tsr', 45, 68), odiSr: span(seed, 'osr', 62, 86), t20Sr: span(seed, 't20sr', 90, 122) }
    : kind === 'allrounder'
      ? { testAvg: span(seed, 'ta', 24, 38), odiAvg: span(seed, 'oa', 26, 38), t20Avg: span(seed, 't20a', 20, 32), testSr: span(seed, 'tsr', 48, 64), odiSr: span(seed, 'osr', 82, 102), t20Sr: span(seed, 't20sr', 128, 150) }
      : { testAvg: span(seed, 'ta', 32, 48), odiAvg: span(seed, 'oa', 32, 48), t20Avg: span(seed, 't20a', 22, 36), testSr: span(seed, 'tsr', 44, 62), odiSr: span(seed, 'osr', 78, 98), t20Sr: span(seed, 't20sr', 125, 152) };

  const battingCareer: BattingCareerRow[] = [
    batRow('Test', testMatches, batProfile.testAvg, batProfile.testSr, 55 + (hash(`${seed}:th`) % 120), seed),
    batRow('ODI', odiMatches, batProfile.odiAvg, batProfile.odiSr, 45 + (hash(`${seed}:oh`) % 90), seed),
    batRow('T20I', t20Matches, batProfile.t20Avg, batProfile.t20Sr, 35 + (hash(`${seed}:t20h`) % 55), seed),
  ];

  const bowlingCareer: BowlingCareerRow[] = [];
  if (kind === 'bowler') {
    bowlingCareer.push(
      bowlRow('Test', testMatches, Math.round(testMatches * span(seed, 'tw', 1.0, 1.45)), span(seed, 'te', 2.9, 3.6)),
      bowlRow('ODI', odiMatches, Math.round(odiMatches * span(seed, 'ow', 1.25, 1.75)), span(seed, 'oe', 4.9, 5.8)),
      bowlRow('T20I', t20Matches, Math.round(t20Matches * span(seed, 't20w', 1.0, 1.5)), span(seed, 't20e', 7.2, 8.8)),
    );
  } else if (kind === 'allrounder') {
    if (hash(`${seed}:test-bowl`) % 2 === 0) {
      bowlingCareer.push(bowlRow('Test', testMatches, Math.round(testMatches * span(seed, 'tw', 0.4, 0.85)), span(seed, 'te', 3.0, 3.7)));
    }
    bowlingCareer.push(
      bowlRow('ODI', odiMatches, Math.round(odiMatches * span(seed, 'ow', 0.6, 1.05)), span(seed, 'oe', 5.0, 5.9)),
      bowlRow('T20I', t20Matches, Math.round(t20Matches * span(seed, 't20w', 0.5, 0.95)), span(seed, 't20e', 7.4, 9.0)),
    );
  }

  return {
    id,
    name: item.name,
    team,
    countryCode: meta.countryCode,
    gender: 'men',
    role: item.role,
    born: bornDate(seed),
    birthPlace: meta.cities[hash(`${seed}:city`) % meta.cities.length],
    battingStyle: battingStyle(seed),
    bowlingStyle: bowlingStyle(seed, kind, leftHanded),
    image: `/players/${id}.svg`,
    rankings: [],
    battingForm: battingFormRows(item.name, kind, meta.rivals),
    bowlingForm: bowlingFormRows(item.name, kind, meta.rivals),
    battingCareer,
    bowlingCareer,
  };
}

/** Profiles for every playing XI member that does not already have a curated profile. */
export function buildSquadProfiles(existingIds: Set<string>): PlayerProfile[] {
  const profiles: PlayerProfile[] = [];
  for (const [team, xi] of Object.entries(TEAM_XI)) {
    for (const item of xi.players) {
      if (existingIds.has(playerSlug(item.name))) continue;
      profiles.push(buildProfile(team, item));
    }
  }
  return profiles;
}
