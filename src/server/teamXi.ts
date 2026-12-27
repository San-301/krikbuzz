/**
 * Curated playing XIs for the eight teams used in the live demo matches and fixtures.
 * Names, roles and captain or keeper marks are sample data for the competition demo.
 */
export interface XiDef {
  name: string;
  role: string;
  captain?: boolean;
  keeper?: boolean;
}

export interface TeamXi {
  shortName: string;
  players: XiDef[];
}

export const TEAM_XI: Record<string, TeamXi> = {
  India: {
    shortName: 'IND',
    players: [
      { name: 'Rohit Sharma', role: 'Batter', captain: true },
      { name: 'Shubman Gill', role: 'Batter' },
      { name: 'Virat Kohli', role: 'Batter' },
      { name: 'Suryakumar Yadav', role: 'Batter' },
      { name: 'Rishabh Pant', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Hardik Pandya', role: 'All-rounder' },
      { name: 'Ravindra Jadeja', role: 'All-rounder' },
      { name: 'Kuldeep Yadav', role: 'Bowler' },
      { name: 'Jasprit Bumrah', role: 'Bowler' },
      { name: 'Mohammed Siraj', role: 'Bowler' },
      { name: 'Arshdeep Singh', role: 'Bowler' },
    ],
  },
  Australia: {
    shortName: 'AUS',
    players: [
      { name: 'Travis Head', role: 'Batter' },
      { name: 'Mitchell Marsh', role: 'All-rounder' },
      { name: 'Steven Smith', role: 'Batter' },
      { name: 'Marnus Labuschagne', role: 'Batter' },
      { name: 'Glenn Maxwell', role: 'All-rounder' },
      { name: 'Alex Carey', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Cameron Green', role: 'All-rounder' },
      { name: 'Pat Cummins', role: 'Bowler', captain: true },
      { name: 'Mitchell Starc', role: 'Bowler' },
      { name: 'Adam Zampa', role: 'Bowler' },
      { name: 'Josh Hazlewood', role: 'Bowler' },
    ],
  },
  England: {
    shortName: 'ENG',
    players: [
      { name: 'Ben Duckett', role: 'Batter' },
      { name: 'Joe Root', role: 'Batter' },
      { name: 'Harry Brook', role: 'Batter' },
      { name: 'Ollie Pope', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Ben Stokes', role: 'All-rounder', captain: true },
      { name: 'Liam Livingstone', role: 'All-rounder' },
      { name: 'Sam Curran', role: 'All-rounder' },
      { name: 'Chris Woakes', role: 'All-rounder' },
      { name: 'Adil Rashid', role: 'Bowler' },
      { name: 'Mark Wood', role: 'Bowler' },
      { name: 'Reece Topley', role: 'Bowler' },
    ],
  },
  'South Africa': {
    shortName: 'SA',
    players: [
      { name: 'Temba Bavuma', role: 'Batter', captain: true },
      { name: 'Quinton de Kock', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Aiden Markram', role: 'Batter' },
      { name: 'Rassie van der Dussen', role: 'Batter' },
      { name: 'David Miller', role: 'Batter' },
      { name: 'Heinrich Klaasen', role: 'Batter' },
      { name: 'Marco Jansen', role: 'All-rounder' },
      { name: 'Kagiso Rabada', role: 'Bowler' },
      { name: 'Keshav Maharaj', role: 'Bowler' },
      { name: 'Anrich Nortje', role: 'Bowler' },
      { name: 'Tabraiz Shamsi', role: 'Bowler' },
    ],
  },
  Pakistan: {
    shortName: 'PAK',
    players: [
      { name: 'Babar Azam', role: 'Batter', captain: true },
      { name: 'Mohammad Rizwan', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Fakhar Zaman', role: 'Batter' },
      { name: 'Saim Ayub', role: 'Batter' },
      { name: 'Iftikhar Ahmed', role: 'Batter' },
      { name: 'Shadab Khan', role: 'All-rounder' },
      { name: 'Mohammad Nawaz', role: 'All-rounder' },
      { name: 'Shaheen Afridi', role: 'Bowler' },
      { name: 'Haris Rauf', role: 'Bowler' },
      { name: 'Naseem Shah', role: 'Bowler' },
      { name: 'Abrar Ahmed', role: 'Bowler' },
    ],
  },
  'New Zealand': {
    shortName: 'NZ',
    players: [
      { name: 'Kane Williamson', role: 'Batter', captain: true },
      { name: 'Devon Conway', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Finn Allen', role: 'Batter' },
      { name: 'Daryl Mitchell', role: 'All-rounder' },
      { name: 'Glenn Phillips', role: 'All-rounder' },
      { name: 'Mark Chapman', role: 'Batter' },
      { name: 'Mitchell Santner', role: 'All-rounder' },
      { name: 'Tim Southee', role: 'Bowler' },
      { name: 'Trent Boult', role: 'Bowler' },
      { name: 'Lockie Ferguson', role: 'Bowler' },
      { name: 'Ish Sodhi', role: 'Bowler' },
    ],
  },
  'Sri Lanka': {
    shortName: 'SL',
    players: [
      { name: 'Pathum Nissanka', role: 'Batter' },
      { name: 'Kusal Mendis', role: 'Wicketkeeper Batter', keeper: true },
      { name: 'Kusal Perera', role: 'Batter' },
      { name: 'Charith Asalanka', role: 'Batter', captain: true },
      { name: 'Dhananjaya de Silva', role: 'All-rounder' },
      { name: 'Wanindu Hasaranga', role: 'All-rounder' },
      { name: 'Dasun Shanaka', role: 'All-rounder' },
      { name: 'Maheesh Theekshana', role: 'Bowler' },
      { name: 'Dushmantha Chameera', role: 'Bowler' },
      { name: 'Matheesha Pathirana', role: 'Bowler' },
      { name: 'Lahiru Kumara', role: 'Bowler' },
    ],
  },
  'West Indies': {
    shortName: 'WI',
    players: [
      { name: 'Brandon King', role: 'Batter' },
      { name: 'Kyle Mayers', role: 'All-rounder' },
      { name: 'Shai Hope', role: 'Wicketkeeper Batter', captain: true, keeper: true },
      { name: 'Nicholas Pooran', role: 'Wicketkeeper Batter' },
      { name: 'Rovman Powell', role: 'Batter' },
      { name: 'Sherfane Rutherford', role: 'Batter' },
      { name: 'Jason Holder', role: 'All-rounder' },
      { name: 'Romario Shepherd', role: 'All-rounder' },
      { name: 'Alzarri Joseph', role: 'Bowler' },
      { name: 'Akeal Hosein', role: 'Bowler' },
      { name: 'Gudakesh Motie', role: 'Bowler' },
    ],
  },
};

export function playerSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
