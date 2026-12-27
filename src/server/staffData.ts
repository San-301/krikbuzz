/**
 * Sample support staff for every team page.
 * Head coaches follow the team profile; other roles mix curated demo names with
 * deterministic sample names. All of this is demo snapshot data, not a live feed.
 */

export interface StaffSeed {
  role: string;
  name: string;
}

const TEAM_COACHES: Record<string, string> = {
  india: 'Gautam Gambhir',
  australia: 'Andrew McDonald',
  england: 'Brendon McCullum',
  pakistan: 'Aaqib Javed',
  'south-africa': 'Shukri Conrad',
  'new-zealand': 'Rob Walter',
  'sri-lanka': 'Sanath Jayasuriya',
  'west-indies': 'Daren Sammy',
  bangladesh: 'Phil Simmons',
  afghanistan: 'Jonathan Trott',
  ireland: 'Heinrich Malan',
  zimbabwe: 'Justin Sammons',
  nepal: 'Monty Desai',
  netherlands: 'Ryan Cook',
  scotland: 'Doug Watson',
  uae: 'Lalchand Rajput',
  oman: 'Duleep Mendis',
  namibia: 'Pierre de Bruyn',
  uganda: 'Abhay Sharma',
  usa: 'Stuart Law',
  canada: 'Kieron Pollard',
  'papua-new-guinea': 'Tatenda Taibu',
  'india-women': 'Amol Muzumdar',
  'australia-women': 'Shelley Nitschke',
  'england-women': 'Jon Lewis',
  'south-africa-women': 'Mandy Yachad',
  'new-zealand-women': 'Ben Sawyer',
  'west-indies-women': 'Shane Deitz',
};

const EXTRA_ROLES = [
  'Assistant Coach',
  'Batting Coach',
  'Bowling Coach',
  'Fielding Coach',
  'Physiotherapist',
  'Strength & Conditioning Trainer',
  'Team Analyst',
  'Team Manager',
] as const;

const CURATED_STAFF: Record<string, Record<string, string>> = {
  india: {
    'Assistant Coach': 'Abhishek Nayar',
    'Batting Coach': 'Sitanshu Kotak',
    'Bowling Coach': 'Morne Morkel',
    'Fielding Coach': 'T Dilip',
    Physiotherapist: 'Nitin Patel',
    'Strength & Conditioning Trainer': 'Soham Desai',
  },
  australia: {
    'Assistant Coach': 'Andre Borovec',
    'Batting Coach': 'Michael Di Venuto',
    'Bowling Coach': 'Adam Griffith',
    'Fielding Coach': 'Ryan Harris',
    Physiotherapist: 'Nick Jones',
    'Strength & Conditioning Trainer': 'Aaron Holt',
  },
  england: {
    'Assistant Coach': 'Paul Collingwood',
    'Batting Coach': 'Marcus Trescothick',
    'Bowling Coach': 'David Saker',
    'Fielding Coach': 'Carl Hopkinson',
    Physiotherapist: 'Ben Langley',
    'Strength & Conditioning Trainer': 'Rob Ahmun',
  },
  'south-africa': {
    'Assistant Coach': 'JP Duminy',
    'Batting Coach': 'Ashwell Prince',
    'Bowling Coach': 'Robbie Pienaar',
    'Fielding Coach': 'Wandile Gwavu',
    Physiotherapist: 'Riaan van Zyl',
    'Strength & Conditioning Trainer': 'Tumi Masekela',
  },
  pakistan: {
    'Assistant Coach': 'Azhar Mahmood',
    'Batting Coach': 'Younis Khan',
    'Bowling Coach': 'Waqar Younis',
    'Fielding Coach': 'Mohammad Wasim',
    Physiotherapist: 'Cliff Deacon',
    'Strength & Conditioning Trainer': 'Yasir Malik',
  },
  'new-zealand': {
    'Assistant Coach': 'Luke Ronchi',
    'Batting Coach': 'Gary Stead',
    'Bowling Coach': 'Shane Jurgensen',
    'Fielding Coach': 'James Pamment',
    Physiotherapist: 'Tom Walsh',
    'Strength & Conditioning Trainer': 'Chris Donaldson',
  },
  'sri-lanka': {
    'Assistant Coach': 'Ruwan Kalpage',
    'Batting Coach': 'Thilan Samaraweera',
    'Bowling Coach': 'Chaminda Vaas',
    'Fielding Coach': 'Nuwan Kulasekara',
    Physiotherapist: 'Dilshan Fonseka',
    'Strength & Conditioning Trainer': 'Nalin Ratnayake',
  },
  'west-indies': {
    'Assistant Coach': 'Jimmy Adams',
    'Batting Coach': 'Floyd Reifer',
    'Bowling Coach': 'Corey Collymore',
    'Fielding Coach': 'Rayon Griffith',
    Physiotherapist: 'C.J. Clark',
    'Strength & Conditioning Trainer': 'Ronald Rogers',
  },
};

