import { useEffect, useState } from 'react';
import type { MatchSquads } from '../../shared/types';
import { api } from './api';
import { handleNavClick } from './router';
import { initials } from './utils';

interface SquadsBoardProps {
  squads: MatchSquads;
}

/** Both playing XIs side by side, with portrait, role and captain or keeper marks. */
export function SquadsBoard({ squads }: SquadsBoardProps) {
  const teams = [squads.home, squads.away];
  return (
    <div className="squads-board">
      <div className="squads-team-bar">
        <span className="squads-team-side">
          <span className="team-code">{squads.home.shortName}</span>
          <span className="squads-team-label">{squads.home.team}</span>
        </span>
        <span className="squads-vs" aria-hidden="true">vs</span>
        <span className="squads-team-side is-away">
          <span className="squads-team-label">{squads.away.team}</span>
          <span className="team-code">{squads.away.shortName}</span>
        </span>
      </div>
      <div className="squads-columns">
        {teams.map((team) => (
          <div className="squads-team" key={team.team}>
            <h4 className="sr-only">{team.team} line-up</h4>
            <ul className="squads-list">
              {team.players.map((player) => {
                const profilePath = player.playerId ? `/players/${encodeURIComponent(player.playerId)}` : null;
                return (
                  <li className="squads-player" key={player.name}>
                    {player.image ? (
                      <img
                        className="squads-avatar"
                        src={player.image}
                        alt=""
                        width={44}
                        height={44}
                        loading="lazy"
                      />
                    ) : (
                      <span className="squads-avatar squads-avatar-text" aria-hidden="true">{initials(player.name)}</span>
                    )}
                    <span className="squads-copy">
                      <span className="squads-name-line">
                        {profilePath ? (
                          <a
                            className="squads-name-link"
                            href={profilePath}
                            onClick={(event) => handleNavClick(event, profilePath)}
                          >
                            {player.name}
                          </a>
                        ) : (
                          <span>{player.name}</span>
                        )}
                        {player.captain && <span className="squads-tag">(C)</span>}
                        {player.keeper && <span className="squads-tag">(WK)</span>}
                      </span>
                      <span className="squads-role">{player.role}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

interface MatchSquadsPanelProps {
  matchId: string;
}

/** Loads and shows both playing XIs for one live match. */
export function MatchSquadsPanel({ matchId }: MatchSquadsPanelProps) {
  const [squads, setSquads] = useState<MatchSquads | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSquads(null);
    setError(null);
    api.matchSquads(matchId)
      .then((res) => {
        if (!cancelled) setSquads(res.squads);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the squads right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId]);

  return (
    <section className="panel squads-panel" aria-label="Playing XI">
      <div className="panel-head">
        <h2 className="panel-title">Playing XI</h2>
      </div>
      {loading ? (
        <div className="skeleton skeleton-panel skeleton-tall" />
      ) : error || !squads ? (
        <p className="series-empty">{error || 'Squads are not in the demo snapshot for this match.'}</p>
      ) : (
        <>
          <SquadsBoard squads={squads} />
          <p className="summary-note">Sample squads from the curated demo snapshot.</p>
        </>
      )}
    </section>
  );
}
