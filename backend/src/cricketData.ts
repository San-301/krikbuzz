import type {
  BattingCareerRow,
  BowlingCareerRow,
  FormRow,
  PlayerGender,
  PlayerProfile,
  PlayerRankingEntry,
  PlayerSummary,
  RankingCategory,
  RankingFormat,
  RankingRow,
  RankingsResponse,
} from '../../shared/types';
import { buildSquadProfiles } from './squadProfiles';

/**
 * Curated cricket profile snapshot for the competition demo.
 * Rankings, form and career numbers are sample data, not a live ICC feed.
 */
export const RANKINGS_UPDATED = 'Curated demo snapshot · December 2026';

export const RANKING_CATEGORIES: RankingCategory[] = ['batting', 'bowling', 'all-rounder'];
export const RANKING_FORMATS: RankingFormat[] = ['Test', 'ODI', 'T20I'];

const rank = (
  category: RankingCategory,
  format: RankingFormat,
  position: number,
  bestRank: number,
  points: number,
  change = 0,
): PlayerRankingEntry => ({ category, format, rank: position, bestRank, points, change });

const bat = (
  format: string,
  matches: number,
  innings: number,
  runs: number,
  balls: number,
  highest: string,
  average: number,
  strikeRate: number,
): BattingCareerRow => ({ format, matches, innings, runs, balls, highest, average, strikeRate });

const bowl = (
  format: string,
  matches: number,
  innings: number,
  balls: number,
  runs: number,
  wickets: number,
  average: number,
  economy: number,
  strikeRate: number,
): BowlingCareerRow => ({ format, matches, innings, balls, runs, wickets, average, economy, strikeRate });

const form = (stat: string, opponent: string, format: string, date: string): FormRow => ({ stat, opponent, format, date });

