import type { MatchSquads, MatchSquadTeam, SquadPlayer } from '../../shared/types';
import { listPlayerProfiles } from './cricketData';
import { TEAM_XI } from './teamXi';

/** Curated profiles by lower-case name, so squad members with a profile keep their portrait and link. */
const profilesByName = new Map(
  listPlayerProfiles().map((profile) => [profile.name.toLowerCase(), profile]),
);

function buildTeam(team: string): MatchSquadTeam | null {
  const xi = TEAM_XI[team];
  if (!xi) return null;
  const players: SquadPlayer[] = xi.players.map((item) => {
    const profile = profilesByName.get(item.name.toLowerCase());
    return {
      name: item.name,
      role: item.role,
      ...(item.captain ? { captain: true } : {}),
      ...(item.keeper ? { keeper: true } : {}),
      image: profile?.image ?? null,
      playerId: profile?.id ?? null,
    };
  });
  return { team, shortName: xi.shortName, players };
}

/** Playing XIs for a match when both teams have curated squads. */
export function getMatchSquads(homeTeam: string, awayTeam: string): MatchSquads | null {
  const home = buildTeam(homeTeam);
  const away = buildTeam(awayTeam);
  if (!home || !away) return null;
  return { home, away };
}

/** Playing XI names in batting order, used for the demo match seeds. */
export function squadNames(team: string): string[] {
  return (TEAM_XI[team]?.players ?? []).map((player) => player.name);
}
