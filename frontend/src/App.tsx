import { useEffect, useRef, useState } from 'react';
import type {
  AuthResponse,
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchSnapshot,
  PredictionRecord,
  SummaryRecord,
  UpcomingFixture,
  UserPublic,
} from '../../shared/types';
import { AdminPage } from './AdminPage';
import { api, ApiError, type MetaResponse } from './api';
import { AskMatch } from './AskMatch';
import { AuthModal } from './AuthModal';
import { BallFeed } from './BallFeed';
import { Chat } from './Chat';
import { Header, type ConnectionState, type NavSection } from './Header';
import { ShareIcon, WifiOffIcon } from './icons';
import { Leaderboard } from './Leaderboard';
import { LiveScoresPage } from './LiveScoresPage';
import { MatchSquadsPanel } from './MatchSquads';
import { MatchStrip } from './MatchStrip';
import { MobileNav, type Tab } from './MobileNav';
import { MomentumStrip } from './MomentumStrip';
import { MyPage } from './MyPage';
import { PlayerProfilePage } from './PlayerProfilePage';
import { PlayersPage } from './PlayersPage';
import { Predictions } from './Predictions';
import { RankingsPage } from './RankingsPage';
import { ResultDetailPage } from './ResultDetailPage';
import { handleNavClick, navigate, parseRoute, ROUTE_EVENT, type Route } from './router';
import { SchedulePage } from './SchedulePage';
import { LiveScorecard } from './ScorecardPanel';
import { ScoreHero } from './ScoreHero';
import { SeriesPage } from './SeriesPage';
import { SummaryCard } from './SummaryCard';
import { TeamPage } from './TeamPage';
import { TeamsPage } from './TeamsPage';
import { loadJson, relativeTime, saveJson } from './utils';

type MatchTab = 'live' | 'scorecard' | 'squads' | 'commentary';

const MATCH_TABS: Array<{ id: MatchTab; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'squads', label: 'Squads' },
  { id: 'commentary', label: 'Commentary' },
];

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const AUTH_KEY = 'krikbuzz.auth';
const ALERTS_KEY = 'krikbuzz.alerts';
const THEME_KEY = 'krikbuzz.theme';
const FAVOURITE_KEY = 'krikbuzz.favourite';
const matchCacheKey = (id: string) => `krikbuzz.cache.${id}`;

type Theme = 'light' | 'dark';