const PLAYERS: PlayerProfile[] = [
  {
    id: 'joe-root',
    name: 'Joe Root',
    team: 'England',
    countryCode: 'GB-ENG',
    gender: 'men',
    role: 'Batsman',
    born: '1990-12-30',
    birthPlace: 'Sheffield, Yorkshire',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/joe-root.svg',
    rankings: [
      rank('batting', 'Test', 1, 1, 875, 1),
      rank('batting', 'ODI', 2, 2, 710, 0),
      rank('batting', 'T20I', 5, 4, 620, -1),
      rank('all-rounder', 'Test', 3, 3, 280, 0),
      rank('all-rounder', 'ODI', 3, 2, 270, 1),
    ],
    battingForm: [
      form('19 & 148*', 'RSA', 'Test', '17 Dec 26'),
      form('12(15)', 'AUS', 'ODI', '18 Nov 26'),
      form('62(68)', 'AUS', 'ODI', '15 Nov 26'),
      form('17(36)', 'AUS', 'ODI', '13 Nov 26'),
      form('DNB', 'SL', 'ODI', '29 Oct 26'),
    ],
    bowlingForm: [
      form('DNB & 0-18', 'RSA', 'Test', '17 Dec 26'),
      form('0-20', 'AUS', 'ODI', '18 Nov 26'),
      form('0-4', 'AUS', 'ODI', '15 Nov 26'),
      form('1-35', 'SL', 'ODI', '29 Oct 26'),
      form('0-12', 'PAK', 'ODI', '20 Oct 26'),
    ],
    battingCareer: [
      bat('Test', 170, 311, 14445, 25004, '262', 50.86, 57.78),
      bat('ODI', 202, 190, 8101, 9240, '166', 50.01, 87.68),
      bat('T20I', 32, 30, 893, 707, '90', 35.72, 126.31),
      bat('IPL', 3, 1, 10, 15, '10', 10, 66.67),
    ],
    bowlingCareer: [
      bowl('Test', 170, 171, 6368, 3577, 74, 48.34, 3.37, 86.05),
      bowl('ODI', 202, 83, 1842, 1830, 32, 57.19, 5.96, 57.56),
      bowl('T20I', 32, 9, 84, 139, 6, 23.17, 9.93, 14),
      bowl('IPL', 3, 1, 12, 14, 0, 0, 7, 0),
    ],
  },
  {
    id: 'harry-brook',
    name: 'Harry Brook',
    team: 'England',
    countryCode: 'GB-ENG',
    gender: 'men',
    role: 'Batsman',
    born: '1999-02-22',
    birthPlace: 'Keighley, Yorkshire',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm medium',
    image: '/players/harry-brook.svg',
    rankings: [
      rank('batting', 'Test', 2, 1, 816, -1),
      rank('batting', 'ODI', 3, 2, 700, 1),
      rank('batting', 'T20I', 1, 1, 760, 0),
      rank('all-rounder', 'Test', 5, 5, 190, 0),
    ],
    battingForm: [
      form('84', 'RSA', 'Test', '17 Dec 26'),
      form('46(38)', 'AUS', 'ODI', '18 Nov 26'),
      form('71(52)', 'AUS', 'ODI', '15 Nov 26'),
      form('33(21)', 'AUS', 'ODI', '13 Nov 26'),
    ],
    bowlingForm: [],
    battingCareer: [
      bat('Test', 58, 104, 5200, 7200, '317', 56.52, 72.22),
      bat('ODI', 38, 36, 1600, 1500, '110', 45.71, 106.67),
      bat('T20I', 45, 43, 1450, 950, '100', 36.25, 152.63),
      bat('IPL', 30, 29, 800, 520, '81', 32, 153.85),
    ],
    bowlingCareer: [bowl('Test', 58, 20, 300, 180, 5, 36, 3.6, 60)],
  },
  {
    id: 'travis-head',
    name: 'Travis Head',
    team: 'Australia',
    countryCode: 'AU',
    gender: 'men',
    role: 'Batsman',
    born: '1993-12-29',
    birthPlace: 'Adelaide, South Australia',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/travis-head.svg',
    rankings: [
      rank('batting', 'Test', 3, 2, 803, 1),
      rank('batting', 'ODI', 1, 1, 760, 0),
      rank('batting', 'T20I', 3, 2, 690, 1),
      rank('all-rounder', 'ODI', 4, 4, 240, 0),
      rank('all-rounder', 'T20I', 3, 3, 220, 1),
    ],
    battingForm: [
      form('63', 'ENG', 'Test', '17 Dec 26'),
      form('58(44)', 'IND', 'ODI', '22 Nov 26'),
      form('77(61)', 'IND', 'ODI', '19 Nov 26'),
      form('34(22)', 'NZ', 'T20I', '02 Nov 26'),
    ],
    bowlingForm: [form('1-24', 'ENG', 'Test', '17 Dec 26'), form('0-18', 'IND', 'ODI', '22 Nov 26')],
    battingCareer: [
      bat('Test', 65, 120, 5700, 7600, '175', 48.31, 75),
      bat('ODI', 72, 69, 3100, 3000, '154', 47.69, 103.33),
      bat('T20I', 55, 53, 1600, 1000, '100', 34.78, 160),
      bat('IPL', 45, 44, 1400, 900, '89', 33.33, 155.56),
    ],
    bowlingCareer: [
      bowl('Test', 65, 30, 720, 420, 12, 35, 3.5, 60),
      bowl('ODI', 72, 25, 540, 480, 9, 53.33, 5.33, 60),
    ],
  },
  {
    id: 'temba-bavuma',
    name: 'Temba Bavuma',
    team: 'South Africa',
    countryCode: 'ZA',
    gender: 'men',
    role: 'Batsman',
    born: '1990-05-17',
    birthPlace: 'Cape Town, Western Cape',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm medium',
    image: '/players/temba-bavuma.svg',
    rankings: [
      rank('batting', 'Test', 4, 3, 802, -1),
      rank('batting', 'ODI', 4, 3, 690, 0),
      rank('batting', 'T20I', 6, 5, 590, 1),
    ],
    battingForm: [
      form('41 & 22', 'ENG', 'Test', '17 Dec 26'),
      form('52(63)', 'AUS', 'ODI', '10 Nov 26'),
      form('28(35)', 'AUS', 'ODI', '08 Nov 26'),
      form('37(41)', 'PAK', 'ODI', '25 Oct 26'),
    ],
    bowlingForm: [],
    battingCareer: [
      bat('Test', 62, 112, 3800, 8200, '102*', 38, 46.34),
      bat('ODI', 60, 58, 2200, 2900, '110', 41.51, 75.86),
      bat('T20I', 45, 43, 1050, 950, '72', 28.38, 110.53),
    ],
    bowlingCareer: [bowl('Test', 62, 12, 240, 150, 2, 75, 3.75, 120)],
  },
  {
    id: 'steven-smith',
    name: 'Steven Smith',
    team: 'Australia',
    countryCode: 'AU',
    gender: 'men',
    role: 'Batsman',
    born: '1989-06-02',
    birthPlace: 'Sydney, New South Wales',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm legbreak',
    image: '/players/steven-smith.svg',
    rankings: [
      rank('batting', 'Test', 5, 1, 774, -1),
      rank('batting', 'ODI', 5, 1, 670, 0),
      rank('batting', 'T20I', 7, 3, 560, -1),
    ],
    battingForm: [
      form('36', 'ENG', 'Test', '17 Dec 26'),
      form('44(51)', 'IND', 'ODI', '22 Nov 26'),
      form('61(55)', 'IND', 'ODI', '19 Nov 26'),
      form('18(20)', 'NZ', 'T20I', '02 Nov 26'),
    ],
    bowlingForm: [form('0-16', 'ENG', 'Test', '17 Dec 26'), form('1-28', 'IND', 'ODI', '19 Nov 26')],
    battingCareer: [
      bat('Test', 120, 215, 10500, 20000, '239', 56, 52.5),
      bat('ODI', 160, 145, 5800, 6400, '164', 44.5, 90.63),
      bat('T20I', 70, 65, 1300, 1000, '90', 25, 130),
      bat('IPL', 120, 112, 2800, 2300, '101', 34, 121.74),
    ],
    bowlingCareer: [
      bowl('Test', 120, 80, 2100, 1150, 28, 41.07, 3.29, 75),
      bowl('ODI', 160, 50, 1200, 1050, 19, 55.26, 5.25, 63.16),
    ],
  },
  {
    id: 'rishabh-pant',
    name: 'Rishabh Pant',
    team: 'India',
    countryCode: 'IN',
    gender: 'men',
    role: 'Wicketkeeper Batter',
    born: '1997-10-04',
    birthPlace: 'Roorkee, Uttarakhand',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Does not bowl',
    image: '/players/rishabh-pant.svg',
    rankings: [
      rank('batting', 'Test', 6, 4, 735, 0),
      rank('batting', 'ODI', 6, 5, 650, 1),
      rank('batting', 'T20I', 2, 2, 720, 0),
    ],
    battingForm: [
      form('57', 'AUS', 'Test', '17 Dec 26'),
      form('33(24)', 'SL', 'ODI', '30 Oct 26'),
      form('42(27)', 'SL', 'ODI', '28 Oct 26'),
      form('39(22)', 'AUS', 'T20I', '12 Oct 26'),
    ],
    bowlingForm: [],
    battingCareer: [
      bat('Test', 48, 86, 3100, 4300, '159*', 43.06, 72.09),
      bat('ODI', 42, 39, 1250, 1200, '125', 34.72, 104.17),
      bat('T20I', 70, 66, 1450, 950, '78', 26.36, 152.63),
      bat('IPL', 110, 106, 3100, 1900, '128', 35.23, 163.16),
    ],
    bowlingCareer: [],
  },
  {
    id: 'glenn-phillips',
    name: 'Glenn Phillips',
    team: 'New Zealand',
    countryCode: 'NZ',
    gender: 'men',
    role: 'Batting Allrounder',
    born: '1996-12-06',
    birthPlace: 'East London, South Africa',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/glenn-phillips.svg',
    rankings: [
      rank('batting', 'Test', 7, 5, 721, 1),
      rank('batting', 'ODI', 7, 6, 640, 0),
      rank('batting', 'T20I', 4, 3, 670, 0),
      rank('all-rounder', 'Test', 2, 2, 310, 1),
      rank('all-rounder', 'ODI', 2, 2, 320, 0),
      rank('all-rounder', 'T20I', 2, 2, 280, 0),
    ],
    battingForm: [
      form('48 & 31', 'WI', 'Test', '12 Dec 26'),
      form('36(20)', 'PAK', 'ODI', '05 Nov 26'),
      form('71(42)', 'PAK', 'T20I', '08 Nov 26'),
      form('22(14)', 'AUS', 'T20I', '12 Oct 26'),
    ],
    bowlingForm: [
      form('2-24', 'WI', 'Test', '12 Dec 26'),
      form('0-18', 'PAK', 'T20I', '08 Nov 26'),
      form('1-21', 'AUS', 'T20I', '12 Oct 26'),
    ],
    battingCareer: [
      bat('Test', 40, 68, 2200, 3800, '137', 38.6, 57.89),
      bat('ODI', 70, 64, 1900, 1800, '106', 33.33, 105.56),
      bat('T20I', 95, 86, 2300, 1400, '108', 30.67, 164.29),
    ],
    bowlingCareer: [
      bowl('Test', 40, 55, 2400, 1250, 32, 39.06, 3.13, 75),
      bowl('ODI', 70, 48, 1800, 1450, 22, 65.91, 4.83, 81.82),
      bowl('T20I', 95, 60, 1100, 1280, 28, 45.71, 6.98, 39.29),
    ],
  },
  {
    id: 'jasprit-bumrah',
    name: 'Jasprit Bumrah',
    team: 'India',
    countryCode: 'IN',
    gender: 'men',
    role: 'Bowler',
    born: '1993-12-06',
    birthPlace: 'Ahmedabad, Gujarat',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm fast',
    image: '/players/jasprit-bumrah.svg',
    rankings: [
      rank('bowling', 'Test', 1, 1, 908, 0),
      rank('bowling', 'ODI', 1, 1, 790, 1),
      rank('bowling', 'T20I', 1, 1, 770, 0),
    ],
    battingForm: [form('DNB', 'AUS', 'Test', '17 Dec 26'), form('4(6)', 'SL', 'ODI', '30 Oct 26'), form('1(2)', 'AUS', 'T20I', '12 Oct 26')],
    bowlingForm: [
      form('4-32', 'AUS', 'Test', '17 Dec 26'),
      form('3-28', 'SL', 'ODI', '30 Oct 26'),
      form('2-19', 'SL', 'ODI', '28 Oct 26'),
      form('3-24', 'AUS', 'T20I', '12 Oct 26'),
    ],
    battingCareer: [
      bat('Test', 45, 60, 350, 900, '34*', 7.61, 38.89),
      bat('ODI', 90, 42, 140, 240, '16', 7.78, 58.33),
      bat('T20I', 75, 20, 40, 58, '10*', 8, 68.97),
    ],
    bowlingCareer: [
      bowl('Test', 45, 88, 10200, 5200, 230, 22.61, 3.06, 44.35),
      bowl('ODI', 90, 89, 4650, 4400, 150, 29.33, 5.68, 31),
      bowl('T20I', 75, 73, 1650, 2100, 100, 21, 7.64, 16.5),
      bowl('IPL', 130, 130, 3000, 3600, 170, 21.18, 7.2, 17.65),
    ],
  },
  {
    id: 'ravindra-jadeja',
    name: 'Ravindra Jadeja',
    team: 'India',
    countryCode: 'IN',
    gender: 'men',
    role: 'All-rounder',
    born: '1988-12-06',
    birthPlace: 'Jamnagar, Gujarat',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Left-arm orthodox',
    image: '/players/ravindra-jadeja.svg',
    rankings: [
      rank('all-rounder', 'Test', 1, 1, 440, 0),
      rank('all-rounder', 'ODI', 1, 1, 380, 1),
      rank('all-rounder', 'T20I', 1, 1, 300, 0),
      rank('bowling', 'Test', 4, 2, 790, 0),
      rank('bowling', 'ODI', 4, 2, 680, -1),
      rank('bowling', 'T20I', 4, 3, 620, 0),
    ],
    battingForm: [
      form('31*', 'AUS', 'Test', '17 Dec 26'),
      form('28(16)', 'SL', 'ODI', '30 Oct 26'),
      form('35(18)', 'SL', 'ODI', '28 Oct 26'),
      form('14(9)', 'AUS', 'T20I', '12 Oct 26'),
    ],
    bowlingForm: [
      form('2-45', 'AUS', 'Test', '17 Dec 26'),
      form('2-31', 'SL', 'ODI', '30 Oct 26'),
      form('1-24', 'SL', 'ODI', '28 Oct 26'),
    ],
    battingCareer: [
      bat('Test', 80, 120, 3300, 6800, '175*', 36.67, 48.53),
      bat('ODI', 200, 135, 2800, 2700, '87', 33.33, 103.7),
      bat('T20I', 75, 55, 520, 380, '46*', 20.8, 136.84),
      bat('IPL', 240, 190, 3100, 2200, '62*', 28.18, 140.91),
    ],
    bowlingCareer: [
      bowl('Test', 80, 150, 15000, 6200, 320, 19.38, 2.48, 46.88),
      bowl('ODI', 200, 195, 10000, 7600, 220, 34.55, 4.56, 45.45),
      bowl('T20I', 75, 72, 1500, 1750, 55, 31.82, 7, 27.27),
    ],
  },
  {
    id: 'shaheen-afridi',
    name: 'Shaheen Afridi',
    team: 'Pakistan',
    countryCode: 'PK',
    gender: 'men',
    role: 'Bowler',
    born: '2000-04-06',
    birthPlace: 'Landi Kotal, Khyber Pakhtunkhwa',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Left-arm fast',
    image: '/players/shaheen-afridi.svg',
    rankings: [
      rank('bowling', 'Test', 2, 1, 830, 1),
      rank('bowling', 'ODI', 2, 1, 760, -1),
      rank('bowling', 'T20I', 2, 1, 730, 0),
    ],
    battingForm: [form('2(4)', 'NZ', 'Test', '10 Dec 26'), form('DNB', 'WI', 'ODI', '22 Nov 26')],
    bowlingForm: [
      form('4-48', 'NZ', 'Test', '10 Dec 26'),
      form('3-35', 'WI', 'ODI', '22 Nov 26'),
      form('2-27', 'WI', 'ODI', '19 Nov 26'),
      form('2-22', 'SA', 'T20I', '02 Nov 26'),
    ],
    battingCareer: [
      bat('Test', 32, 48, 280, 600, '25', 7.78, 46.67),
      bat('ODI', 60, 30, 120, 180, '24', 8, 66.67),
      bat('T20I', 65, 25, 55, 55, '16', 7.86, 100),
    ],
    bowlingCareer: [
      bowl('Test', 32, 62, 6600, 3500, 130, 26.92, 3.18, 50.77),
      bowl('ODI', 60, 60, 3100, 2750, 110, 25, 5.32, 28.18),
      bowl('T20I', 65, 65, 1500, 1700, 85, 20, 6.8, 17.65),
    ],
  },
  {
    id: 'kagiso-rabada',
    name: 'Kagiso Rabada',
    team: 'South Africa',
    countryCode: 'ZA',
    gender: 'men',
    role: 'Bowler',
    born: '1995-05-25',
    birthPlace: 'Johannesburg, Gauteng',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm fast',
    image: '/players/kagiso-rabada.svg',
    rankings: [
      rank('bowling', 'Test', 3, 1, 820, 0),
      rank('bowling', 'ODI', 3, 1, 710, 0),
      rank('bowling', 'T20I', 3, 2, 690, -1),
    ],
    battingForm: [form('DNB', 'ENG', 'Test', '17 Dec 26'), form('7(11)', 'AUS', 'ODI', '10 Nov 26')],
    bowlingForm: [
      form('3-52', 'ENG', 'Test', '17 Dec 26'),
      form('2-38', 'AUS', 'ODI', '10 Nov 26'),
      form('3-29', 'AUS', 'ODI', '08 Nov 26'),
      form('1-26', 'PAK', 'T20I', '25 Oct 26'),
    ],
    battingCareer: [
      bat('Test', 65, 95, 850, 1800, '36', 11.33, 47.22),
      bat('ODI', 100, 55, 250, 350, '31*', 9.62, 71.43),
      bat('T20I', 60, 30, 90, 90, '17*', 10, 100),
    ],
    bowlingCareer: [
      bowl('Test', 65, 122, 13500, 7200, 290, 24.83, 3.2, 46.55),
      bowl('ODI', 100, 100, 5200, 4500, 170, 26.47, 5.19, 30.59),
      bowl('T20I', 60, 60, 1350, 1600, 70, 22.86, 7.11, 19.29),
      bowl('IPL', 80, 80, 1800, 2200, 95, 23.16, 7.33, 18.95),
    ],
  },
  {
    id: 'smriti-mandhana',
    name: 'Smriti Mandhana',
    team: 'India',
    countryCode: 'IN',
    gender: 'women',
    role: 'Batter',
    born: '1996-07-18',
    birthPlace: 'Mumbai, Maharashtra',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/smriti-mandhana.svg',
    rankings: [
      rank('batting', 'ODI', 1, 1, 761, 1),
      rank('batting', 'T20I', 2, 1, 730, 0),
    ],
    battingForm: [
      form('68(72)', 'AUS', 'ODI', '15 Dec 26'),
      form('44(39)', 'AUS', 'ODI', '12 Dec 26'),
      form('81(52)', 'AUS', 'T20I', '09 Dec 26'),
      form('32(26)', 'SA', 'T20I', '05 Dec 26'),
    ],
    bowlingForm: [form('0-18', 'SA', 'T20I', '05 Dec 26'), form('1-21', 'AUS', 'ODI', '15 Dec 26')],
    battingCareer: [
      bat('ODI', 95, 92, 3700, 4200, '136', 46.25, 88.1),
      bat('T20I', 115, 112, 3300, 2750, '87', 30.56, 120),
      bat('Test', 6, 10, 480, 820, '149', 53.33, 58.54),
    ],
    bowlingCareer: [bowl('ODI', 95, 28, 600, 480, 8, 60, 4.8, 75), bowl('T20I', 115, 20, 300, 280, 5, 56, 5.6, 60)],
  },
  {
    id: 'laura-wolvaardt',
    name: 'Laura Wolvaardt',
    team: 'South Africa',
    countryCode: 'ZA',
    gender: 'women',
    role: 'Batter',
    born: '1999-04-26',
    birthPlace: 'Cape Town, Western Cape',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm medium',
    image: '/players/laura-wolvaardt.svg',
    rankings: [
      rank('batting', 'ODI', 2, 1, 747, -1),
      rank('batting', 'T20I', 4, 3, 680, 0),
    ],
    battingForm: [
      form('74(81)', 'IND', 'ODI', '15 Dec 26'),
      form('51(59)', 'IND', 'ODI', '12 Dec 26'),
      form('55(45)', 'IND', 'T20I', '09 Dec 26'),
      form('29(24)', 'AUS', 'T20I', '02 Dec 26'),
    ],
    bowlingForm: [],
    battingCareer: [
      bat('ODI', 105, 102, 4100, 5300, '149', 43.62, 77.36),
      bat('T20I', 95, 92, 2400, 2200, '102', 29.27, 109.09),
      bat('Test', 5, 8, 380, 760, '122', 47.5, 50),
    ],
    bowlingCareer: [],
  },
  {
    id: 'phoebe-litchfield',
    name: 'Phoebe Litchfield',
    team: 'Australia',
    countryCode: 'AU',
    gender: 'women',
    role: 'Batter',
    born: '2003-08-04',
    birthPlace: 'Bowral, New South Wales',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Right-arm legbreak',
    image: '/players/phoebe-litchfield.svg',
    rankings: [
      rank('batting', 'ODI', 3, 3, 742, 1),
      rank('batting', 'T20I', 3, 2, 700, 1),
    ],
    battingForm: [
      form('63(58)', 'IND', 'ODI', '15 Dec 26'),
      form('77(81)', 'IND', 'ODI', '12 Dec 26'),
      form('38(29)', 'IND', 'T20I', '09 Dec 26'),
      form('42(33)', 'SA', 'T20I', '02 Dec 26'),
    ],
    bowlingForm: [form('0-9', 'IND', 'ODI', '15 Dec 26')],
    battingCareer: [
      bat('ODI', 55, 52, 2100, 2200, '119', 45.65, 95.45),
      bat('T20I', 65, 55, 1250, 1000, '74', 27.78, 125),
      bat('Test', 4, 7, 260, 480, '78', 37.14, 54.17),
    ],
    bowlingCareer: [bowl('ODI', 55, 10, 180, 160, 3, 53.33, 5.33, 60)],
  },
  {
    id: 'hayley-matthews',
    name: 'Hayley Matthews',
    team: 'West Indies',
    countryCode: 'WI',
    gender: 'women',
    role: 'All-rounder',
    born: '1998-03-07',
    birthPlace: 'Bridgetown, Barbados',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/hayley-matthews.svg',
    rankings: [
      rank('batting', 'ODI', 4, 2, 710, -1),
      rank('batting', 'T20I', 5, 3, 670, 0),
      rank('all-rounder', 'T20I', 1, 1, 420, 0),
      rank('all-rounder', 'ODI', 2, 1, 370, 1),
      rank('bowling', 'T20I', 3, 2, 680, 0),
      rank('bowling', 'ODI', 4, 2, 620, 0),
    ],
    battingForm: [
      form('57(66)', 'NZ', 'ODI', '08 Dec 26'),
      form('33(28)', 'NZ', 'ODI', '05 Dec 26'),
      form('64(47)', 'ENG', 'T20I', '01 Dec 26'),
      form('45(36)', 'SA', 'T20I', '27 Nov 26'),
    ],
    bowlingForm: [
      form('3-24', 'NZ', 'ODI', '08 Dec 26'),
      form('2-19', 'ENG', 'T20I', '01 Dec 26'),
      form('1-28', 'SA', 'T20I', '27 Nov 26'),
    ],
    battingCareer: [
      bat('ODI', 90, 88, 3100, 3900, '141', 37.8, 79.49),
      bat('T20I', 105, 102, 2700, 2400, '99', 28.13, 112.5),
    ],
    bowlingCareer: [
      bowl('ODI', 90, 88, 4500, 2900, 115, 25.22, 3.87, 39.13),
      bowl('T20I', 105, 100, 2100, 1800, 105, 17.14, 5.14, 20),
    ],
  },
  {
    id: 'maddy-green',
    name: 'Maddy Green',
    team: 'New Zealand',
    countryCode: 'NZ',
    gender: 'women',
    role: 'Batter',
    born: '1992-10-20',
    birthPlace: 'Auckland',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/maddy-green.svg',
    rankings: [
      rank('batting', 'ODI', 5, 5, 709, 1),
      rank('batting', 'T20I', 7, 6, 600, 0),
    ],
    battingForm: [
      form('48(52)', 'WI', 'ODI', '08 Dec 26'),
      form('67(72)', 'WI', 'ODI', '05 Dec 26'),
      form('31(25)', 'WI', 'T20I', '01 Dec 26'),
      form('26(22)', 'AUS', 'T20I', '24 Nov 26'),
    ],
    bowlingForm: [form('1-22', 'WI', 'ODI', '08 Dec 26')],
    battingCareer: [
      bat('ODI', 75, 65, 1750, 2300, '122', 29.17, 76.09),
      bat('T20I', 95, 80, 1450, 1300, '67', 22.31, 111.54),
    ],
    bowlingCareer: [bowl('ODI', 75, 20, 600, 480, 10, 48, 4.8, 60), bowl('T20I', 95, 8, 120, 130, 2, 65, 6.5, 60)],
  },
  {
    id: 'harmanpreet-kaur',
    name: 'Harmanpreet Kaur',
    team: 'India',
    countryCode: 'IN',
    gender: 'women',
    role: 'Batting Allrounder',
    born: '1989-03-08',
    birthPlace: 'Moga, Punjab',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/harmanpreet-kaur.svg',
    rankings: [
      rank('batting', 'ODI', 6, 2, 704, 1),
      rank('batting', 'T20I', 6, 3, 640, -1),
      rank('all-rounder', 'ODI', 4, 3, 290, 0),
      rank('all-rounder', 'T20I', 4, 3, 250, 0),
    ],
    battingForm: [
      form('52(61)', 'AUS', 'ODI', '15 Dec 26'),
      form('34(38)', 'AUS', 'ODI', '12 Dec 26'),
      form('47(31)', 'AUS', 'T20I', '09 Dec 26'),
      form('22(18)', 'SA', 'T20I', '05 Dec 26'),
    ],
    bowlingForm: [form('1-26', 'AUS', 'ODI', '15 Dec 26'), form('0-14', 'AUS', 'T20I', '09 Dec 26')],
    battingCareer: [
      bat('ODI', 135, 128, 3600, 4600, '171*', 34.29, 78.26),
      bat('T20I', 170, 158, 3500, 3100, '103', 28.23, 112.9),
      bat('Test', 5, 8, 280, 480, '75', 35, 58.33),
    ],
    bowlingCareer: [
      bowl('ODI', 135, 100, 3600, 2800, 85, 32.94, 4.67, 42.35),
      bowl('T20I', 170, 90, 1700, 1800, 50, 36, 6.35, 34),
    ],
  },
  {
    id: 'beth-mooney',
    name: 'Beth Mooney',
    team: 'Australia',
    countryCode: 'AU',
    gender: 'women',
    role: 'Wicketkeeper Batter',
    born: '1994-01-14',
    birthPlace: 'Shepparton, Victoria',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Does not bowl',
    image: '/players/beth-mooney.svg',
    rankings: [
      rank('batting', 'ODI', 7, 1, 699, -1),
      rank('batting', 'T20I', 1, 1, 760, 0),
    ],
    battingForm: [
      form('55(61)', 'IND', 'ODI', '15 Dec 26'),
      form('44(48)', 'IND', 'ODI', '12 Dec 26'),
      form('72(52)', 'IND', 'T20I', '09 Dec 26'),
      form('35(29)', 'SA', 'T20I', '02 Dec 26'),
    ],
    bowlingForm: [],
    battingCareer: [
      bat('ODI', 85, 81, 3000, 3600, '133', 41.67, 83.33),
      bat('T20I', 110, 104, 3400, 2700, '117', 36.56, 125.93),
      bat('Test', 4, 6, 240, 420, '85', 40, 57.14),
    ],
    bowlingCareer: [],
  },
  {
    id: 'sophie-ecclestone',
    name: 'Sophie Ecclestone',
    team: 'England',
    countryCode: 'GB-ENG',
    gender: 'women',
    role: 'Bowler',
    born: '1999-05-06',
    birthPlace: 'Chester, Cheshire',
    battingStyle: 'Right Handed Bat',
    bowlingStyle: 'Left-arm orthodox',
    image: '/players/sophie-ecclestone.svg',
    rankings: [
      rank('bowling', 'ODI', 1, 1, 780, 1),
      rank('bowling', 'T20I', 1, 1, 800, 0),
      rank('all-rounder', 'ODI', 3, 3, 310, 0),
      rank('all-rounder', 'T20I', 3, 3, 300, 0),
    ],
    battingForm: [form('DNB', 'WI', 'ODI', '06 Dec 26'), form('12(10)', 'WI', 'T20I', '03 Dec 26')],
    bowlingForm: [
      form('4-24', 'WI', 'ODI', '06 Dec 26'),
      form('3-18', 'WI', 'T20I', '03 Dec 26'),
      form('2-21', 'SA', 'T20I', '29 Nov 26'),
    ],
    battingCareer: [
      bat('ODI', 85, 55, 380, 520, '33', 10.86, 73.08),
      bat('T20I', 95, 50, 240, 240, '24*', 12, 100),
    ],
    bowlingCareer: [
      bowl('ODI', 85, 85, 4500, 2550, 155, 16.45, 3.4, 29.03),
      bowl('T20I', 95, 95, 2150, 1750, 135, 12.96, 4.88, 15.93),
    ],
  },
  {
    id: 'deepti-sharma',
    name: 'Deepti Sharma',
    team: 'India',
    countryCode: 'IN',
    gender: 'women',
    role: 'All-rounder',
    born: '1997-08-24',
    birthPlace: 'Agra, Uttar Pradesh',
    battingStyle: 'Left Handed Bat',
    bowlingStyle: 'Right-arm offbreak',
    image: '/players/deepti-sharma.svg',
    rankings: [
      rank('all-rounder', 'ODI', 1, 1, 390, 1),
      rank('all-rounder', 'T20I', 2, 1, 360, 0),
      rank('bowling', 'ODI', 2, 2, 740, 0),
      rank('bowling', 'T20I', 2, 1, 720, 1),
      rank('batting', 'ODI', 9, 7, 600, 0),
    ],
    battingForm: [
      form('31*(24)', 'AUS', 'ODI', '15 Dec 26'),
      form('22(30)', 'AUS', 'ODI', '12 Dec 26'),
      form('18(14)', 'SA', 'T20I', '05 Dec 26'),
      form('26(22)', 'AUS', 'T20I', '09 Dec 26'),
    ],
    bowlingForm: [
      form('3-30', 'AUS', 'ODI', '15 Dec 26'),
      form('2-27', 'AUS', 'ODI', '12 Dec 26'),
      form('2-19', 'SA', 'T20I', '05 Dec 26'),
    ],
    battingCareer: [
      bat('ODI', 100, 82, 1800, 2400, '78', 34.62, 75),
      bat('T20I', 120, 85, 1100, 950, '53*', 25.58, 115.79),
    ],
    bowlingCareer: [
      bowl('ODI', 100, 100, 5100, 3300, 130, 25.38, 3.88, 39.23),
      bowl('T20I', 120, 118, 2550, 2300, 125, 18.4, 5.41, 20.4),
    ],
  },
];

