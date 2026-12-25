export interface DemoMatchSeed {
  id: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  format: string;
  maxOvers: number;
  homePlayers: string[];
  awayPlayers: string[];
}

export const DEMO_MATCH_ID = 'demo';

export const DEMO_MATCH: DemoMatchSeed = {
  id: DEMO_MATCH_ID,
  title: 'India vs Australia · Live Demo',
  homeTeam: 'India',
  awayTeam: 'Australia',
  venue: 'Wankhede Stadium, Mumbai',
  format: 'Krikbuzz T10',
  maxOvers: 10,
  homePlayers: [
    'Aarav Mehta',
    'Rohan Iyer',
    'Vikram Singh',
    'Dev Kapoor',
    'Arjun Rao',
    'Kabir Nair',
    'Ishaan Verma',
    'Neel Joshi',
    'Rahul Desai',
    'Aditya Kulkarni',
    'Yash Patel',
  ],
  awayPlayers: [
    'Liam Carter',
    'Noah Wilson',
    'Jack Mitchell',
    'Ethan Clarke',
    'Oliver Hayes',
    'Mason Reid',
    'Lucas Bennett',
    'Cooper Shaw',
    'Hunter Price',
    'Dylan Brooks',
    'Zane Foster',
  ],
};
