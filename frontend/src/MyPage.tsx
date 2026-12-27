import { useEffect, useState } from 'react';
import type { GlobalLeaderboardEntry, MatchSnapshot, MySummaryResponse, UpcomingFixture, UserPublic } from '../../shared/types';
import { api, ApiError } from './api';
import { LiveMatchCard } from './Cards';
import { BellIcon } from './icons';
import { handleNavClick } from './router';
import { countdownText, formatDateTime, initials } from './utils';

interface MyPageProps {
  user: UserPublic | null;
  token: string | null;
  matches: MatchSnapshot[];
  favouriteId: string;
  alertMatchIds: string[];
  onToggleReminder: (fixture: UpcomingFixture) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

/** One page for the fan's favourite match, alerts, picks across all matches and the global table. */
export function MyPage({ user, token, matches, favouriteId, alertMatchIds, onToggleReminder, onOpenAuth }: MyPageProps) {
  const [upcoming, setUpcoming] = useState<UpcomingFixture[]>([]);
  const [summary, setSummary] = useState<MySummaryResponse | null>(null);
  const [leaderboard, setLeaderboard] = useState<GlobalLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        if (token && user) {
          const res = await api.mySummary(token);
          if (cancelled) return;
          setSummary(res);
          setLeaderboard(res.leaderboard);
          setSessionExpired(false);
        } else {
          const res = await api.globalLeaderboard();
          if (cancelled) return;
          setSummary(null);
          setLeaderboard(res.leaderboard);
        }
        setError(null);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setSessionExpired(true);
          setError('Your session expired. Log in again to see your picks.');
        } else {
          setError('Could not load your summary right now.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) void load();
    }, 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [token, user]);

