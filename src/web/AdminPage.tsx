import { useEffect, useState } from 'react';
import type { MatchSnapshot, UpcomingFixture, UserPublic } from '../shared/types';
import { api } from './api';
import { handleNavClick } from './router';
import { formatFullDate, formatTimeOfDay } from './utils';

interface AdminPageProps {
  user: UserPublic | null;
  token: string | null;
  matches: MatchSnapshot[];
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onToast: (message: string) => void;
}

type SimAction = 'ball' | 'start' | 'stop';

/** Admin-only control room for the demo simulators plus the scheduled fixtures list. */
export function AdminPage({ user, token, matches, onOpenAuth, onToast }: AdminPageProps) {
  const [upcoming, setUpcoming] = useState<UpcomingFixture[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [running, setRunning] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    api.upcoming()
      .then((res) => {
        if (!cancelled) setUpcoming(res.upcoming);
      })
      .catch(() => {
        // The schedule list is optional for the control room.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user || user.role !== 'admin' || !token) {
    return (
      <div className="page">
        <header className="page-head">
          <span className="eyebrow">Admin</span>
          <h1 className="page-title">Admin control room</h1>
        </header>
        <div className="panel empty-state">
          <p className="empty-title">{user ? 'This account is not an admin' : 'Log in as an admin'}</p>
          <p className="empty-copy">
            {user
              ? 'Only an admin account can start, stop or step the demo simulators.'
              : 'Use the seeded admin account to start, stop and step the demo matches.'}
          </p>
          {!user && (
            <div className="page-more">
              <button type="button" className="button button-primary button-sm" onClick={() => onOpenAuth('login')}>
                Log in
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const runAction = async (match: MatchSnapshot, action: SimAction) => {
    if (busyId) return;
    setBusyId(match.id);
    try {
      const res = await api.simulate(match.id, token, action);
      if (action === 'stop' || action === 'start') {
        setRunning((prev) => ({ ...prev, [match.id]: action === 'start' }));
        onToast(action === 'start'
          ? `Simulator resumed for ${match.homeTeam} vs ${match.awayTeam}.`
          : `Simulator paused for ${match.homeTeam} vs ${match.awayTeam}.`);
      } else {
        onToast(`Delivered 1 ball for ${match.homeTeam} vs ${match.awayTeam}.`);
      }
      void res;
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Simulator action failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">Admin</span>
        <h1 className="page-title">Admin control room</h1>
        <p className="page-copy">Start, pause or step each live demo match. Changes last until the next server restart.</p>
      </header>

      <section className="page-section" aria-label="Live simulators">
        <h2 className="series-heading">Live simulators</h2>
        <div className="admin-grid">
          {matches.map((match) => {
            const isRunning = running[match.id] ?? true;
            const busy = busyId === match.id;
            return (
              <article className="panel admin-card" key={match.id}>
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">{match.format}</span>
                    <h3 className="panel-title">{match.homeTeam} vs {match.awayTeam}</h3>
                  </div>
                  <span className={`live-pill ${match.phase === 'finished' ? 'is-finished' : ''}`}>
                    <span className="live-pill-dot" aria-hidden="true" />
                    {match.phase === 'finished' ? 'Finished' : isRunning ? 'Running' : 'Paused'}
                  </span>
                </div>
                <p className="admin-score">
                  {match.battingTeam} {match.runs}/{match.wickets} · {match.overs} ov · {match.innings === 2 ? '2nd innings' : '1st innings'}
                </p>
                <p className="admin-status">
                  <span aria-hidden="true" className={`admin-dot ${isRunning ? 'is-on' : ''}`} />
                  Auto ticker: {isRunning ? 'on (1 ball every few seconds)' : 'paused'}
                </p>
                <div className="admin-actions">
                  <button type="button" className="button button-ghost button-sm" disabled={busy} onClick={() => void runAction(match, 'ball')}>
                    Deliver 1 ball
                  </button>
                  {isRunning ? (
                    <button type="button" className="button button-ghost button-sm" disabled={busy} onClick={() => void runAction(match, 'stop')}>
                      Pause
                    </button>
                  ) : (
                    <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => void runAction(match, 'start')}>
                      Resume
                    </button>
                  )}
                  <a
                    className="button button-ghost button-sm"
                    href={`/match/${encodeURIComponent(match.id)}`}
                    onClick={(event) => handleNavClick(event, `/match/${encodeURIComponent(match.id)}`)}
                  >
                    Open →
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="page-section" aria-label="Scheduled fixtures">
        <h2 className="series-heading">Scheduled fixtures</h2>
        {loading ? (
          <div className="skeleton skeleton-panel" />
        ) : upcoming.length === 0 ? (
          <div className="panel empty-state empty-state-compact">
            <p className="empty-copy">No upcoming fixtures are scheduled.</p>
          </div>
        ) : (
          <ul className="admin-schedule">
            {upcoming.map((fixture) => (
              <li key={fixture.id} className="admin-schedule-row">
                <div className="admin-schedule-when">
                  <span className="fixture-date">{formatFullDate(fixture.startsAt)}</span>
                  <span className="fixture-time">{formatTimeOfDay(fixture.startsAt)}</span>
                </div>
                <div className="admin-schedule-info">
                  <strong>{fixture.homeTeam} vs {fixture.awayTeam}</strong>
                  <span>{fixture.seriesName} · {fixture.stage} · {fixture.venue}</span>
                </div>
                <span className="status-chip">Scheduled</span>
              </li>
            ))}
          </ul>
        )}
        <p className="summary-note admin-note">Scheduled fixtures are read-only here. They start with the next server run.</p>
      </section>
    </div>
  );
}