function preferredTheme(): Theme {
  const saved = loadJson<Theme | null>(THEME_KEY, null);
  if (saved === 'light' || saved === 'dark') return saved;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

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

/** Details kept in memory per match, so a tap shows the saved state at once. */
interface DetailsCache {
  match?: MatchSnapshot;
  balls?: BallEvent[];
  chat?: ChatMessage[];
  leaderboard?: LeaderboardEntry[];
  summary?: SummaryRecord | null;
  myPredictions?: PredictionRecord[];
  lastSeq?: number;
  fetchedAt?: number;
}

interface AuthModalState {
  mode: 'login' | 'signup';
}

/** Converts the server's URL-safe VAPID public key into the bytes PushManager expects. */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalized);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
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
  const [matches, setMatches] = useState<MatchSnapshot[]>([]);
  const [theme, setTheme] = useState<Theme>(preferredTheme);
  const [favouriteId, setFavouriteId] = useState<string>(() => loadJson<string>(FAVOURITE_KEY, '') || '');
  const [alertMatchIds, setAlertMatchIds] = useState<string[]>(() => {
    const stored = loadJson<unknown>(ALERTS_KEY, []);
    if (Array.isArray(stored)) return stored.filter((id): id is string => typeof id === 'string');
    return stored === true ? ['demo'] : [];
  });
  const [toast, setToast] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute());
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchTab, setMatchTab] = useState<MatchTab>('live');
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const standalone = Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    return !standalone;
  });

  const alertsOn = Boolean(matchId && alertMatchIds.includes(matchId));
  const activeMatchId = route.page === 'match' ? route.id : null;
  const displayedMatch = match && route.page === 'match' && match.id === route.id ? match : null;

  const matchIdRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(token);
  const sinceRef = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const detailsRef = useRef<Record<string, DetailsCache>>({});
  const favouriteRef = useRef(favouriteId);

  const cacheFor = (id: string): DetailsCache => {
    if (!detailsRef.current[id]) detailsRef.current[id] = {};
    return detailsRef.current[id];
  };

  const rememberFavourite = (id: string) => {
    favouriteRef.current = id;
    setFavouriteId(id);
    saveJson(FAVOURITE_KEY, id);
  };

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  };

  // Capture the browser install prompt when it is offered, so our button can open it later.
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setShowInstall(false);
      setToast('Krikbuzz Live was added to your device.');
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 4200);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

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

  /** True while this match is still the one on screen; late answers for an old match are dropped. */
  const isCurrent = (id: string) => matchIdRef.current === id;

  const refreshMatch = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.match(id);
      const cache = cacheFor(id);
      cache.match = res.match;
      if (cache.lastSeq === undefined || res.match.lastSeq > cache.lastSeq) {
        cache.balls = res.match.recentBalls;
        cache.lastSeq = res.match.lastSeq;
      }
      if (!isCurrent(id)) return;
      setMatch((prev) => {
        if (prev && prev.id === res.match.id && prev.lastSeq > res.match.lastSeq) return prev;
        return res.match;
      });
      setMatches((prev) => prev.map((item) => (item.id === res.match.id ? res.match : item)));
    } catch {
      // Transient refresh failure: keep the last good scorecard on screen.
    }
  };

  const refreshLeaderboard = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.leaderboard(id);
      cacheFor(id).leaderboard = res.leaderboard;
      if (isCurrent(id)) setLeaderboard(res.leaderboard);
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
      cacheFor(id).myPredictions = res.predictions;
      if (isCurrent(id)) setMyPredictions(res.predictions);
    } catch {
      // A protected call can fail if the session expired. The next action will ask for login.
    }
  };

  const refreshChat = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.chat(id, 60);
      const merge = (prev: ChatMessage[]) => {
        const map = new Map<number, ChatMessage>();
        for (const message of prev) map.set(message.id, message);
        for (const message of res.messages) map.set(message.id, message);
        return [...map.values()].sort((a, b) => a.id - b.id).slice(-100);
      };
      const merged = merge(cacheFor(id).chat || []);
      cacheFor(id).chat = merged;
      if (isCurrent(id)) setChat((prev) => merge(prev));
    } catch {
      // Keep cached chat.
    }
  };

  const refreshSummary = async (id: string | null = matchIdRef.current) => {
    if (!id) return;
    try {
      const res = await api.latestSummary(id);
      cacheFor(id).summary = res.summary;
      if (isCurrent(id) && res.summary) setSummary(res.summary);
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

  /** Loads the other matches in the background, so a tap shows them at once. */
  const prefetchMatch = async (id: string) => {
    if (isCurrent(id)) return;
    const cache = cacheFor(id);
    if (cache.fetchedAt && Date.now() - cache.fetchedAt < 4000) return;
    cache.fetchedAt = Date.now();
    await Promise.allSettled([
      refreshMatch(id),
      refreshLeaderboard(id),
      refreshMyPredictions(id),
      refreshChat(id),
      refreshSummary(id),
    ]);
  };

  /** Refreshes the match strip so the other matches show a recent score. */
  const refreshMatches = async () => {
    try {
      const res = await api.matches();
      setMatches(res.matches);
      for (const item of res.matches) {
        const cache = cacheFor(item.id);
        if (!cache.match || cache.match.lastSeq < item.lastSeq) cache.match = item;
      }
      const fresh = res.matches.find((m) => m.id === matchIdRef.current);
      if (fresh) {
        setMatch((prev) => (prev && prev.id === fresh.id && prev.lastSeq > fresh.lastSeq ? prev : fresh));
      }
    } catch {
      // Keep the last known list; the socket stays the source of truth for this match.
    }
  };

  /** Creates (or reuses) the browser push subscription and saves the chosen matches on the server. */
  const enablePush = async (matchIds: string[], purpose: 'wicket' | 'reminder' = 'wicket'): Promise<boolean> => {
    const what = purpose === 'reminder' ? 'match reminders' : 'wicket alerts';
    if (!tokenRef.current) {
      setAuthModal({ mode: 'login' });
      showToast(`Log in to turn on ${what}.`);
      return false;
    }
    if (!meta?.push.configured || !meta.push.publicKey) {
      showToast('Push notifications are not set up on this server yet.');
      return false;
    }
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      showToast('This browser does not support background notifications.');
      return false;
    }
    // Ask for permission while the click still counts as a user gesture.
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') {
      showToast('Notifications are blocked. Allow them in your browser settings.');
      return false;
    }
    const existingRegistration = await navigator.serviceWorker.getRegistration();
    if (!existingRegistration) {
      showToast(`${purpose === 'reminder' ? 'Match reminders' : 'Wicket alerts'} need the production app over HTTPS or localhost.`);
      return false;
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(meta.push.publicKey),
      });
    }
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      throw new Error('The browser returned an incomplete push subscription.');
    }
    await api.pushSubscribe(tokenRef.current, {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      matchIds,
    });
    return true;
  };

  /** Removes the browser subscription and the server copy for the current fan. */
  const disablePush = async (): Promise<void> => {
    const currentToken = tokenRef.current;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) return;
      const endpoint = subscription.toJSON().endpoint;
      if (endpoint && currentToken) {
        await api.pushUnsubscribe(currentToken, endpoint).catch(() => undefined);
      }
      await subscription.unsubscribe().catch(() => undefined);
    } catch {
      // Alerts are a progressive enhancement. The in-app feed still shows every wicket.
    }
  };

  const saveAlerts = (ids: string[]) => {
    setAlertMatchIds(ids);
    saveJson(ALERTS_KEY, ids);
  };

  const toggleAlerts = async () => {
    if (!match) return;
    const label = `${match.homeTeam} vs ${match.awayTeam}`;
    if (alertsOn) {
      const next = alertMatchIds.filter((id) => id !== match.id);
      try {
        if (next.length === 0) await disablePush();
        else if (!(await enablePush(next))) return;
        saveAlerts(next);
        showToast(`Wicket alerts off for ${label}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not turn off wicket alerts.');
      }
      return;
    }
    try {
      const next = [...new Set([...alertMatchIds, match.id])];
      if (!(await enablePush(next))) return;
      saveAlerts(next);
      showToast(`Wicket alerts on for ${label}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not turn on wicket alerts.');
    }
  };

  const toggleFixtureReminder = async (fixture: UpcomingFixture) => {
    const label = `${fixture.homeTeam} vs ${fixture.awayTeam}`;
    const reminderOn = alertMatchIds.includes(fixture.id);
    if (reminderOn) {
      const next = alertMatchIds.filter((id) => id !== fixture.id);
      try {
        if (next.length === 0) await disablePush();
        else if (!(await enablePush(next, 'reminder'))) return;
        saveAlerts(next);
        showToast(`Reminder off for ${label}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not turn off this reminder.');
      }
      return;
    }
    try {
      const next = [...new Set([...alertMatchIds, fixture.id])];
      if (!(await enablePush(next, 'reminder'))) return;
      saveAlerts(next);
      showToast(`Reminder on for ${label}. We will alert you 30 minutes before the start.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not turn on this reminder.');
    }
  };

  const loadInitial = async () => {
    setMatchesLoading(true);
    setError(null);
    const initialRoute = parseRoute();
    if (initialRoute.page !== 'match') setLoading(false);
    try {
      const [matchesRes, metaRes] = await Promise.all([
        api.matches(),
        api.meta().catch(() => null),
      ]);
      if (metaRes) setMeta(metaRes);
      setMatches(matchesRes.matches);
      for (const item of matchesRes.matches) {
        const cache = cacheFor(item.id);
        if (!cache.match || cache.match.lastSeq < item.lastSeq) cache.match = item;
        if (cache.lastSeq === undefined) cache.lastSeq = item.lastSeq;
      }
      setMatchesLoading(false);
      if (initialRoute.page === 'match') {
        const snapshot = matchesRes.matches.find((m) => m.id === initialRoute.id);
        if (!snapshot) {
          matchIdRef.current = null;
          setMatchId(null);
          setMatch(null);
          setError('That match is not live right now. Open Live Scores to see the current matches.');
          setLoading(false);
          return;
        }
        const canonical = `/match/${encodeURIComponent(snapshot.id)}`;
        applyMatch(snapshot, { replaceUrl: window.location.pathname !== canonical });
        for (const item of matchesRes.matches) if (item.id !== snapshot.id) void prefetchMatch(item.id);
      }
    } catch (err) {
      setMatchesLoading(false);
      if (initialRoute.page !== 'match') {
        setError(err instanceof Error ? err.message : 'Could not load the app. Please try again.');
        setLoading(false);
        return;
      }
      const cached = loadJson<CachedMatch | null>(matchCacheKey(initialRoute.id), null);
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

  /** Shows a live match in the match centre, using the prefetched copy when it is newer. */
  const applyMatch = (snapshot: MatchSnapshot, options: { pushUrl?: boolean; replaceUrl?: boolean } = {}) => {
    const id = snapshot.id;
    const same = matchIdRef.current === id;
    const cache = cacheFor(id);
    const shown = cache.match && cache.match.lastSeq >= snapshot.lastSeq ? cache.match : snapshot;
    matchIdRef.current = id;
    sinceRef.current = same ? Math.max(sinceRef.current, shown.lastSeq) : Math.max(shown.lastSeq, cache.lastSeq ?? 0);
    setMatchId(id);
    setMatch(shown);
    if (!same) {
      setBalls(cache.balls ?? shown.recentBalls);
      setChat(cache.chat ?? []);
      setLeaderboard(cache.leaderboard ?? []);
      setMyPredictions(cache.myPredictions ?? []);
      setSummary(cache.summary ?? null);
      setActiveTab('live');
      setMatchTab('live');
    }
    setOfflineCachedAt(null);
    setLoading(false);
    setError(null);
    rememberFavourite(id);
    const path = `/match/${encodeURIComponent(id)}`;
    if (options.pushUrl) navigate(path);
    else if (options.replaceUrl) navigate(path, { replace: true });
    void refreshSideData(id);
    void refreshMatch(id);
  };

  const selectMatchTab = (tab: MatchTab) => {
    setMatchTab(tab);
    if (tab !== 'live') setActiveTab('live');
  };

  const installApp = async () => {
    if (!installPrompt) {
      setToast('Open your browser menu and choose "Add to Home screen" or "Install app".');
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 4200);
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') showToast('Krikbuzz Live is being added to your device.');
    } catch {
      showToast('Could not open the install prompt. Use your browser menu instead.');
    }
  };

  const shareMatch = async (target: MatchSnapshot) => {
    const url = `${window.location.origin}/match/${encodeURIComponent(target.id)}`;
    const title = `${target.homeTeam} vs ${target.awayTeam} · Krikbuzz Live`;
    const copyLink = async () => {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('Match link copied.');
      } else {
        showToast(`Share this link: ${url}`);
      }
    };
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text: `Follow ${target.homeTeam} vs ${target.awayTeam} live on Krikbuzz.`, url });
        return;
      }
      await copyLink();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      try {
        await copyLink();
      } catch {
        showToast('Could not share this match. Copy the address bar link instead.');
      }
    }
  };

  /** Match strip click: switches the whole match centre to another match at once. */
  const selectMatch = (snapshot: MatchSnapshot) => {
    if (snapshot.id === matchIdRef.current && displayedMatch) return;
    applyMatch(snapshot, { pushUrl: true });
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  // Keep the route state in step with Back, Forward and nav clicks.
  useEffect(() => {
    const sync = () => setRoute(parseRoute());
    window.addEventListener('popstate', sync);
    window.addEventListener(ROUTE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(ROUTE_EVENT, sync);
    };
  }, []);

  // Initial load.
  useEffect(() => {
    void loadInitial();
  }, []);

  // Theme choice: apply it to the document and remember it.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveJson(THEME_KEY, theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#141816' : '#f2f4f1');
  }, [theme]);

  // Keep the other match scores fresh without a socket each. A ball lands about every 2.5s.
  // The live scores list polls faster than the other pages so scores feel current.
  const fastScorePoll = route.page === 'scores' && route.tab === 'live';
  useEffect(() => {
    const id = window.setInterval(() => {
      if (navigator.onLine !== false) void refreshMatches();
    }, fastScorePoll ? 1_500 : 3_500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fastScorePoll]);

  useEffect(() => {
    if (route.page === 'match') {
      document.title = displayedMatch ? `${displayedMatch.homeTeam} vs ${displayedMatch.awayTeam} · Krikbuzz Live` : 'Match Centre · Krikbuzz Live';
    } else if (route.page === 'schedule') {
      document.title = 'Schedule · Krikbuzz Live';
    } else if (route.page === 'series') {
      document.title = 'Series · Krikbuzz Live';
    } else if (route.page === 'my') {
      document.title = 'My Krikbuzz · Krikbuzz Live';
    } else if (route.page === 'admin') {
      document.title = 'Admin control room · Krikbuzz Live';
    } else if (route.page === 'result') {
      document.title = 'Result & scorecard · Krikbuzz Live';
    } else if (route.page === 'rankings') {
      document.title = 'ICC Rankings · Krikbuzz Live';
    } else if (route.page === 'players') {
      document.title = 'Players · Krikbuzz Live';
    } else if (route.page === 'player') {
      document.title = 'Player profile · Krikbuzz Live';
    } else if (route.page === 'teams') {
      document.title = 'Teams · Krikbuzz Live';
    } else if (route.page === 'team') {
      document.title = 'Team profile · Krikbuzz Live';
    } else {
      document.title = route.tab === 'recent'
        ? 'Recent Results · Krikbuzz Live'
        : route.tab === 'upcoming' ? 'Upcoming Matches · Krikbuzz Live' : 'Live Scores · Krikbuzz Live';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, displayedMatch]);

  // Open the match in the address bar. Works for nav clicks, shared links and Back/Forward.
  useEffect(() => {
    if (route.page !== 'match' || matchesLoading) return;
    const id = route.id;
    if (matchIdRef.current === id && matchId === id) return;
    const snapshot = matches.find((m) => m.id === id);
    if (snapshot) {
      applyMatch(snapshot);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.match(id)
      .then((res) => {
        if (cancelled) return;
        const cache = cacheFor(id);
        cache.match = res.match;
        cache.lastSeq = Math.max(cache.lastSeq ?? 0, res.match.lastSeq);
        applyMatch(res.match);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : 'Could not load that match. Please try again.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, matches, matchesLoading]);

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

  // WebSocket: only on the match centre page. Replays from sinceRef, then receives live events.
  useEffect(() => {
    if (!activeMatchId || matchId !== activeMatchId) return;
    const socketMatchId = activeMatchId;
    let stopped = false;
    let socket: WebSocket | null = null;
    let timer: number | undefined;
    let attempt = 0;

    const connect = () => {
      if (stopped) return;
      setConnection((prev) => (prev === 'offline' ? 'offline' : attempt === 0 ? 'connecting' : 'reconnecting'));
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(socketMatchId)}&since=${sinceRef.current}`;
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
        void refreshMatch(socketMatchId);
        void refreshSideData(socketMatchId);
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
          if (ball.matchId !== socketMatchId) return;
          if (ball.seq <= sinceRef.current) return;
          sinceRef.current = ball.seq;
          const append = (prev: BallEvent[]) => {
            const sameCycle = prev.filter((b) => b.cycle === ball.cycle);
            if (sameCycle.some((b) => b.seq === ball.seq)) return sameCycle;
            return [...sameCycle, ball].slice(-200);
          };
          setBalls(append);
          cacheFor(socketMatchId).balls = append(detailsRef.current[socketMatchId]?.balls ?? []);
          cacheFor(socketMatchId).lastSeq = ball.seq;
          void refreshMatch(socketMatchId);
        } else if (data.type === 'commentary') {
          setBalls((prev) => prev.map((b) => (
            b.seq === data.seq ? { ...b, commentary: data.commentary, commentarySource: 'llm' } : b
          )));
        } else if (data.type === 'chat') {
          appendChat({
            id: data.id,
            matchId: data.matchId ?? socketMatchId,
            userId: data.userId,
            userName: data.userName,
            text: data.text,
            createdAt: data.createdAt,
          });
        } else if (data.type === 'summary') {
          setSummary({
            matchId: data.matchId ?? socketMatchId,
            cycle: data.cycle,
            innings: data.innings,
            battingTeam: data.battingTeam,
            summary: data.summary,
            highlights: Array.isArray(data.highlights) ? data.highlights : [],
            source: data.source,
            createdAt: data.createdAt,
          });
        } else if (data.type === 'leaderboard') {
          void refreshLeaderboard(socketMatchId);
          void refreshMyPredictions(socketMatchId);
        } else if (data.type === 'result') {
          void refreshMatch(socketMatchId);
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
  }, [activeMatchId, matchId]);

  // Polling fallback only while the match centre is open and the socket is not live.
  useEffect(() => {
    if (!activeMatchId || matchId !== activeMatchId || connection === 'live') return;
    const id = window.setInterval(() => {
      if (navigator.onLine === false) return;
      void refreshMatch(activeMatchId);
    }, 4000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMatchId, matchId, connection]);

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
    if (alertMatchIds.length > 0) {
      saveAlerts([]);
      void disablePush();
    }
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

  const navSection: NavSection | null = route.page === 'match' || route.page === 'scores' || route.page === 'result'
    ? 'scores'
    : route.page === 'schedule' ? 'schedule'
      : route.page === 'series' ? 'series'
        : route.page === 'teams' || route.page === 'team' ? 'teams'
        : route.page === 'rankings' ? 'rankings'
          : route.page === 'players' || route.page === 'player' ? 'players'
            : route.page === 'my' ? 'my'
              : route.page === 'admin' ? 'admin' : null;
  const isMatchPage = route.page === 'match';
  const matchView = displayedMatch ? match : null;
  const viewBalls = matchView ? balls.filter((b) => b.cycle === matchView.cycle) : [];

  return (
    <div id="top" className="app">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Header
        user={user}
        connection={isMatchPage && displayedMatch ? connection : null}
        theme={theme}
        activeNav={navSection}
        alertMatchLabel={isMatchPage && displayedMatch ? `${displayedMatch.homeTeam} vs ${displayedMatch.awayTeam}` : null}
        alertsOn={alertsOn}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onToggleAlerts={() => void toggleAlerts()}
        onOpenAuth={openAuth}
        onLogout={logout}
        showInstall={showInstall}
        onInstall={() => void installApp()}
      />

      <main id="main-content" className="container" tabIndex={-1}>
        {isMatchPage ? (
          <>
            {offlineCachedAt && (
              <div className="offline-banner" role="status">
                <WifiOffIcon width={20} height={20} />
                <div>
                  <strong>You are offline.</strong> Showing the scorecard saved {relativeTime(offlineCachedAt)}. Live updates resume when the connection returns.
                </div>
              </div>
            )}

            <a className="back-link" href="/scores/live" onClick={(event) => handleNavClick(event, '/scores/live')}>
              ← All live scores
            </a>

            {matches.length > 0 && (
              <MatchStrip matches={matches} currentId={matchId} favouriteId={favouriteId} onSelect={selectMatch} />
            )}

            {loading ? (
              <LoadingState />
            ) : error && !matchView ? (
              <ErrorState message={error} onRetry={() => void loadInitial()} />
            ) : matchView ? (
              <>
                <div className="match-tabs-row">
                  <div className="match-tabs" role="group" aria-label="Match views">
                    {MATCH_TABS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`match-tab ${matchTab === item.id ? 'is-active' : ''}`}
                        aria-pressed={matchTab === item.id}
                        onClick={() => selectMatchTab(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="button button-ghost button-sm share-button"
                    onClick={() => void shareMatch(matchView)}
                  >
                    <ShareIcon width={15} height={15} /> Share match
                  </button>
                </div>

                <div className={`content-grid ${matchTab !== 'live' ? 'content-grid-wide' : ''}`}>
                  <div className={`main-col ${activeTab !== 'live' && matchTab === 'live' ? 'tab-hidden' : ''}`}>
                    {matchTab === 'live' && (
                      <>
                        <ScoreHero match={matchView} balls={balls} />
                        <MomentumStrip matchId={matchView.id} cycle={matchView.cycle} lastSeq={matchView.lastSeq} />
                        <SummaryCard summary={summary} />
                        <BallFeed balls={viewBalls} />
                      </>
                    )}
                    {matchTab === 'scorecard' && (
                      <LiveScorecard matchId={matchView.id} cycle={matchView.cycle} lastSeq={matchView.lastSeq} />
                    )}
                    {matchTab === 'squads' && <MatchSquadsPanel matchId={matchView.id} />}
                    {matchTab === 'commentary' && <BallFeed balls={viewBalls} />}
                  </div>

                <aside className={`side-col ${matchTab !== 'live' ? 'tab-hidden' : ''}`} aria-label="Fan features">
                  <div className={`side-panel ${activeTab !== 'predict' ? 'tab-hidden' : ''}`}>
                    <Predictions
                      match={matchView}
                      user={user}
                      token={token}
                      myPredictions={myPredictions}
                      onOpenAuth={openAuth}
                      onSaved={onPredictionSaved}
                      onRefresh={async () => {
                        await Promise.all([refreshMatch(matchView.id), refreshMyPredictions(matchView.id)]);
                      }}
                    />
                    <Leaderboard entries={leaderboard} user={user} />
                  </div>

                  <div className={`side-panel ${activeTab !== 'chat' ? 'tab-hidden' : ''}`}>
                    <Chat
                      matchId={matchView.id}
                      messages={chat}
                      user={user}
                      token={token}
                      onOpenAuth={openAuth}
                      onMessageSent={appendChat}
                    />
                  </div>

                  <div className={`side-panel ${activeTab !== 'ask' ? 'tab-hidden' : ''}`}>
                    <AskMatch matchId={matchView.id} />
                  </div>
                </aside>
                </div>
              </>
            ) : null}
          </>
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadInitial()} />
        ) : route.page === 'scores' ? (
          <LiveScoresPage
            tab={route.tab}
            matches={matches}
            loading={matchesLoading}
            favouriteId={favouriteId}
            alertMatchIds={alertMatchIds}
            onToggleReminder={(fixture) => void toggleFixtureReminder(fixture)}
          />
        ) : route.page === 'schedule' ? (
          <SchedulePage
            alertMatchIds={alertMatchIds}
            onToggleReminder={(fixture) => void toggleFixtureReminder(fixture)}
          />
        ) : route.page === 'series' ? (
          <SeriesPage
            matches={matches}
            alertMatchIds={alertMatchIds}
            onToggleReminder={(fixture) => void toggleFixtureReminder(fixture)}
          />
        ) : route.page === 'my' ? (
          <MyPage
            user={user}
            token={token}
            matches={matches}
            favouriteId={favouriteId}
            alertMatchIds={alertMatchIds}
            onToggleReminder={(fixture) => void toggleFixtureReminder(fixture)}
            onOpenAuth={openAuth}
          />
        ) : route.page === 'admin' ? (
          <AdminPage
            user={user}
            token={token}
            matches={matches}
            onOpenAuth={openAuth}
            onToast={showToast}
          />
        ) : route.page === 'result' ? (
          <ResultDetailPage matchId={route.id} cycle={route.cycle} />
        ) : route.page === 'rankings' ? (
          <RankingsPage />
        ) : route.page === 'players' ? (
          <PlayersPage />
        ) : route.page === 'player' ? (
          <PlayerProfilePage playerId={route.id} />
        ) : route.page === 'teams' ? (
          <TeamsPage />
        ) : route.page === 'team' ? (
          <TeamPage
            teamId={route.id}
            matches={matches}
            alertMatchIds={alertMatchIds}
            onToggleReminder={(fixture) => void toggleFixtureReminder(fixture)}
          />
        ) : null}

        <footer className="page-foot">
          <span>Krikbuzz Live demo</span>
          <span aria-hidden="true">·</span>
          <span>Live simulator: one ball every {meta ? `${(meta.simulator.tickMs / 1000).toFixed(meta.simulator.tickMs % 1000 === 0 ? 0 : 1)}s` : 'few seconds'}</span>
          <span aria-hidden="true">·</span>
          <span>
            {meta?.llm.configured ? `AI: ${meta.llm.provider}` : 'Instant data engine'}
            {' · '}answers use stored match data only
          </span>
        </footer>
      </main>

      {isMatchPage && matchView && !loading && (
        <MobileNav
          active={activeTab}
          onChange={(next) => {
            setActiveTab(next);
            setMatchTab('live');
          }}
        />
      )}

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