/** Curated profiles plus sample profiles for every player in the eight demo playing XIs. */
const ALL_PLAYERS: PlayerProfile[] = [
  ...PLAYERS,
  ...buildSquadProfiles(new Set(PLAYERS.map((player) => player.id))),
];

function toSummary(player: PlayerProfile): PlayerSummary {
  return {
    id: player.id,
    name: player.name,
    team: player.team,
    countryCode: player.countryCode,
    gender: player.gender,
    role: player.role,
    image: player.image,
  };
}

export function listPlayers(query = ''): PlayerSummary[] {
  const needle = query.trim().toLowerCase();
  const players = needle
    ? ALL_PLAYERS.filter((player) => (
      player.name.toLowerCase().includes(needle)
      || player.team.toLowerCase().includes(needle)
      || player.role.toLowerCase().includes(needle)
      || player.birthPlace.toLowerCase().includes(needle)
    ))
    : ALL_PLAYERS;
  return players.map(toSummary);
}

export function getPlayerById(id: string): PlayerProfile | null {
  return ALL_PLAYERS.find((player) => player.id === id) ?? null;
}

export function getRankings(
  gender: PlayerGender,
  format: RankingFormat,
  category: RankingCategory,
): RankingsResponse {
  const rankings: RankingRow[] = [];
  for (const player of ALL_PLAYERS) {
    if (player.gender !== gender) continue;
    const entry = player.rankings.find((item) => item.format === format && item.category === category);
    if (!entry) continue;
    rankings.push({
      rank: entry.rank,
      playerId: player.id,
      name: player.name,
      team: player.team,
      countryCode: player.countryCode,
      image: player.image,
      points: entry.points,
      bestRank: entry.bestRank,
      change: entry.change,
    });
  }
  rankings.sort((a, b) => a.rank - b.rank || b.points - a.points || a.name.localeCompare(b.name));
  return {
    gender,
    format,
    category,
    updatedAt: RANKINGS_UPDATED,
    rankings,
  };
}

/** Read-only view of the curated player profiles, used to build team squads and stats. */
export function listPlayerProfiles(): PlayerProfile[] {
  return ALL_PLAYERS;
}

export const PLAYER_COUNT = ALL_PLAYERS.length;
