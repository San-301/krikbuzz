// Builds local illustrated player avatars for the rankings and profile pages.
// No external images or network calls are used.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXTRA_SQUADS } from '../backend/src/squadSeeds.ts';
import { allStaffMembers, staffImagePath } from '../backend/src/staffData.ts';

const OUT = join(process.cwd(), 'public', 'players');
mkdirSync(OUT, { recursive: true });

const TEAMS = {
  IND: { a: '#1c5d99', b: '#0d2f55', jersey: '#2a78c2', trim: '#ff9933' },
  ENG: { a: '#1d3f8f', b: '#0e2354', jersey: '#f4f6fb', trim: '#d22630' },
  AUS: { a: '#0c5c3f', b: '#04301f', jersey: '#f6c800', trim: '#0c5c3f' },
  RSA: { a: '#0d7a4f', b: '#05402a', jersey: '#0f8a58', trim: '#ffb612' },
  NZ: { a: '#2b2f36', b: '#111418', jersey: '#1f242b', trim: '#c9d1dc' },
  WI: { a: '#7a1f3d', b: '#3d0b1c', jersey: '#8c2447', trim: '#ffd166' },
  PAK: { a: '#146c43', b: '#083a23', jersey: '#1b8a55', trim: '#e9f5ee' },
  SL: { a: '#1f4e8c', b: '#0b2447', jersey: '#1f5fa8', trim: '#ffb300' },
  BAN: { a: '#0f6b4f', b: '#063828', jersey: '#12805e', trim: '#f42a41' },
  AFG: { a: '#1e4f8f', b: '#0c274c', jersey: '#2563b0', trim: '#d32011' },
  IRE: { a: '#1a6b4a', b: '#0a3524', jersey: '#1e7f58', trim: '#ff883e' },
  ZIM: { a: '#8a1f2d', b: '#43101a', jersey: '#a32838', trim: '#f7d117' },
  NEP: { a: '#8a1f37', b: '#430d1a', jersey: '#b3243f', trim: '#003893' },
  NED: { a: '#b85c00', b: '#5c2d00', jersey: '#e67300', trim: '#1d3f8f' },
  SCO: { a: '#1f4e8c', b: '#0b2447', jersey: '#2a5fa8', trim: '#ffffff' },
  UAE: { a: '#5a4a2a', b: '#2c2312', jersey: '#7a663c', trim: '#c9a84c' },
  OMA: { a: '#8a1f2d', b: '#43101a', jersey: '#a32838', trim: '#ffffff' },
  NAM: { a: '#1f4f8f', b: '#0c274c', jersey: '#2b63b0', trim: '#d21034' },
  UGA: { a: '#2a2a2a', b: '#111111', jersey: '#3a3a3a', trim: '#fcdc04' },
  USA: { a: '#1d3f8f', b: '#0e2354', jersey: '#294c9c', trim: '#b22234' },
  CAN: { a: '#8a1f2d', b: '#43101a', jersey: '#a32838', trim: '#ffffff' },
  PNG: { a: '#8a1f2d', b: '#43101a', jersey: '#a32838', trim: '#f7d117' },
};

// Avatar palette key for each team page id.
const TEAM_CODES = {
  india: 'IND', australia: 'AUS', england: 'ENG', 'south-africa': 'RSA',
  'new-zealand': 'NZ', 'west-indies': 'WI', pakistan: 'PAK', 'sri-lanka': 'SL',
  bangladesh: 'BAN', afghanistan: 'AFG', ireland: 'IRE', zimbabwe: 'ZIM',
  nepal: 'NEP', netherlands: 'NED', scotland: 'SCO', uae: 'UAE', oman: 'OMA',
  namibia: 'NAM', uganda: 'UGA', usa: 'USA', canada: 'CAN', 'papua-new-guinea': 'PNG',
  'india-women': 'IND', 'australia-women': 'AUS', 'england-women': 'ENG',
  'south-africa-women': 'RSA', 'new-zealand-women': 'NZ', 'west-indies-women': 'WI',
};