  useEffect(() => {
    let cancelled = false;
    api.upcoming()
      .then((res) => {
        if (!cancelled) setUpcoming(res.upcoming);
      })
      .catch(() => {
        // The schedule list is optional for this page.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const favouriteMatch = matches.find((item) => item.id === favouriteId) ?? null;
  const followed = matches.filter((item) => alertMatchIds.includes(item.id));
  const reminders = upcoming.filter((item) => alertMatchIds.includes(item.id));
  const stats = summary?.stats;

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">My Krikbuzz</span>
        <h1 className="page-title">Your match home</h1>
        <p className="page-copy">Your favourite match, wicket alerts, match reminders, picks across every match and the global leaderboard.</p>
      </header>

      {!user && (
        <section className="panel my-signin" aria-label="Log in to My Krikbuzz">
          <div>
            <h2 className="panel-title">Log in to see your picks</h2>
            <p className="page-copy">Your favourite match and followed alerts are saved on this device. Picks and rank need an account.</p>
          </div>
          <button type="button" className="button button-primary button-sm" onClick={() => onOpenAuth('login')}>
            Log in
          </button>
        </section>
      )}

      {sessionExpired && (
        <div className="inline-error my-error" role="alert">
          {error}
          <button type="button" className="button button-ghost button-sm" onClick={() => onOpenAuth('login')}>Log in again</button>
        </div>
      )}

      {stats && (
        <section className="stat-grid" aria-label="Your prediction stats">
          <div className="stat-tile">
            <span className="stat-label">Global rank</span>
            <span className="stat-value">{stats.rank === null ? '—' : `#${stats.rank}`}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Points</span>
            <span className="stat-value">{stats.points}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Exact picks</span>
            <span className="stat-value">{stats.correct}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Correct in a row</span>
            <span className="stat-value">{stats.streak}</span>
          </div>
        </section>
      )}

      <div className="my-grid">
        <div className="my-col">
          <section className="my-section" aria-label="Favourite match">
            <h2 className="series-heading">Favourite match</h2>
            {favouriteMatch ? (
              <LiveMatchCard match={favouriteMatch} favourite />
            ) : (
              <div className="panel empty-state empty-state-compact">
                <p className="empty-title">No favourite match yet</p>
                <p className="empty-copy">Open a live match to make it your favourite. It stays saved on this device.</p>
                <div className="page-more">
                  <a className="button button-ghost button-sm" href="/scores/live" onClick={(event) => handleNavClick(event, '/scores/live')}>
                    Open live scores
                  </a>
                </div>
              </div>
            )}
          </section>

          <section className="my-section" aria-label="Followed alerts">
            <h2 className="series-heading">Followed alerts</h2>
            {followed.length === 0 ? (
              <div className="panel empty-state empty-state-compact">
                <p className="empty-title">No followed matches</p>
                <p className="empty-copy">Turn on the bell on a match page to get wicket alerts for it.</p>
              </div>
            ) : (
              <ul className="follow-list">
                {followed.map((item) => (
                  <li key={item.id}>
                    <a
                      className="follow-row"
                      href={`/match/${encodeURIComponent(item.id)}`}
                      onClick={(event) => handleNavClick(event, `/match/${encodeURIComponent(item.id)}`)}
                    >
                      <span className="follow-bell" aria-hidden="true">●</span>
                      <span className="follow-info">
                        <strong>{item.homeTeam} vs {item.awayTeam}</strong>
                        <span>{item.battingTeam} {item.runs}/{item.wickets} · {item.overs} ov · Wicket alerts on</span>
                      </span>
                      <span className="live-match-open">Open →</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="my-section" aria-label="Match reminders">
            <h2 className="series-heading">Match reminders</h2>
            {reminders.length === 0 ? (
              <div className="panel empty-state empty-state-compact">
                <p className="empty-title">No match reminders</p>
                <p className="empty-copy">Open the schedule and tap Remind me on an upcoming match. We will alert you 30 minutes before the start.</p>
                <div className="page-more">
                  <a className="button button-ghost button-sm" href="/schedule" onClick={(event) => handleNavClick(event, '/schedule')}>
                    Open schedule
                  </a>
                </div>
              </div>
            ) : (
              <ul className="follow-list">
                {reminders.map((fixture) => (
                  <li key={fixture.id} className="follow-row">
                    <span className="follow-bell" aria-hidden="true"><BellIcon width={15} height={15} /></span>
                    <span className="follow-info">
                      <strong>{fixture.homeTeam} vs {fixture.awayTeam}</strong>
                      <span>{formatDateTime(fixture.startsAt)} · {countdownText(fixture.startsAt)}</span>
                      <span>{fixture.venue}</span>
                    </span>
                    <button
                      type="button"
                      className="button button-ghost button-sm"
                      onClick={() => onToggleReminder(fixture)}
                    >
                      Turn off
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="my-section" aria-label="Your picks across matches">
            <h2 className="series-heading">Picks across all matches</h2>
            {!user ? (
              <div className="panel empty-state empty-state-compact">
                <p className="empty-title">Log in to see your picks</p>
                <p className="empty-copy">Every over pick you lock is listed here with its points or pending state.</p>
              </div>
            ) : loading && !summary ? (
              <div className="skeleton skeleton-panel" />
            ) : summary && summary.picks.length === 0 ? (
              <div className="panel empty-state empty-state-compact">
                <p className="empty-title">No picks yet</p>
                <p className="empty-copy">Open a live match and lock a runs bucket for the next over. Points arrive when the over ends.</p>
              </div>
            ) : (
              <ul className="my-pick-list">
                {(summary?.picks ?? []).map((pick) => (
                  <li key={pick.id} className="my-pick-row">
                    <div className="my-pick-main">
                      <a
                        className="my-pick-match"
                        href={`/match/${encodeURIComponent(pick.matchId)}`}
                        onClick={(event) => handleNavClick(event, `/match/${encodeURIComponent(pick.matchId)}`)}
                      >
                        {pick.homeTeam} vs {pick.awayTeam}
                      </a>
                      <span className="my-pick-meta">
                        Inn {pick.innings} · Ov {pick.over + 1} · picked {pick.bucket} runs
                      </span>
                    </div>
                    <span className={`pick-points ${pick.scoredAt ? (pick.points > 0 ? 'is-positive' : 'is-zero') : 'is-pending'}`}>
                      {pick.scoredAt ? `${pick.points} pts` : 'Pending'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="my-col">
          <section className="panel" aria-labelledby="global-board-title">
            <div className="panel-head">
              <div>
                <h2 id="global-board-title" className="panel-title">Global leaderboard</h2>
                <p className="series-format">All matches. Streak = exact picks in a row.</p>
              </div>
            </div>
            {loading && leaderboard.length === 0 ? (
              <p className="mini-empty">Loading leaderboard…</p>
            ) : leaderboard.length === 0 ? (
              <div className="empty-state empty-state-compact">
                <p className="empty-title">No scored picks yet</p>
                <p className="empty-copy">Scores appear here after the first predicted over ends.</p>
              </div>
            ) : (
              <ol className="leaderboard-list">
                {leaderboard.map((entry) => {
                  const isMe = user?.id === entry.userId;
                  return (
                    <li key={entry.userId} className={`leaderboard-row ${isMe ? 'is-me' : ''} ${entry.rank <= 3 ? `rank-${entry.rank}` : ''}`}>
                      <span className="leader-rank" aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                      <span className="avatar avatar-sm" aria-hidden="true">{initials(entry.name)}</span>
                      <div className="leader-info">
                        <div className="leader-name">
                          {entry.name}{isMe && <span className="you-tag">You</span>}
                          {entry.streak > 0 && <span className="streak-badge">{entry.streak} in a row</span>}
                        </div>
                        <div className="leader-sub">
                          {entry.matches} match{entry.matches === 1 ? '' : 'es'} · {entry.correct} exact · {entry.adjacent} close
                          {entry.pending > 0 ? ` · ${entry.pending} pending` : ''}
                        </div>
                      </div>
                      <span className="leader-score">{entry.score}<small> pts</small></span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {user?.role === 'admin' && (
            <section className="panel admin-link-panel">
              <h2 className="panel-title">Admin tools</h2>
              <p className="page-copy">Start, pause and step the demo simulators.</p>
              <div className="page-more">
                <a className="button button-ghost button-sm" href="/admin" onClick={(event) => handleNavClick(event, '/admin')}>
                  Open admin control room →
                </a>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
