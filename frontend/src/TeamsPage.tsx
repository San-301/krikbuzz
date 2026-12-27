import { useEffect, useMemo, useState } from 'react';
import type { TeamCategory, TeamSummary } from '../../shared/types';
import { api } from './api';
import { handleNavClick } from './router';

const CATEGORY_ORDER: Array<{ id: TeamCategory; label: string; copy: string }> = [
  { id: 'test', label: 'Test teams', copy: 'Full-member nations that play Test cricket.' },
  { id: 'associate', label: 'Associate teams', copy: 'Top Associate nations from around the world.' },
  { id: 'women', label: "Women's teams", copy: 'Leading women’s international sides.' },
];

/** Team directory: Test teams, Associate teams and Women's teams. Tapping a team opens its page. */
export function TeamsPage() {
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.teams()
      .then((res) => {
        if (cancelled) return;
        setTeams(res.teams);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the team list right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return teams;
    return teams.filter((team) => `${team.name} ${team.shortName}`.toLowerCase().includes(needle));
  }, [teams, query]);

  return (
    <div className="page teams-page">
      <header className="page-head">
        <span className="eyebrow">Teams</span>
        <h1 className="page-title">Teams</h1>
        <p className="page-copy">Find Test teams, Associate teams and women’s teams. Tap a team to see its squad, schedule, results and stats.</p>
      </header>

      <div className="player-search-bar">
        <div className="player-search-field">
          <label className="sr-only" htmlFor="team-search">Search teams by name</label>
          <input
            id="team-search"
            type="search"
            className="text-input player-search-input"
            placeholder="Search team, for example India or Nepal"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
          {query && (
            <button type="button" className="button button-ghost button-sm player-search-clear" onClick={() => setQuery('')}>
              Clear
            </button>
          )}
        </div>
      </div>

      {!loading && !error && (
        <p className="player-count" role="status">
          {filtered.length} team{filtered.length === 1 ? '' : 's'}{query.trim() ? ` for “${query.trim()}”` : ''}
        </p>
      )}

      {loading ? (
        <div className="page-loading">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel" />
        </div>
      ) : error ? (
        <p className="inline-error" role="alert">{error}</p>
      ) : filtered.length === 0 ? (
        <div className="panel empty-state">
          <p className="empty-title">No teams found</p>
          <p className="empty-copy">Try another team name. This demo has a curated list of {teams.length} teams.</p>
          <div className="page-more">
            <button type="button" className="button button-ghost button-sm" onClick={() => setQuery('')}>
              Clear search
            </button>
          </div>
        </div>
      ) : (
        CATEGORY_ORDER.map((category) => {
          const list = filtered.filter((team) => team.category === category.id);
          if (list.length === 0) return null;
          return (
            <section className="team-category" key={category.id} aria-labelledby={`team-cat-${category.id}`}>
              <div className="team-category-head">
                <h2 className="team-category-title" id={`team-cat-${category.id}`}>
                  {category.label}
                  <span className="team-category-count">{list.length}</span>
                </h2>
                <p className="team-category-copy">{category.copy}</p>
              </div>
              <ul className="teams-grid" aria-label={category.label}>
                {list.map((team) => {
                  const path = `/teams/${encodeURIComponent(team.id)}`;
                  return (
                    <li key={team.id}>
                      <a className="team-card" href={path} onClick={(event) => handleNavClick(event, path)}>
                        <span className="team-code" aria-hidden="true">{team.shortName}</span>
                        <span className="team-card-info">
                          <span className="team-card-name">{team.name}</span>
                          <span className="team-card-meta">{team.format} · {team.squadSize} in squad</span>
                        </span>
                        <span className="team-card-open" aria-hidden="true">→</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      <div className="page-more">
        <a className="button button-ghost button-sm" href="/players" onClick={(event) => handleNavClick(event, '/players')}>
          Search players
        </a>
      </div>
    </div>
  );
}
