import { useEffect, useState } from 'react';
import type {
  BattingCareerRow,
  BowlingCareerRow,
  PlayerProfile,
  RankingCategory,
  RankingFormat,
} from '../../shared/types';
import { api } from './api';
import { handleNavClick } from './router';

interface PlayerProfilePageProps {
  playerId: string;
}

const CATEGORY_ORDER: Array<{ id: RankingCategory; label: string }> = [
  { id: 'batting', label: 'Batting' },
  { id: 'bowling', label: 'Bowling' },
  { id: 'all-rounder', label: 'All-rounder' },
];

const FORMAT_ORDER: RankingFormat[] = ['Test', 'ODI', 'T20I'];
const CAREER_FORMAT_ORDER = ['Test', 'ODI', 'T20I', 'IPL'];

function formatBirthDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function ageFromBorn(iso: string): number | null {
  const born = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - born.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - born.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < born.getUTCDate())) age -= 1;
  return age;
}

function careerFormats(batting: BattingCareerRow[], bowling: BowlingCareerRow[]): string[] {
  const present = new Set<string>([
    ...batting.map((row) => row.format),
    ...bowling.map((row) => row.format),
  ]);
  const ordered = CAREER_FORMAT_ORDER.filter((format) => present.has(format));
  for (const format of present) if (!ordered.includes(format)) ordered.push(format);
  return ordered;
}

