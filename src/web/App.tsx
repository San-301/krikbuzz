import { useEffect, useRef, useState } from 'react';
import type {
  AuthResponse,
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchSnapshot,
  PredictionRecord,
  SummaryRecord,
  UserPublic,
} from '../shared/types';
import { api, ApiError, type MetaResponse } from './api';
import { AskMatch } from './AskMatch';
import { AuthModal } from './AuthModal';
import { BallFeed } from './BallFeed';
import { Chat } from './Chat';
import { Header, type ConnectionState } from './Header';
import { WifiOffIcon } from './icons';
import { Leaderboard } from './Leaderboard';
import { MobileNav, type Tab } from './MobileNav';
import { Predictions } from './Predictions';
import { ScoreHero } from './ScoreHero';
import { SummaryCard } from './SummaryCard';
import { loadJson, relativeTime, saveJson } from './utils';

const AUTH_KEY = 'krikbuzz.auth';
const ALERTS_KEY = 'krikbuzz.alerts';
const matchCacheKey = (id: string) => `krikbuzz.cache.${id}`;

interface StoredAuth {
  token: string;
  user: UserPublic;
}

interface CachedMatch {
  match: MatchSnapshot;
  balls: BallEvent[];
  leaderboard: LeaderboardEntry[];
  summary: SummaryRecord | null;
  cachedAt: string;
}

interface AuthModalState {
  mode: 'login' | 'signup';
}

