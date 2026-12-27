import { useEffect, useState } from 'react';
import type { ChatMessage, MatchSnapshot, PredictionRecord, UpcomingFixture, UserPublic } from '../../shared/types';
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
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(matches[0]?.id ?? '');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [loadingPredictions, setLoadingPredictions] = useState(false);
  const [resettingId, setResettingId] = useState<string | null>(null);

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

  useEffect(() => {
    if (!user || user.role !== 'admin' || !token) return;
    let cancelled = false;
    setLoadingUsers(true);
    api.adminUsers(token)
      .then((res) => {
        if (!cancelled) setUsers(res.users);
      })
      .catch(() => {
        // Users list is optional.
      })
      .finally(() => {
        if (!cancelled) setLoadingUsers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, token]);

  useEffect(() => {
    if (!user || user.role !== 'admin' || !token || !selectedMatchId) return;
    let cancelled = false;
    setLoadingChat(true);
    setLoadingPredictions(true);
    api.adminChat(selectedMatchId, token)
      .then((res) => {
        if (!cancelled) setChatMessages(res.messages);
      })
      .catch(() => {
        if (!cancelled) setChatMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChat(false);
      });
    api.adminPredictions(selectedMatchId, token)
      .then((res) => {
        if (!cancelled) setPredictions(res.predictions);
      })
      .catch(() => {
        if (!cancelled) setPredictions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPredictions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, token, selectedMatchId]);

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

  const resetCycle = async (match: MatchSnapshot) => {
    if (resettingId) return;
    setResettingId(match.id);
    try {
      await api.adminResetCycle(match.id, token);
      onToast(`Started a new cycle for ${match.homeTeam} vs ${match.awayTeam}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setResettingId(null);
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
            const resetting = resettingId === match.id;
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
                  <button type="button" className="button button-ghost button-sm" disabled={resetting} onClick={() => void resetCycle(match)}>
                    {resetting ? 'Resetting…' : 'Reset cycle'}
                  </button>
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

      <section className="page-section" aria-label="Users">
        <h2 className="series-heading">Users</h2>
        {loadingUsers ? (
          <div className="skeleton skeleton-panel" />
        ) : users.length === 0 ? (
          <p className="empty-copy">No users.</p>
        ) : (
          <div className="panel">
            <table className="admin-table">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="page-section" aria-label="Match data">
        <h2 className="series-heading">Match data</h2>
        <label className="admin-match-picker">
          <span>Match</span>
          <select value={selectedMatchId} onChange={(e) => setSelectedMatchId(e.target.value)}>
            {matches.map((m) => (
              <option key={m.id} value={m.id}>{m.homeTeam} vs {m.awayTeam}</option>
            ))}
          </select>
        </label>

        <h3 className="series-heading">Chat</h3>
        {loadingChat ? (
          <div className="skeleton skeleton-panel" />
        ) : chatMessages.length === 0 ? (
          <p className="empty-copy">No chat messages.</p>
        ) : (
          <div className="panel">
            <ul className="admin-chat-list">
              {chatMessages.map((m) => (
                <li key={m.id}>
                  <strong>{m.userName}</strong>: {m.text}
                </li>
              ))}
            </ul>
          </div>
        )}

        <h3 className="series-heading">Predictions</h3>
        {loadingPredictions ? (
          <div className="skeleton skeleton-panel" />
        ) : predictions.length === 0 ? (
          <p className="empty-copy">No predictions.</p>
        ) : (
          <div className="panel">
            <table className="admin-table">
              <thead>
                <tr><th>User</th><th>Innings</th><th>Over</th><th>Bucket</th><th>Points</th></tr>
              </thead>
              <tbody>
                {predictions.map((p) => (
                  <tr key={p.id}>
                    <td>{users.find((u) => u.id === p.userId)?.name ?? p.userId}</td>
                    <td>{p.innings}</td>
                    <td>{p.over + 1}</td>
                    <td>{p.bucket}</td>
                    <td>{p.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