const STAFF_NAME_POOL = [
  'Daniel Carter', 'Marcus Reid', 'Owen Bennett', 'Liam Foster', 'Nathan Hughes',
  'Peter Walsh', 'Sam Whitfield', 'Ben Robertson', 'Tom Ashworth', 'Callum Price',
  'Ravi Menon', 'Arjun Deshpande', 'Sanjay Kulkarni', 'Nikhil Rao', 'Vikram Bhat',
  'Imran Qureshi', 'Salman Baig', 'Faisal Raza', 'Adnan Sheikh', 'Hamza Tariq',
  'Sipho Nkosi', 'Thabo Mokoena', 'Pieter van Wyk', 'Danie Botha', 'Ruan Pretorius',
  'Kusal Fernando', 'Dinesh Perera', 'Nuwan Silva', 'Chamara Jayasuriya', 'Kasun Bandara',
  'Devon Bailey', 'Andre Lewis', 'Kemar Charles', 'Shane Douglas', 'Darren Mitchell',
  'Anita Rao', 'Priya Nair', 'Sarah Thompson', 'Kate Williamson', 'Emma Clarke',
  'Megan Harris', 'Nicola Brown', 'Rachel Adams', 'Shalini Pillay', 'Ayesha Khan',
];

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function sampleStaffName(teamId: string, role: string, taken: Set<string>, attempt = 0): string {
  const index = hash(`${teamId}:${role}:${attempt}`) % STAFF_NAME_POOL.length;
  const name = STAFF_NAME_POOL[index];
  if (taken.has(name.toLowerCase())) return sampleStaffName(teamId, role, taken, attempt + 1);
  return name;
}

export function listStaffTeamIds(): string[] {
  return Object.keys(TEAM_COACHES);
}

/** Support staff for one team: Head Coach first, then the support roles. */
export function staffFor(teamId: string): StaffSeed[] {
  const coach = TEAM_COACHES[teamId];
  if (!coach) return [];
  const curated = CURATED_STAFF[teamId] ?? {};
  const taken = new Set([coach.toLowerCase()]);
  const staff: StaffSeed[] = [{ role: 'Head Coach', name: coach }];
  for (const role of EXTRA_ROLES) {
    const curatedName = curated[role];
    if (curatedName && !taken.has(curatedName.toLowerCase())) {
      taken.add(curatedName.toLowerCase());
      staff.push({ role, name: curatedName });
      continue;
    }
    const name = sampleStaffName(teamId, role, taken);
    taken.add(name.toLowerCase());
    staff.push({ role, name });
  }
  return staff;
}

/** All support staff rows across every team, used by the avatar generator. */
export function allStaffMembers(): Array<{ teamId: string; role: string; name: string }> {
  const rows: Array<{ teamId: string; role: string; name: string }> = [];
  for (const teamId of listStaffTeamIds()) {
    for (const member of staffFor(teamId)) rows.push({ teamId, ...member });
  }
  return rows;
}

export function staffImagePath(teamId: string, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `/players/staff-${teamId}-${slug}.svg`;
}
