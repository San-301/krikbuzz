import { useEffect, useState } from 'react';
import type {
  PlayerGender,
  RankingCategory,
  RankingFormat,
  RankingsResponse,
} from '../../shared/types';
import { api } from './api';
import { handleNavClick } from './router';

const CATEGORIES: Array<{ id: RankingCategory; label: string }> = [
  { id: 'batting', label: 'Batting' },
  { id: 'bowling', label: 'Bowling' },
  { id: 'all-rounder', label: 'All-rounder' },
];

const FORMATS_BY_GENDER: Record<PlayerGender, RankingFormat[]> = {
  men: ['Test', 'ODI', 'T20I'],
  women: ['ODI', 'T20I'],
};

function changeLabel(change: number): string {
  if (change > 0) return `Up ${change}`;
  if (change < 0) return `Down ${Math.abs(change)}`;
  return 'No change';
}

/** ICC-style rankings for men and women, filterable by category and format. */
export function RankingsPage() {
  const [gender, setGender] = useState<PlayerGender>('men');
  const [category, setCategory] = useState<RankingCategory>('batting');
  const [format, setFormat] = useState<RankingFormat>('Test');
  const [data, setData] = useState<RankingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formats = FORMATS_BY_GENDER[gender];

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.rankings({ gender, format, category })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Could not load the rankings right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gender, format, category]);

  const selectGender = (next: PlayerGender) => {
    setGender(next);
    if (!FORMATS_BY_GENDER[next].includes(format)) setFormat(FORMATS_BY_GENDER[next][0]);
  };

  const categoryLabel = CATEGORIES.find((item) => item.id === category)?.label ?? category;
  const formatLabel = format === 'T20I' ? 'T20I' : format;

  return (
    <div className="page rankings-page">
      <header className="page-head">
        <span className="eyebrow">ICC Rankings</span>
        <h1 className="page-title">ICC rankings for men and women</h1>
        <p className="page-copy">Top batters, bowlers and all-rounders by format. Tap a player to open the full profile, form and career numbers.</p>
      </header>

      <div className="rank-toolbar">
        <div className="segmented" role="group" aria-label="Choose men or women rankings">
          <button
            type="button"
            className={`segmented-button ${gender === 'men' ? 'is-active' : ''}`}
            aria-pressed={gender === 'men'}
            onClick={() => selectGender('men')}
          >
            Men
          </button>
          <button
            type="button"
            className={`segmented-button ${gender === 'women' ? 'is-active' : ''}`}
            aria-pressed={gender === 'women'}
            onClick={() => selectGender('women')}
          >
            Women
          </button>
        </div>
        <a
          className="button button-ghost button-sm rank-player-link"
          href="/players"
          onClick={(event) => handleNavClick(event, '/players')}
        >
          Search players →
        </a>
      </div>

      <div className="rank-filters">
        <div className="rank-category-tabs" role="group" aria-label="Ranking category">
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rank-category ${category === item.id ? 'is-active' : ''}`}
              aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="format-pills" role="group" aria-label="Ranking format">
          {formats.map((item) => (
            <button
              key={item}
              type="button"
              className={`format-pill ${format === item ? 'is-active' : ''}`}
              aria-pressed={format === item}
              onClick={() => setFormat(item)}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <section className="panel ranking-panel" aria-labelledby="ranking-title">
        <div className="panel-head ranking-head">
          <div>
            <h2 id="ranking-title" className="panel-title">
              ICC {gender === 'men' ? "men's" : "women's"} {formatLabel} {categoryLabel.toLowerCase()} rankings
            </h2>
            {data && <p className="ranking-updated">{data.updatedAt}</p>}
          </div>
          <span className="source-chip source-instant">Demo snapshot</span>
        </div>

        {loading && !data ? (
          <p className="mini-empty">Loading rankings…</p>
        ) : error ? (
          <p className="inline-error" role="alert">{error}</p>
        ) : !data || data.rankings.length === 0 ? (
          <div className="empty-state empty-state-compact">
            <p className="empty-title">No ranked players in this view</p>
            <p className="empty-copy">Choose another category or format.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="rank-table">
              <caption className="sr-only">
                ICC {gender} {formatLabel} {categoryLabel.toLowerCase()} rankings
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="rank-col-rank">Rank</th>
                  <th scope="col" className="rank-col-player">Player</th>
                  <th scope="col" className="rank-col-points">Points</th>
                </tr>
              </thead>
              <tbody>
                {data.rankings.map((row) => (
                  <tr key={row.playerId} className={row.rank <= 3 ? `rank-top rank-top-${row.rank}` : ''}>
                    <td className="rank-col-rank">
                      <span className="rank-number">{row.rank}</span>
                      <span
                        className={`rank-change ${row.change > 0 ? 'is-up' : row.change < 0 ? 'is-down' : 'is-flat'}`}
                        aria-label={changeLabel(row.change)}
                        title={changeLabel(row.change)}
                      >
                        {row.change > 0 ? `▲ ${row.change}` : row.change < 0 ? `▼ ${Math.abs(row.change)}` : '—'}
                      </span>
                    </td>
                    <td className="rank-col-player">
                      <a
                        className="rank-player"
                        href={`/players/${encodeURIComponent(row.playerId)}`}
                        onClick={(event) => handleNavClick(event, `/players/${encodeURIComponent(row.playerId)}`)}
                      >
                        <img className="rank-avatar" src={row.image} alt="" width={44} height={44} loading="lazy" />
                        <span className="rank-player-copy">
                          <span className="rank-player-name">{row.name}</span>
                          <span className="rank-player-team">{row.team}</span>
                        </span>
                      </a>
                    </td>
                    <td className="rank-col-points">
                      <strong>{row.points}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="summary-note ranking-note">
          Curated competition snapshot. This is sample data for the demo, not a live ICC feed.
        </p>
      </section>
    </div>
  );
}
