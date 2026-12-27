export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function shortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(iso: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  if (!Number.isFinite(diff)) return 'recently';
  if (diff < 60_000) return 'just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

/** Real calendar date, for example "Sat, 27 Dec 2026". */
export function formatFullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Local start time, for example "7:30 pm". */
export function formatTimeOfDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string): string {
  const day = formatFullDate(iso);
  const time = formatTimeOfDay(iso);
  return day && time ? `${day} · ${time}` : day || time;
}

/** Groups dates by the local calendar day. */
export function localDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or disabled; the live app still works without it.
  }
}

export function ballLabel(ball: { over: number; ball: number; extra: string | null }): string {
  const abbr = ball.extra === 'wide' ? 'wd' : ball.extra === 'no-ball' ? 'nb' : ball.extra === 'bye' ? 'b' : ball.extra === 'leg-bye' ? 'lb' : '';
  return `${ball.over}.${ball.ball}${abbr}`;
}

export function ballPill(ball: { runs: number; isWicket: boolean; extra: string | null; batRuns: number }): string {
  if (ball.isWicket) return 'W';
  if (ball.extra === 'wide') return `${ball.runs}wd`;
  if (ball.extra === 'no-ball') return `${ball.runs}nb`;
  if (ball.extra === 'bye') return `${ball.runs}b`;
  if (ball.extra === 'leg-bye') return `${ball.runs}lb`;
  return String(ball.runs);
}

export function ordinalInnings(innings: number): string {
  return innings === 1 ? '1st innings' : innings === 2 ? '2nd innings' : `${innings}th innings`;
}

/** Short countdown to a future start time, for example "Starts in 2d 4h". */
export function countdownText(iso: string, now: number = Date.now()): string {
  const start = new Date(iso).getTime();
  if (!Number.isFinite(start)) return '';
  const diff = start - now;
  if (diff <= 0) return 'Starting soon';
  const totalMinutes = Math.floor(diff / 60_000);
  if (totalMinutes < 1) return 'Starts in under 1m';
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `Starts in ${days}d ${hours}h`;
  if (hours > 0) return `Starts in ${hours}h ${minutes}m`;
  return `Starts in ${minutes}m`;
}
