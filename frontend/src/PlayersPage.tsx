import { useEffect, useMemo, useState } from 'react';
import type { PlayerGender, PlayerSummary } from '../../shared/types';
import { api } from './api';
import { handleNavClick } from './router';

/** Searchable player list with photos, team and role. Tapping a player opens the profile. */
export function PlayersPage() {
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [query, setQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | PlayerGender>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.players()
      .then((res) => {
        if (cancelled) return;
        setPlayers(res.players);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the player list right now.');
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
    return players.filter((player) => {
      if (genderFilter !== 'all' && player.gender !== genderFilter) return false;
      if (!needle) return true;
      return `${player.name} ${player.team} ${player.role}`.toLowerCase().includes(needle);
    });
  }, [players, query, genderFilter]);

  return (
    <div className="page players-page">
      <header className="page-head">
        <span className="eyebrow">Players</span>
        <h1 className="page-title">Find your favourite player</h1>
        <p className="page-copy">Search by name, team or role. Tap a player to open the profile, ICC rankings, recent form and career numbers.</p>
      </header>

      <div className="player-search-bar">
        <div className="player-search-field">
          <label className="sr-only" htmlFor="player-search">Search players by name, team or role</label>
          <input
            id="player-search"
            type="search"
            className="text-input player-search-input"
            placeholder="Search player or team, for example Joe Root"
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
        <div className="segmented" role="group" aria-label="Filter players by gender">
          {(['all', 'men', 'women'] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={`segmented-button ${genderFilter === item ? 'is-active' : ''}`}
              aria-pressed={genderFilter === item}
              onClick={() => setGenderFilter(item)}
            >
              {item === 'all' ? 'All' : item === 'men' ? 'Men' : 'Women'}
            </button>
          ))}
        </div>
      </div>

      {!loading && !error && (
        <p className="player-count" role="status">
          {filtered.length} player{filtered.length === 1 ? '' : 's'}{query.trim() ? ` for “${query.trim()}”` : ''}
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
          <p className="empty-title">No players found</p>
          <p className="empty-copy">Try another name or team. This demo has a curated list of {players.length} players.</p>
          <div className="page-more">
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => { setQuery(''); setGenderFilter('all'); }}
            >
              Clear search
            </button>
          </div>
        </div>
      ) : (
        <ul className="player-grid" aria-label="Players">
          {filtered.map((player) => {
            const path = `/players/${encodeURIComponent(player.id)}`;
            return (
              <li key={player.id}>
                <a
                  className="player-card"
                  href={path}
                  onClick={(event) => handleNavClick(event, path)}
                >
                  <img className="player-card-photo" src={player.image} alt="" width={64} height={64} loading="lazy" />
                  <span className="player-card-info">
                    <span className="player-card-name">{player.name}</span>
                    <span className="player-card-meta">{player.team} · {player.role}</span>
                    <span className="player-gender-chip">{player.gender === 'men' ? "Men's" : "Women's"}</span>
                  </span>
                  <span className="player-card-open" aria-hidden="true">→</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <div className="page-more">
        <a className="button button-ghost button-sm" href="/rankings" onClick={(event) => handleNavClick(event, '/rankings')}>
          View ICC rankings
        </a>
      </div>
    </div>
  );
}
