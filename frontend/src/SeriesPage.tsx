import { useEffect, useState } from 'react';
import type { MatchSnapshot, SeriesSummary, UpcomingFixture } from '../../shared/types';
import { api } from './api';
import { FixtureRow, LiveMatchCard, ResultCard } from './Cards';
import { handleNavClick } from './router';

interface SeriesPageProps {
  matches: MatchSnapshot[];
  alertMatchIds: string[];
  onToggleReminder: (fixture: UpcomingFixture) => void;
}

type SeriesTab = 'live' | 'upcoming' | 'completed';

function seriesCounts(item: SeriesSummary, liveCount: number) {
  return {
    live: liveCount,
    upcoming: item.upcoming.length,
    completed: item.recent.length,
  };
}

function defaultTab(counts: Record<SeriesTab, number>): SeriesTab {
  if (counts.live > 0) return 'live';
  if (counts.upcoming > 0) return 'upcoming';
  return 'completed';
}

export function SeriesPage({ matches, alertMatchIds, onToggleReminder }: SeriesPageProps) {
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tabChoice, setTabChoice] = useState<SeriesTab | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await api.series();
        if (cancelled) return;
        setSeries(res.series);
        setError(null);
      } catch {
        if (!cancelled) setError('Could not load the series right now.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) void load();
    }, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const selected = series.find((item) => item.id === selectedId) ?? series[0] ?? null;
  const liveMatches = selected
    ? selected.liveMatchIds
        .map((id) => matches.find((match) => match.id === id))
        .filter((match): match is MatchSnapshot => Boolean(match))
    : [];
  const counts = selected
    ? seriesCounts(selected, liveMatches.length)
    : { live: 0, upcoming: 0, completed: 0 };
  const fallbackTab = defaultTab(counts);
  const activeTab = tabChoice && (tabChoice !== 'live' || counts.live > 0) ? tabChoice : fallbackTab;

  const tabs: Array<{ id: SeriesTab; label: string }> = [
    ...(counts.live > 0 ? [{ id: 'live' as const, label: 'Live now' }] : []),
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">Series</span>
        <h1 className="page-title">Series centre</h1>
        <p className="page-copy">Pick a series, then open its live matches, upcoming fixtures or completed results.</p>
      </header>

      {loading ? (
        <div className="page-loading">
          <div className="skeleton skeleton-panel skeleton-tall" />
        </div>
      ) : error ? (
        <div className="panel empty-state">
          <p className="empty-title">Series unavailable</p>
          <p className="empty-copy">{error}</p>
        </div>
      ) : series.length === 0 || !selected ? (
        <div className="panel empty-state">
          <p className="empty-title">No series yet</p>
          <p className="empty-copy">Series will appear here when matches are added.</p>
        </div>
      ) : (
        <>
          <div className="series-picker" role="group" aria-label="Choose a series">
            {series.map((item) => {
              const itemLive = item.liveMatchIds.filter((id) => matches.some((match) => match.id === id)).length;
              const itemCounts = seriesCounts(item, itemLive);
              const active = item.id === selected.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`series-choice ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedId(item.id);
                    setTabChoice(null);
                  }}
                >
                  <span className="series-choice-top">
                    <span className="series-choice-name">{item.name}</span>
                    {itemCounts.live > 0 && (
                      <span className="series-choice-live">
                        <span className="live-pill-dot" aria-hidden="true" />
                        Live
                      </span>
                    )}
                  </span>
                  <span className="series-choice-meta">
                    {[itemCounts.live > 0 ? `${itemCounts.live} live` : null, `${itemCounts.upcoming} upcoming`, `${itemCounts.completed} completed`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              );
            })}
          </div>

          <section className="series-view" aria-label={`${selected.name} matches`}>
            <div className="series-view-head">
              <div>
                <h2 className="series-view-title">{selected.name}</h2>
                <p className="series-view-sub">
                  {selected.format} · {counts.upcoming} upcoming · {counts.completed} completed
                </p>
              </div>
              <span className="source-chip source-instant">{selected.format}</span>
            </div>

            <div className="page-tabs series-tabs" role="tablist" aria-label={`${selected.name} sections`}>
              {tabs.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`series-tab-${item.id}`}
                    aria-selected={active}
                    aria-controls={`series-panel-${item.id}`}
                    className={`page-tab ${active ? 'is-active' : ''}`}
                    onClick={() => setTabChoice(item.id)}
                  >
                    {item.label}
                    <span className="page-tab-count">{counts[item.id]}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="series-panel"
              role="tabpanel"
              id={`series-panel-${activeTab}`}
              aria-labelledby={`series-tab-${activeTab}`}
            >
              {activeTab === 'live' && (
                liveMatches.length === 0 ? (
                  <p className="series-empty">No live match in this series right now.</p>
                ) : (
                  <ul className="live-match-list">
                    {liveMatches.map((match) => (
                      <li key={match.id}>
                        <LiveMatchCard match={match} />
                      </li>
                    ))}
                  </ul>
                )
              )}

              {activeTab === 'upcoming' && (
                selected.upcoming.length === 0 ? (
                  <p className="series-empty">No upcoming fixtures in this series.</p>
                ) : (
                  <ul className="fixture-list">
                    {selected.upcoming.map((fixture) => (
                      <FixtureRow
                        key={fixture.id}
                        fixture={fixture}
                        reminderOn={alertMatchIds.includes(fixture.id)}
                        onToggleReminder={onToggleReminder}
                      />
                    ))}
                  </ul>
                )
              )}

              {activeTab === 'completed' && (
                selected.recent.length === 0 ? (
                  <p className="series-empty">No completed matches in this series yet.</p>
                ) : (
                  <ul className="result-list">
                    {selected.recent.map((record) => (
                      <li key={record.id}>
                        <ResultCard record={record} showSeries={false} />
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>
          </section>
        </>
      )}

      <div className="page-more">
        <a className="button button-ghost button-sm" href="/schedule" onClick={(event) => handleNavClick(event, '/schedule')}>
          Full schedule
        </a>
      </div>
    </div>
  );
}