/** Full player profile: bio, ICC rankings, recent form and career summaries. */
export function PlayerProfilePage({ playerId }: PlayerProfilePageProps) {
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<RankingCategory>('batting');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPlayer(null);
    setCategory('batting');
    api.player(playerId)
      .then((res) => {
        if (cancelled) return;
        setPlayer(res.player);
        const firstCategory = CATEGORY_ORDER.find((item) => res.player.rankings.some((row) => row.category === item.id));
        setCategory(firstCategory?.id ?? 'batting');
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this player right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  if (loading) {
    return (
      <div className="page player-page">
        <a className="back-link" href="/players" onClick={(event) => handleNavClick(event, '/players')}>← All players</a>
        <div className="page-loading">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel skeleton-tall" />
        </div>
      </div>
    );
  }

  if (error || !player) {
    return (
      <div className="page player-page">
        <a className="back-link" href="/players" onClick={(event) => handleNavClick(event, '/players')}>← All players</a>
        <div className="panel empty-state">
          <p className="empty-title">Player not found</p>
          <p className="empty-copy">{error || 'This player is not in the demo list yet.'}</p>
          <div className="page-more">
            <a className="button button-ghost button-sm" href="/players" onClick={(event) => handleNavClick(event, '/players')}>
              Search players
            </a>
          </div>
        </div>
      </div>
    );
  }

  const age = ageFromBorn(player.born);
  const availableCategories = CATEGORY_ORDER.filter((item) => player.rankings.some((row) => row.category === item.id));
  const activeCategory = availableCategories.some((item) => item.id === category) ? category : availableCategories[0]?.id;
  const rankingRows = player.rankings
    .filter((row) => row.category === activeCategory)
    .sort((a, b) => FORMAT_ORDER.indexOf(a.format) - FORMAT_ORDER.indexOf(b.format));

  const formats = careerFormats(player.battingCareer, player.bowlingCareer);
  const battingMetrics: Array<{ label: string; value: (row: BattingCareerRow) => string | number }> = [
    { label: 'Matches', value: (row) => row.matches },
    { label: 'Innings', value: (row) => row.innings },
    { label: 'Runs', value: (row) => row.runs },
    { label: 'Balls', value: (row) => row.balls },
    { label: 'Highest', value: (row) => row.highest },
    { label: 'Average', value: (row) => row.average.toFixed(2) },
    { label: 'SR', value: (row) => row.strikeRate.toFixed(2) },
  ];
  const bowlingMetrics: Array<{ label: string; value: (row: BowlingCareerRow) => string | number }> = [
    { label: 'Matches', value: (row) => row.matches },
    { label: 'Innings', value: (row) => row.innings },
    { label: 'Balls', value: (row) => row.balls },
    { label: 'Runs', value: (row) => row.runs },
    { label: 'Wickets', value: (row) => row.wickets },
    { label: 'Avg', value: (row) => row.average.toFixed(2) },
    { label: 'Econ', value: (row) => row.economy.toFixed(2) },
    { label: 'SR', value: (row) => row.strikeRate.toFixed(2) },
  ];

  return (
    <div className="page player-page">
      <a className="back-link" href="/players" onClick={(event) => handleNavClick(event, '/players')}>← All players</a>

      <header className="panel player-hero">
        <img
          className="player-hero-photo"
          src={player.image}
          alt={`Illustrated portrait of ${player.name}`}
          width={120}
          height={120}
        />
        <div className="player-hero-copy">
          <span className="eyebrow">{player.gender === 'men' ? "Men's player" : "Women's player"}</span>
          <h1 className="page-title player-hero-name">{player.name}</h1>
          <p className="team-chip">{player.team}</p>
          <p className="player-hero-role">{player.role}</p>
        </div>
        <a className="button button-ghost button-sm player-hero-rank-link" href="/rankings" onClick={(event) => handleNavClick(event, '/rankings')}>
          ICC rankings →
        </a>
      </header>

      <div className="player-layout">
        <aside className="player-side" aria-label={`${player.name} bio and rankings`}>
          <section className="panel player-bio" aria-labelledby="player-bio-title">
            <h2 id="player-bio-title" className="panel-title">Profile</h2>
            <dl className="bio-list">
              <div className="bio-row">
                <dt>Born</dt>
                <dd>{formatBirthDate(player.born)}{age !== null ? ` (${age} years)` : ''}</dd>
              </div>
              <div className="bio-row">
                <dt>Birth Place</dt>
                <dd>{player.birthPlace}</dd>
              </div>
              <div className="bio-row">
                <dt>Role</dt>
                <dd>{player.role}</dd>
              </div>
              <div className="bio-row">
                <dt>Batting Style</dt>
                <dd>{player.battingStyle}</dd>
              </div>
              <div className="bio-row">
                <dt>Bowling Style</dt>
                <dd>{player.bowlingStyle}</dd>
              </div>
            </dl>
          </section>

          <section className="panel player-rankings" aria-labelledby="player-rank-title">
            <h2 id="player-rank-title" className="panel-title player-section-title">ICC Rankings</h2>
            {availableCategories.length === 0 && (
              <p className="mini-empty">Not in the top ICC ranking tables for this demo snapshot.</p>
            )}
            {availableCategories.length > 0 && (
              <>
                <div className="player-rank-tabs" role="group" aria-label="Ranking category">
                  {availableCategories.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`player-rank-tab ${activeCategory === item.id ? 'is-active' : ''}`}
                      aria-pressed={activeCategory === item.id}
                      onClick={() => setCategory(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="table-scroll">
                  <table className="rank-table player-rank-table">
                    <caption className="sr-only">{player.name} ICC rankings</caption>
                    <thead>
                      <tr>
                        <th scope="col">Format</th>
                        <th scope="col">Current Rank</th>
                        <th scope="col">Best Rank</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankingRows.map((row) => (
                        <tr key={`${row.category}-${row.format}`}>
                          <th scope="row">{row.format === 'T20I' ? 'T20I' : row.format}</th>
                          <td>
                            <strong>{row.rank}</strong>
                            <span className={`rank-change ${row.change > 0 ? 'is-up' : row.change < 0 ? 'is-down' : 'is-flat'}`}>
                              {row.change > 0 ? `▲ ${row.change}` : row.change < 0 ? `▼ ${Math.abs(row.change)}` : '—'}
                            </span>
                          </td>
                          <td>{row.bestRank}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="summary-note player-rank-note">Current rank and best rank for {activeCategory === 'all-rounder' ? 'all-rounders' : activeCategory}.</p>
              </>
            )}
          </section>
        </aside>

        <div className="player-main">
          <div className="player-pair">
            <section className="panel player-form" aria-labelledby="batting-form-title">
              <h2 id="batting-form-title" className="panel-title player-section-title">Batting Form</h2>
              {player.battingForm.length === 0 ? (
                <p className="mini-empty">No recent batting data stored.</p>
              ) : (
                <div className="table-scroll">
                  <table className="rank-table form-table">
                    <caption className="sr-only">{player.name} recent batting form</caption>
                    <thead>
                      <tr>
                        <th scope="col">Score</th>
                        <th scope="col">Oppn.</th>
                        <th scope="col">Format</th>
                        <th scope="col">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {player.battingForm.map((row, index) => (
                        <tr key={`${row.date}-${index}`}>
                          <th scope="row">{row.stat}</th>
                          <td>{row.opponent}</td>
                          <td>{row.format}</td>
                          <td>{row.date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel player-form" aria-labelledby="bowling-form-title">
              <h2 id="bowling-form-title" className="panel-title player-section-title">Bowling Form</h2>
              {player.bowlingForm.length === 0 ? (
                <p className="mini-empty">No recent bowling data stored.</p>
              ) : (
                <div className="table-scroll">
                  <table className="rank-table form-table">
                    <caption className="sr-only">{player.name} recent bowling form</caption>
                    <thead>
                      <tr>
                        <th scope="col">Wickets</th>
                        <th scope="col">Oppn.</th>
                        <th scope="col">Format</th>
                        <th scope="col">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {player.bowlingForm.map((row, index) => (
                        <tr key={`${row.date}-${index}`}>
                          <th scope="row">{row.stat}</th>
                          <td>{row.opponent}</td>
                          <td>{row.format}</td>
                          <td>{row.date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="player-pair">
            <section className="panel player-career" aria-labelledby="batting-career-title">
              <h2 id="batting-career-title" className="panel-title player-section-title">Batting Career Summary</h2>
              {formats.length === 0 ? (
                <p className="mini-empty">No batting career data stored.</p>
              ) : (
                <div className="table-scroll">
                  <table className="rank-table career-table">
                    <caption className="sr-only">{player.name} batting career summary</caption>
                    <thead>
                      <tr>
                        <th scope="col">Batting</th>
                        {formats.map((format) => <th scope="col" key={format}>{format}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {battingMetrics.map((metric) => (
                        <tr key={metric.label}>
                          <th scope="row">{metric.label}</th>
                          {formats.map((format) => {
                            const row = player.battingCareer.find((item) => item.format === format);
                            return <td key={format}>{row ? metric.value(row) : '—'}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel player-career" aria-labelledby="bowling-career-title">
              <h2 id="bowling-career-title" className="panel-title player-section-title">Bowling Career Summary</h2>
              {formats.length === 0 || player.bowlingCareer.length === 0 ? (
                <p className="mini-empty">No bowling career data stored for this player.</p>
              ) : (
                <div className="table-scroll">
                  <table className="rank-table career-table">
                    <caption className="sr-only">{player.name} bowling career summary</caption>
                    <thead>
                      <tr>
                        <th scope="col">Bowling</th>
                        {formats.map((format) => <th scope="col" key={format}>{format}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {bowlingMetrics.map((metric) => (
                        <tr key={metric.label}>
                          <th scope="row">{metric.label}</th>
                          {formats.map((format) => {
                            const row = player.bowlingCareer.find((item) => item.format === format);
                            return <td key={format}>{row ? metric.value(row) : '—'}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <p className="summary-note player-data-note">
            Profile data is a curated competition snapshot, not a live feed. The portrait is a local Krikbuzz illustration.
          </p>
        </div>
      </div>
    </div>
  );
}