// Playing XI squad members for the demo teams. Extra illustrations are written only when no portrait exists yet.
const SQUAD_PLAYERS = [
  ['Rohit Sharma', 'IND'], ['Shubman Gill', 'IND'], ['Virat Kohli', 'IND'], ['Suryakumar Yadav', 'IND'],
  ['Rishabh Pant', 'IND'], ['Hardik Pandya', 'IND'], ['Ravindra Jadeja', 'IND'], ['Kuldeep Yadav', 'IND'],
  ['Jasprit Bumrah', 'IND'], ['Mohammed Siraj', 'IND'], ['Arshdeep Singh', 'IND'],
  ['Travis Head', 'AUS'], ['Mitchell Marsh', 'AUS'], ['Steven Smith', 'AUS'], ['Marnus Labuschagne', 'AUS'],
  ['Glenn Maxwell', 'AUS'], ['Alex Carey', 'AUS'], ['Cameron Green', 'AUS'], ['Pat Cummins', 'AUS'],
  ['Mitchell Starc', 'AUS'], ['Adam Zampa', 'AUS'], ['Josh Hazlewood', 'AUS'],
  ['Ben Duckett', 'ENG'], ['Joe Root', 'ENG'], ['Harry Brook', 'ENG'], ['Ollie Pope', 'ENG'],
  ['Ben Stokes', 'ENG'], ['Liam Livingstone', 'ENG'], ['Sam Curran', 'ENG'], ['Chris Woakes', 'ENG'],
  ['Adil Rashid', 'ENG'], ['Mark Wood', 'ENG'], ['Reece Topley', 'ENG'],
  ['Temba Bavuma', 'RSA'], ['Quinton de Kock', 'RSA'], ['Aiden Markram', 'RSA'], ['Rassie van der Dussen', 'RSA'],
  ['David Miller', 'RSA'], ['Heinrich Klaasen', 'RSA'], ['Marco Jansen', 'RSA'], ['Kagiso Rabada', 'RSA'],
  ['Keshav Maharaj', 'RSA'], ['Anrich Nortje', 'RSA'], ['Tabraiz Shamsi', 'RSA'],
  ['Babar Azam', 'PAK'], ['Mohammad Rizwan', 'PAK'], ['Fakhar Zaman', 'PAK'], ['Saim Ayub', 'PAK'],
  ['Iftikhar Ahmed', 'PAK'], ['Shadab Khan', 'PAK'], ['Mohammad Nawaz', 'PAK'], ['Shaheen Afridi', 'PAK'],
  ['Haris Rauf', 'PAK'], ['Naseem Shah', 'PAK'], ['Abrar Ahmed', 'PAK'],
  ['Kane Williamson', 'NZ'], ['Devon Conway', 'NZ'], ['Finn Allen', 'NZ'], ['Daryl Mitchell', 'NZ'],
  ['Glenn Phillips', 'NZ'], ['Mark Chapman', 'NZ'], ['Mitchell Santner', 'NZ'], ['Tim Southee', 'NZ'],
  ['Trent Boult', 'NZ'], ['Lockie Ferguson', 'NZ'], ['Ish Sodhi', 'NZ'],
  ['Pathum Nissanka', 'SL'], ['Kusal Mendis', 'SL'], ['Kusal Perera', 'SL'], ['Charith Asalanka', 'SL'],
  ['Dhananjaya de Silva', 'SL'], ['Wanindu Hasaranga', 'SL'], ['Dasun Shanaka', 'SL'], ['Maheesh Theekshana', 'SL'],
  ['Dushmantha Chameera', 'SL'], ['Matheesha Pathirana', 'SL'], ['Lahiru Kumara', 'SL'],
  ['Brandon King', 'WI'], ['Kyle Mayers', 'WI'], ['Shai Hope', 'WI'], ['Nicholas Pooran', 'WI'],
  ['Rovman Powell', 'WI'], ['Sherfane Rutherford', 'WI'], ['Jason Holder', 'WI'], ['Romario Shepherd', 'WI'],
  ['Alzarri Joseph', 'WI'], ['Akeal Hosein', 'WI'], ['Gudakesh Motie', 'WI'],
];

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function nameHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// id: [name, teamCode, skin, hair, hairStyle, extras]
const PLAYERS = {
  'joe-root': ['Joe Root', 'ENG', '#f0c8a8', '#8a5a32', 'short', 'beard'],
  'harry-brook': ['Harry Brook', 'ENG', '#f2cbb0', '#6b4426', 'short', ''],
  'travis-head': ['Travis Head', 'AUS', '#edbf9e', '#7a4a2a', 'short', 'beard'],
  'temba-bavuma': ['Temba Bavuma', 'RSA', '#7a4a30', '#1c1410', 'short', 'beard'],
  'steven-smith': ['Steven Smith', 'AUS', '#edc3a4', '#5b3b22', 'short', 'stubble'],
  'rishabh-pant': ['Rishabh Pant', 'IND', '#c98e63', '#16120f', 'short', 'stubble'],
  'glenn-phillips': ['Glenn Phillips', 'NZ', '#e8b993', '#6d4b2b', 'short', 'beard'],
  'jasprit-bumrah': ['Jasprit Bumrah', 'IND', '#c68b5f', '#171310', 'short', 'beard'],
  'ravindra-jadeja': ['Ravindra Jadeja', 'IND', '#c58a5e', '#17120e', 'short', 'beard'],
  'shaheen-afridi': ['Shaheen Afridi', 'PAK', '#d3a077', '#17120e', 'short', 'stubble'],
  'kagiso-rabada': ['Kagiso Rabada', 'RSA', '#6f422c', '#14100d', 'short', 'stubble'],
  'smriti-mandhana': ['Smriti Mandhana', 'IND', '#e3b18c', '#1d1512', 'long', ''],
  'laura-wolvaardt': ['Laura Wolvaardt', 'RSA', '#f2cfb1', '#8b5d33', 'long', ''],
  'phoebe-litchfield': ['Phoebe Litchfield', 'AUS', '#f3d0b4', '#a8753d', 'pony', ''],
  'hayley-matthews': ['Hayley Matthews', 'WI', '#8a5638', '#1c1410', 'bun', ''],
  'maddy-green': ['Maddy Green', 'NZ', '#f0c7a6', '#8c6137', 'pony', ''],
  'harmanpreet-kaur': ['Harmanpreet Kaur', 'IND', '#c98f64', '#17120e', 'bun', ''],
  'beth-mooney': ['Beth Mooney', 'AUS', '#f1c9a9', '#9a6c3d', 'pony', ''],
  'sophie-ecclestone': ['Sophie Ecclestone', 'ENG', '#f4d2b8', '#9c7040', 'pony', ''],
  'deepti-sharma': ['Deepti Sharma', 'IND', '#d6a079', '#191310', 'bun', ''],
};