export default function App() {
  const [auth, setAuth] = useState<StoredAuth | null>(() => loadJson<StoredAuth | null>(AUTH_KEY, null));
  const token = auth?.token ?? null;
  const user = auth?.user ?? null;

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [match, setMatch] = useState<MatchSnapshot | null>(null);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [summary, setSummary] = useState<SummaryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [offlineCachedAt, setOfflineCachedAt] = useState<string | null>(null);
  const [authModal, setAuthModal] = useState<AuthModalState | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('live');
  const [alertsOn, setAlertsOn] = useState<boolean>(() => {
    const wanted = loadJson<boolean>(ALERTS_KEY, false);
    return wanted && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  });
  const [toast, setToast] = useState<string | null>(null);

  const matchIdRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(token);
  const alertsOnRef = useRef(alertsOn);
  const sinceRef = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    alertsOnRef.current = alertsOn;
  }, [alertsOn]);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const appendChat = (message: ChatMessage) => {
    setChat((prev) => {
      if (prev.some((m) => m.id === message.id)) return prev;
      return [...prev, message].sort((a, b) => a.id - b.id).slice(-100);
    });
  };

  const refreshMatch = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.match(id);
      setMatch((prev) => {
        if (prev && prev.id === res.match.id && prev.lastSeq > res.match.lastSeq) return prev;
        return res.match;
      });
    } catch {
      // Transient refresh failure: keep the last good scorecard on screen.
    }
  };

  const refreshLeaderboard = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.leaderboard(id);
      setLeaderboard(res.leaderboard);
    } catch {
      // Keep the previous leaderboard.
    }
  };

  const refreshMyPredictions = async (id: string | null = matchIdRef.current) => {
    const currentToken = tokenRef.current;
    if (!id || !currentToken) return;
    try {
      const res = await api.myPredictions(id, currentToken);
      if (tokenRef.current !== currentToken) return;
      setMyPredictions(res.predictions);
    } catch {
      // A protected call can fail if the session expired. The next action will ask for login.
    }
  };

  const refreshChat = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.chat(id, 60);
      setChat((prev) => {
        const map = new Map<number, ChatMessage>();
        for (const message of prev) map.set(message.id, message);
        for (const message of res.messages) map.set(message.id, message);
        return [...map.values()].sort((a, b) => a.id - b.id).slice(-100);
      });
    } catch {
      // Keep cached chat.
    }
  };

  const refreshSummary = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.latestSummary(id);
      if (res.summary) setSummary(res.summary);
    } catch {
      // Summary is optional.
    }
  };

  const refreshSideData = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    await Promise.allSettled([
      refreshLeaderboard(id),
      refreshMyPredictions(id),
      refreshChat(id),
      refreshSummary(id),
    ]);
  };

  const notifyWicket = (ball: BallEvent) => {
    if (!alertsOnRef.current) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const title = `Wicket! ${ball.dismissedBatter || 'Batter'} is out`;
    const body = `${ball.bowler} (${ball.wicketType || 'wicket'}). ${ball.scoreAfter.runs}/${ball.scoreAfter.wickets} after ${ball.scoreAfter.overs} overs.`;
    const options: NotificationOptions = {
      body,
      tag: `krikbuzz-wicket-${ball.seq}`,
      icon: '/icon.svg',
      badge: '/icon.svg',
      data: { url: '/' },
    };
    const fallback = () => {
      try {
        new Notification(title, options);
      } catch {
        // The browser may block page-level notifications. The in-app feed still shows the wicket.
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then((registration) => registration.showNotification(title, options)).catch(fallback);
    } else {
      fallback();
    }
  };

  const toggleAlerts = async () => {
    if (alertsOn) {
      setAlertsOn(false);
      saveJson(ALERTS_KEY, false);
      showToast('Wicket alerts are off.');
      return;
    }
    if (typeof Notification === 'undefined') {
      showToast('This browser does not support notifications.');
      return;
    }
    try {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') {
        showToast('Notifications are blocked. Allow them in your browser settings.');
        return;
      }
      setAlertsOn(true);
      saveJson(ALERTS_KEY, true);
      showToast('Wicket alerts are on.');
    } catch {
      showToast('Could not turn on wicket alerts.');
    }
  };

  const loadInitial = async () => {
    setLoading(true);
    setError(null);
    try {
      const [matchesRes, metaRes] = await Promise.all([
        api.matches(),
        api.meta().catch(() => null),
      ]);
      if (metaRes) setMeta(metaRes);
      const snapshot = matchesRes.matches.find((m) => m.id === 'demo') ?? matchesRes.matches[0];
      if (!snapshot) throw new Error('No live match is scheduled right now.');
      matchIdRef.current = snapshot.id;
      sinceRef.current = snapshot.lastSeq;
      setMatchId(snapshot.id);
      setMatch(snapshot);
      setBalls(snapshot.recentBalls);
      setOfflineCachedAt(null);
      setLoading(false);
      void refreshSideData(snapshot.id);
    } catch (err) {
      const cached = loadJson<CachedMatch | null>(matchCacheKey('demo'), null);
      if (cached && cached.match) {
        matchIdRef.current = cached.match.id;
        sinceRef.current = cached.match.lastSeq;
        setMatchId(cached.match.id);
        setMatch(cached.match);
        setBalls(cached.balls || cached.match.recentBalls);
        setLeaderboard(cached.leaderboard || []);
        setSummary(cached.summary || null);
        setOfflineCachedAt(cached.cachedAt || cached.match.updatedAt);
        setConnection('offline');
        setLoading(false);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Could not load the match. Please try again.');
        setLoading(false);
      }
    }
  };

  // Initial match load.
  useEffect(() => {
    void loadInitial();
  }, []);

  // Validate a stored session once at startup.
  useEffect(() => {
    const stored = loadJson<StoredAuth | null>(AUTH_KEY, null);
    if (!stored?.token) return;
    let cancelled = false;
    api.me(stored.token)
      .then((res) => {
        if (cancelled) return;
        setAuth((prev) => {
          if (!prev || prev.token !== stored.token) return prev;
          const next: StoredAuth = { token: stored.token, user: res.user };
          saveJson(AUTH_KEY, next);
          return next;
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          tokenRef.current = null;
          setAuth(null);
          saveJson(AUTH_KEY, null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const targetKey = match
    ? `${match.cycle}:${match.innings}:${match.predictionTarget ? `${match.predictionTarget.innings}:${match.predictionTarget.over}` : 'closed'}`
    : '';

  // Reload this fan's picks whenever the open target changes (new over, new innings, new cycle).
  useEffect(() => {
    if (token && matchId) void refreshMyPredictions(matchId);
    else if (!token) setMyPredictions([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, matchId, targetKey]);

  // Save the last scorecard for offline use.
  useEffect(() => {
    if (!match || loading) return;
    if (connection === 'offline' && offlineCachedAt) return;
    const cache: CachedMatch = {
      match,
      balls: balls.filter((b) => b.cycle === match.cycle).slice(-40),
      leaderboard,
      summary,
      cachedAt: new Date().toISOString(),
    };
    saveJson(matchCacheKey(match.id), cache);
  }, [match, balls, leaderboard, summary, loading, connection, offlineCachedAt]);

  // WebSocket: subscribe, replay from sinceRef, then receive live events.
  useEffect(() => {
    if (!matchId) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let timer: number | undefined;
    let attempt = 0;

    const connect = () => {
      if (stopped) return;
      setConnection((prev) => (prev === 'offline' ? 'offline' : attempt === 0 ? 'connecting' : 'reconnecting'));
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${sinceRef.current}`;
      try {
        socket = new WebSocket(url);
      } catch {
        setConnection(navigator.onLine === false ? 'offline' : 'reconnecting');
        timer = window.setTimeout(connect, Math.min(5000, 500 * 2 ** attempt++));
        return;
      }

      socket.onopen = () => {
        if (stopped) return;
        attempt = 0;
        setConnection('live');
        setOfflineCachedAt(null);
        void refreshMatch(matchId);
        void refreshSideData(matchId);
      };

      socket.onmessage = (event) => {
        let data: any;
        try {
          data = JSON.parse(event.data as string);
        } catch {
          return;
        }
        if (!data || typeof data !== 'object') return;

        if (data.type === 'ball') {
          const ball = data as BallEvent;
          if (ball.matchId !== matchId) return;
          if (ball.seq <= sinceRef.current) return;
          sinceRef.current = ball.seq;
          setBalls((prev) => {
            const sameCycle = prev.filter((b) => b.cycle === ball.cycle);
            if (sameCycle.some((b) => b.seq === ball.seq)) return sameCycle;
            return [...sameCycle, ball].slice(-120);
          });
          if (ball.isWicket) notifyWicket(ball);
          void refreshMatch(matchId);
        } else if (data.type === 'commentary') {
          setBalls((prev) => prev.map((b) => (
            b.seq === data.seq ? { ...b, commentary: data.commentary, commentarySource: 'llm' } : b
          )));
        } else if (data.type === 'chat') {
          appendChat({
            id: data.id,
            matchId: data.matchId ?? matchId,
            userId: data.userId,
            userName: data.userName,
            text: data.text,
            createdAt: data.createdAt,
          });
        } else if (data.type === 'summary') {
          setSummary({
            matchId: data.matchId ?? matchId,
            cycle: data.cycle,
            innings: data.innings,
            battingTeam: data.battingTeam,
            summary: data.summary,
            highlights: Array.isArray(data.highlights) ? data.highlights : [],
            source: data.source,
            createdAt: data.createdAt,
          });
        } else if (data.type === 'leaderboard') {
          void refreshLeaderboard(matchId);
          void refreshMyPredictions(matchId);
        } else if (data.type === 'result') {
          void refreshMatch(matchId);
        }
      };

      socket.onclose = () => {
        if (stopped) return;
        setConnection(navigator.onLine === false ? 'offline' : 'reconnecting');
        const delay = Math.min(5000, 500 * 2 ** attempt);
        attempt += 1;
        timer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // close handler schedules the retry
        }
      };
    };

    connect();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // Polling fallback only while the socket is not live.
  useEffect(() => {
    if (!matchId || connection === 'live') return;
    const id = window.setInterval(() => {
      if (navigator.onLine === false) return;
      void refreshMatch(matchId);
    }, 4000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, connection]);

  // Browser connectivity hints. The socket retry loop still reconnects and replays from sinceRef.
  useEffect(() => {
    const onOffline = () => setConnection('offline');
    const onOnline = () => {
      setConnection((prev) => (prev === 'offline' ? 'reconnecting' : prev));
      if (matchIdRef.current) void refreshMatch(matchIdRef.current);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAuth = (mode: 'login' | 'signup') => setAuthModal({ mode });

  const applyAuth = (next: AuthResponse) => {
    tokenRef.current = next.token;
    setAuth(next);
    saveJson(AUTH_KEY, next);
    setMyPredictions([]);
    void refreshMyPredictions(matchIdRef.current);
  };

  const logout = () => {
    tokenRef.current = null;
    setAuth(null);
    saveJson(AUTH_KEY, null);
    setMyPredictions([]);
    showToast('You are logged out.');
  };

  const onPredictionSaved = (prediction: PredictionRecord) => {
    setMyPredictions((prev) => {
      if (prev.some((p) => p.id === prediction.id)) return prev;
      return [prediction, ...prev];
    });
  };

  const currentBalls = match ? balls.filter((b) => b.cycle === match.cycle) : [];

  return (
    <div id="top" className="app">
      <a className="skip-link" href="#main-content">Skip to live match</a>
      <Header
        user={user}
        connection={connection}
        meta={meta}
        alertsOn={alertsOn}
        onToggleAlerts={() => void toggleAlerts()}
        onOpenAuth={openAuth}
        onLogout={logout}
      />

      <main id="main-content" className="container" tabIndex={-1}>
        {offlineCachedAt && (
          <div className="offline-banner" role="status">
            <WifiOffIcon width={20} height={20} />
            <div>
              <strong>You are offline.</strong> Showing the scorecard saved {relativeTime(offlineCachedAt)}. Live updates resume when the connection returns.
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState />
        ) : error && !match ? (
          <ErrorState message={error} onRetry={() => void loadInitial()} />
        ) : match ? (
          <>
            <div className="content-grid">
              <div className={`main-col ${activeTab !== 'live' ? 'tab-hidden' : ''}`}>
                <ScoreHero match={match} balls={balls} />
                <SummaryCard summary={summary} />
                <BallFeed balls={currentBalls} />
              </div>

              <aside className="side-col" aria-label="Fan features">
                <div className={`side-panel ${activeTab !== 'predict' ? 'tab-hidden' : ''}`}>
                  <Predictions
                    match={match}
                    user={user}
                    token={token}
                    myPredictions={myPredictions}
                    onOpenAuth={openAuth}
                    onSaved={onPredictionSaved}
                    onRefresh={async () => {
                      await Promise.all([refreshMatch(match.id), refreshMyPredictions(match.id)]);
                    }}
                  />
                  <Leaderboard entries={leaderboard} user={user} />
                </div>

                <div className={`side-panel ${activeTab !== 'chat' ? 'tab-hidden' : ''}`}>
                  <Chat
                    matchId={match.id}
                    messages={chat}
                    user={user}
                    token={token}
                    onOpenAuth={openAuth}
                    onMessageSent={appendChat}
                  />
                </div>

                <div className={`side-panel ${activeTab !== 'ask' ? 'tab-hidden' : ''}`}>
                  <AskMatch matchId={match.id} />
                </div>
              </aside>
            </div>

            <footer className="page-foot">
              <span>Krikbuzz Live demo</span>
              <span aria-hidden="true">·</span>
              <span>Live simulator: one ball every {meta ? `${(meta.simulator.tickMs / 1000).toFixed(meta.simulator.tickMs % 1000 === 0 ? 0 : 1)}s` : 'few seconds'}</span>
              <span aria-hidden="true">·</span>
              <span>AI answers use stored match data only</span>
            </footer>
          </>
        ) : null}
      </main>

      {match && !loading && <MobileNav active={activeTab} onChange={setActiveTab} />}

      {authModal && (
        <AuthModal
          initialMode={authModal.mode}
          onClose={() => setAuthModal(null)}
          onAuth={(next) => {
            applyAuth(next);
            setAuthModal(null);
            showToast(`Welcome, ${next.user.name.split(' ')[0]}!`);
          }}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="loading-wrap" aria-busy="true" aria-label="Loading live match">
      <div className="skeleton skeleton-hero" />
      <div className="content-grid">
        <div className="main-col">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel skeleton-tall" />
        </div>
        <div className="side-col">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel" />
        </div>
      </div>
      <p className="loading-text" role="status">Connecting to the live match centre…</p>
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="error-state" role="alert">
      <span className="error-mark" aria-hidden="true">!</span>
      <h1>We could not load the match</h1>
      <p>{message}</p>
      <button type="button" className="button button-primary" onClick={onRetry}>Try again</button>
    </div>
  );
}
