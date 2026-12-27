import type { MouseEvent } from 'react';

export type ScoresTab = 'live' | 'recent' | 'upcoming';

export type Route =
  | { page: 'scores'; tab: ScoresTab }
  | { page: 'match'; id: string }
  | { page: 'schedule' }
  | { page: 'series' }
  | { page: 'my' }
  | { page: 'admin' }
  | { page: 'result'; id: string; cycle: number }
  | { page: 'rankings' }
  | { page: 'players' }
  | { page: 'player'; id: string }
  | { page: 'teams' }
  | { page: 'team'; id: string };

/** Fired after a client-side page change, so the app can re-read the route. */
export const ROUTE_EVENT = 'krikbuzz:route';

interface BrowserWindow {
  location: { pathname: string; search: string };
  history: {
    pushState: (state: null, title: string, url: string) => void;
    replaceState: (state: null, title: string, url: string) => void;
  };
  dispatchEvent: (event: Event) => boolean;
  scrollTo: (options: { top: number; behavior: 'auto' }) => void;
}

/** Keeps the router safe to import in Node tests and server type checks. */
function browserWindow(): BrowserWindow {
  return globalThis as unknown as BrowserWindow;
}

function decodeId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Maps the browser address to a page. Old `?match=<id>` links still open the match centre. */
export function parseRoute(
  pathname: string = browserWindow().location?.pathname ?? '/',
  search: string = browserWindow().location?.search ?? '',
): Route {
  const path = pathname.replace(/\/+$/, '') || '/';

  const match = path.match(/^\/match\/([^/]+)$/);
  if (match) return { page: 'match', id: decodeId(match[1]) };

  const result = path.match(/^\/result\/([^/]+)\/(\d+)$/);
  if (result) return { page: 'result', id: decodeId(result[1]), cycle: Number(result[2]) };

  const player = path.match(/^\/players\/([^/]+)$/);
  if (player) return { page: 'player', id: decodeId(player[1]) };

  const team = path.match(/^\/teams\/([^/]+)$/);
  if (team) return { page: 'team', id: decodeId(team[1]) };

  if (path === '/schedule') return { page: 'schedule' };
  if (path === '/series') return { page: 'series' };
  if (path === '/my') return { page: 'my' };
  if (path === '/admin') return { page: 'admin' };
  if (path === '/rankings') return { page: 'rankings' };
  if (path === '/players') return { page: 'players' };
  if (path === '/teams') return { page: 'teams' };

  if (path === '/' || path === '/scores' || path.startsWith('/scores/')) {
    const legacy = new URLSearchParams(search).get('match');
    if (legacy && (path === '/' || path === '/scores')) return { page: 'match', id: legacy };
    if (path === '/scores/recent') return { page: 'scores', tab: 'recent' };
    if (path === '/scores/upcoming') return { page: 'scores', tab: 'upcoming' };
    return { page: 'scores', tab: 'live' };
  }

  return { page: 'scores', tab: 'live' };
}

export function routePath(route: Route): string {
  if (route.page === 'match') return `/match/${encodeURIComponent(route.id)}`;
  if (route.page === 'schedule') return '/schedule';
  if (route.page === 'series') return '/series';
  if (route.page === 'my') return '/my';
  if (route.page === 'admin') return '/admin';
  if (route.page === 'result') return `/result/${encodeURIComponent(route.id)}/${route.cycle}`;
  if (route.page === 'rankings') return '/rankings';
  if (route.page === 'players') return '/players';
  if (route.page === 'player') return `/players/${encodeURIComponent(route.id)}`;
  if (route.page === 'teams') return '/teams';
  if (route.page === 'team') return `/teams/${encodeURIComponent(route.id)}`;
  return route.tab === 'live' ? '/scores/live' : `/scores/${route.tab}`;
}

/** Changes the page without a reload and tells the app to update. */
export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const win = browserWindow();
  const current = win.location.pathname + win.location.search;
  if (current !== to) {
    if (options.replace) win.history.replaceState(null, '', to);
    else win.history.pushState(null, '', to);
  }
  if (!options.replace) {
    win.dispatchEvent(new Event(ROUTE_EVENT));
    win.scrollTo({ top: 0, behavior: 'auto' });
  }
}

/** Use on an anchor's onClick so normal clicks stay inside the single-page app. */
export function handleNavClick(event: MouseEvent<HTMLAnchorElement>, to: string): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(to);
}