function initials(name) {
  const parts = name.split(' ');
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function hairShape(style, hair, dark) {
  if (style === 'long') {
    return `
      <path d="M96 150c-4-58 26-94 64-94s68 36 64 94l8 92h-30l-10-108c-12 12-52 14-68 0l-10 108H84z" fill="${hair}"/>
      <path d="M104 132c8-34 28-52 56-52s48 18 56 52c-18-16-40-22-56-22s-38 6-56 22z" fill="${dark}"/>`;
  }
  if (style === 'bun') {
    return `
      <circle cx="160" cy="58" r="30" fill="${hair}"/>
      <path d="M98 146c0-52 26-86 62-86s62 34 62 86c-14-24-36-38-62-38s-48 14-62 38z" fill="${hair}"/>
      <path d="M108 126c12-24 28-36 52-36s40 12 52 36c-16-12-34-18-52-18s-36 6-52 18z" fill="${dark}"/>`;
  }
  if (style === 'pony') {
    return `
      <path d="M196 116c30 10 36 48 22 88-10-26-16-42-34-54z" fill="${hair}"/>
      <path d="M98 150c0-54 26-90 62-90s62 36 62 90c-16-26-36-42-62-42s-46 16-62 42z" fill="${hair}"/>
      <path d="M108 128c12-26 28-40 52-40s40 14 52 40c-16-14-34-20-52-20s-36 6-52 20z" fill="${dark}"/>`;
  }
  return `
    <path d="M96 152c-2-56 26-94 64-94s66 38 64 94c-12-30-34-46-64-46s-52 16-64 46z" fill="${hair}"/>
    <path d="M108 128c12-24 28-38 52-38s40 14 52 38c-16-12-34-18-52-18s-36 6-52 18z" fill="${dark}"/>`;
}

function faceExtras(extras) {
  const stubble = extras === 'beard' || extras === 'stubble'
    ? `<path d="M116 152c4 34 20 52 44 52s40-18 44-52c-10 22-24 32-44 32s-34-10-44-32z" fill="#2a1c14" opacity="${extras === 'beard' ? 0.4 : 0.18}"/>`
    : '';
  const mouth = `<path d="M146 176c8 6 20 6 28 0" stroke="#7a3b2c" stroke-width="4" stroke-linecap="round" fill="none"/>`;
  return `
    <path d="M126 140c8-6 20-6 28 0M166 140c8-6 20-6 28 0" stroke="#2b1c13" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.8"/>
    <ellipse cx="140" cy="152" rx="5" ry="5" fill="#24170f"/>
    <ellipse cx="180" cy="152" rx="5" ry="5" fill="#24170f"/>
    <path d="M160 154v14" stroke="#b47b58" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
    ${stubble}
    ${mouth}`;
}

function writeAvatar(id, name, teamCode, skin, hair, hairStyle, extras, options = {}) {
  const team = TEAMS[teamCode];
  const dark = hair;
  const staff = options.staff === true;
  const fileName = options.fileName ?? `${id}.svg`;
  const jersey = staff ? '#33424d' : team.jersey;
  const trim = staff ? '#d7e1e8' : team.trim;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" role="img" aria-label="Illustrated portrait of ${name}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${team.a}"/>
      <stop offset="1" stop-color="${team.b}"/>
    </linearGradient>
    <linearGradient id="jersey" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${jersey}" stop-opacity="0.98"/>
      <stop offset="1" stop-color="${jersey}" stop-opacity="0.82"/>
    </linearGradient>
  </defs>
  <rect width="320" height="320" rx="36" fill="url(#bg)"/>
  <circle cx="268" cy="52" r="92" fill="#ffffff" opacity="0.06"/>
  <circle cx="42" cy="250" r="80" fill="#000000" opacity="0.10"/>
  <path d="M52 320c8-68 46-100 108-100s100 32 108 100z" fill="url(#jersey)"/>
  <path d="M122 228c8 22 22 34 38 34s30-12 38-34l-10-10-28 16-28-16z" fill="${trim}" opacity="0.9"/>
  <path d="M136 216h48v38c0 18-10 28-24 28s-24-10-24-28z" fill="${skin}"/>
  <path d="M94 244c14-14 30-22 50-24l16 18 16-18c20 2 36 10 50 24l-12 18c-14-10-28-16-42-18l-12 16-12-16c-14 2-28 8-42 18z" fill="${trim}" opacity="0.75"/>
  <ellipse cx="160" cy="142" rx="62" ry="72" fill="${skin}"/>
  <ellipse cx="99" cy="148" rx="12" ry="18" fill="${skin}"/>
  <ellipse cx="221" cy="148" rx="12" ry="18" fill="${skin}"/>
  ${hairShape(hairStyle, hair, dark)}
  ${faceExtras(extras)}
  <g opacity="0.92">
    <rect x="18" y="278" width="58" height="28" rx="14" fill="#07131a" opacity="0.55"/>
    <text x="47" y="297" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#ffffff">${initials(name)}</text>
  </g>
</svg>
`;
  writeFileSync(join(OUT, fileName), svg, 'utf8');
}

for (const [id, [name, teamCode, skin, hair, hairStyle, extras]] of Object.entries(PLAYERS)) {
  writeAvatar(id, name, teamCode, skin, hair, hairStyle, extras);
}

const SKINS = ['#f2cbb0', '#e8b993', '#d3a077', '#c98e63', '#a36b45', '#8a5638', '#7a4a30', '#6f422c'];
const HAIRS = ['#16120f', '#1c1410', '#2b1a10', '#3a2414', '#5b3b22', '#6d4b2b', '#8a5a32'];
const EXTRAS = ['', 'stubble', 'beard'];
let extraCount = 0;
for (const [name, teamCode] of SQUAD_PLAYERS) {
  const id = slug(name);
  if (existsSync(join(OUT, `${id}.svg`))) continue;
  const hash = nameHash(id);
  const skin = SKINS[hash % SKINS.length];
  const hair = HAIRS[(hash >>> 3) % HAIRS.length];
  const extras = EXTRAS[(hash >>> 7) % EXTRAS.length];
  writeAvatar(id, name, teamCode, skin, hair, 'short', extras);
  extraCount += 1;
}
// Bench players from every team squad page without a portrait yet.
const FEMALE_STYLES = ['long', 'bun', 'pony'];
let benchCount = 0;
for (const [teamId, rows] of Object.entries(EXTRA_SQUADS)) {
  const teamCode = TEAM_CODES[teamId];
  if (!teamCode || !TEAMS[teamCode]) continue;
  const isWomen = teamId.endsWith('-women');
  for (const [name] of rows) {
    const id = slug(name);
    if (existsSync(join(OUT, `${id}.svg`))) continue;
    const hash = nameHash(`${id}:${teamId}`);
    const skin = SKINS[hash % SKINS.length];
    const hair = HAIRS[(hash >>> 3) % HAIRS.length];
    const extras = EXTRAS[(hash >>> 7) % EXTRAS.length];
    const style = isWomen ? FEMALE_STYLES[hash % FEMALE_STYLES.length] : 'short';
    writeAvatar(id, name, teamCode, skin, hair, style, extras);
    benchCount += 1;
  }
}

// Support staff portraits for every team page.
let staffCount = 0;
for (const { teamId, name } of allStaffMembers()) {
  const teamCode = TEAM_CODES[teamId];
  if (!teamCode || !TEAMS[teamCode]) continue;
  const imagePath = staffImagePath(teamId, name);
  const fileName = imagePath.replace(/^\/players\//, '');
  if (existsSync(join(OUT, fileName))) continue;
  const hash = nameHash(`staff:${teamId}:${name}`);
  const skin = SKINS[hash % SKINS.length];
  const hair = HAIRS[(hash >>> 3) % HAIRS.length];
  const extras = EXTRAS[(hash >>> 7) % EXTRAS.length];
  const style = hash % 3 === 0 ? FEMALE_STYLES[(hash >>> 5) % FEMALE_STYLES.length] : 'short';
  writeAvatar('staff', name, teamCode, skin, hair, style, extras, { staff: true, fileName });
  staffCount += 1;
}

console.log(`Wrote ${Object.keys(PLAYERS).length} player avatars, ${extraCount} squad avatars, ${benchCount} bench avatars and ${staffCount} staff avatars to public/players`);
