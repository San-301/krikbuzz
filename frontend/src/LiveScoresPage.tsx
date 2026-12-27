import { useEffect, useState } from 'react';
import type { MatchSnapshot, ResultRecord, UpcomingFixture } from '../../shared/types';
import { api } from './api';
import { FixtureRow, LiveMatchCard, ResultCard } from './Cards';
import { handleNavClick, type ScoresTab } from './router';

interface LiveScoresPageProps {
  tab: ScoresTab;
  matches: MatchSnapshot[];
  loading: boolean;
  favouriteId: string;
  alertMatchIds: string[];
  onToggleReminder: (fixture: UpcomingFixture) => void;
}

const TABS: Array<{ id: ScoresTab; label: string; href: string }> = [
  { id: 'live', label: 'Live', href: '/scores/live' },
  { id: 'recent', label: 'Recent', href: '/scores/recent' },
  { id: 'upcoming', label: 'Upcoming', href: '/scores/upcoming' },
];

export function LiveScoresPage({ tab, matches, loading, favouriteId, alertMatchIds, onToggleReminder }: LiveScoresPageProps) {
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingFixture[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [seriesFilter, setSeriesFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [resultsRes, upcomingRes] = await Promise.all([api.results(100), api.upcoming()]);
        if (cancelled) return;
        setResults(resultsRes.results);
        setUpcoming(upcomingRes.upcoming);
        setDataError(null);
      } catch {
        if (!cancelled) setDataError('Could not load results and fixtures right now.');
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) void load();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const counts: Record<ScoresTab, number> = {
    live: matches.length,
    recent: results.length,
    upcoming: upcoming.length,
  };

  const seriesOptions = [...new Set(results.map((record) => record.seriesName))].sort();
  const teamOptions = [...new Set(results.flatMap((record) => [record.homeTeam, record.awayTeam]))].sort();
  const filteredResults = results.filter((record) => {
    if (seriesFilter !== 'all' && record.seriesName !== seriesFilter) return false;
    if (teamFilter !== 'all' && record.homeTeam !== teamFilter && record.awayTeam !== teamFilter) return false;
    return true;
  });

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">Live Scores</span>
        <h1 className="page-title">Scores, results and fixtures</h1>
        <p className="page-copy">Follow every live match, read recent results and see the next games with dates.</p>
      </header>

      <nav className="page-tabs" aria-label="Live scores sections">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <a
              key={item.id}
              className={`page-tab ${active ? 'is-active' : ''}`}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => handleNavClick(event, item.href)}
            >
              {item.label}
              <span className="page-tab-count">{counts[item.id]}</span>
            </a>
          );
        })}
      </nav>

      {dataError && tab !== 'live' && (
        <p className="page-note" role="status">{dataError}</p>
      )}

      {tab === 'live' && (
        <section className="page-section" aria-label="Live matches">
          {loading ? (
            <div className="page-loading">
              <div className="skeleton skeleton-panel" />
              <div className="skeleton skeleton-panel" />
            </div>
          ) : matches.length === 0 ? (
            <div className="panel empty-state">
              <p className="empty-title">No live matches right now</p>
              <p className="empty-copy">Check the Upcoming tab for the next fixtures and their dates.</p>
            </div>
          ) : (
            <ul className="live-match-list">
              {matches.map((match) => (
                <li key={match.id}>
                  <LiveMatchCard match={match} favourite={match.id === favouriteId} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'recent' && (
        <section className="page-section" aria-label="Recent results">
          {dataLoading ? (
            <div className="page-loading">
              <div className="skeleton skeleton-panel" />
            </div>
          ) : results.length === 0 ? (
            <div className="panel empty-state">
              <p className="empty-title">No recent results yet</p>
              <p className="empty-copy">Every finished match is saved here with its result and date. The live demo adds a result each time a match ends.</p>
            </div>
          ) : (
            <>
              <div className="results-filters" role="group" aria-label="Filter recent results">
                <label className="results-filter">
                  <span>Series</span>
                  <select value={seriesFilter} onChange={(event) => setSeriesFilter(event.target.value)}>
                    <option value="all">All series</option>
                    {seriesOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label className="results-filter">
                  <span>Team</span>
                  <select value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}>
                    <option value="all">All teams</option>
                    {teamOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <span className="results-count" role="status">
                  {filteredResults.length} of {results.length} result{results.length === 1 ? '' : 's'}
                </span>
                {(seriesFilter !== 'all' || teamFilter !== 'all') && (
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    onClick={() => { setSeriesFilter('all'); setTeamFilter('all'); }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
              {filteredResults.length === 0 ? (
                <div className="panel empty-state">
                  <p className="empty-title">No results match these filters</p>
                  <p className="empty-copy">Choose another series or team, or clear the filters.</p>
                </div>
              ) : (
                <ul className="result-list">
                  {filteredResults.map((record) => (
                    <li key={record.id}>
                      <ResultCard record={record} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'upcoming' && (
        <section className="page-section" aria-label="Upcoming fixtures">
          {dataLoading ? (
            <div className="page-loading">
              <div className="skeleton skeleton-panel" />
            </div>
          ) : upcoming.length === 0 ? (
            <div className="panel empty-state">
              <p className="empty-title">No upcoming fixtures yet</p>
              <p className="empty-copy">New fixtures will appear here with their dates and start times.</p>
            </div>
          ) : (
            <>
              <ul className="fixture-list">
                {upcoming.slice(0, 5).map((fixture) => (
                  <FixtureRow
                    key={fixture.id}
                    fixture={fixture}
                    showPreview
                    reminderOn={alertMatchIds.includes(fixture.id)}
                    onToggleReminder={onToggleReminder}
                  />
                ))}
              </ul>
              <div className="page-more">
                <a className="button button-ghost button-sm" href="/schedule" onClick={(event) => handleNavClick(event, '/schedule')}>
                  Full schedule
                </a>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
