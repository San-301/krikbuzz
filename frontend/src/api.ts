import type {
  AuthResponse,
  BallEvent,
  Bucket,
  ChatMessage,
  GlobalLeaderboardEntry,
  LeaderboardResponse,
  MatchSnapshot,
  MatchSquads,
  MyPredictionsResponse,
  MySummaryResponse,
  PlayerGender,
  PlayerProfile,
  PlayerSummary,
  PredictionRecord,
  PredictionTarget,
  RankingCategory,
  RankingFormat,
  RankingsResponse,
  ResultDetailResponse,
  ResultRecord,
  ScorecardData,
  SeriesSummary,
  SummaryRecord,
  TeamDetail,
  TeamSummary,
  UpcomingFixture,
  UpcomingPreview,
  UserPublic,
} from '../../shared/types';

export class ApiError extends Error {
  status: number;
  code?: string;
  reason?: string;
  retryAfterMs?: number;
  target?: PredictionTarget;
  prediction?: PredictionRecord;

  constructor(status: number, message: string, body?: {
    code?: string;
    reason?: string;
    retryAfterMs?: number;
    target?: PredictionTarget;
    prediction?: PredictionRecord;
  }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code;
    this.reason = body?.reason;
    this.retryAfterMs = body?.retryAfterMs;
    this.target = body?.target;
    this.prediction = body?.prediction;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Network unavailable. Check your connection and try again.', { code: 'NETWORK' });
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const body = (data || {}) as {
      error?: string;
      code?: string;
      reason?: string;
      retryAfterMs?: number;
      target?: PredictionTarget;
      prediction?: PredictionRecord;
    };
    throw new ApiError(response.status, body.error || `Request failed (${response.status})`, {
      code: body.code,
      reason: body.reason,
      retryAfterMs: body.retryAfterMs,
      target: body.target,
      prediction: body.prediction,
    });
  }
  return data as T;
}

export interface MetaResponse {
  llm: { configured: boolean; provider: string; model: string | null };
  realtime: { transport: string; hub: string };
  storage: { engine: string };
  push: { configured: boolean; publicKey: string | null };
  simulator: { tickMs: number; leader: boolean };
  buckets: Bucket[];
  scoring: { exact: number; adjacent: number };
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  /** Matches this browser wants wicket alerts for. */
  matchIds: string[];
}

export const api = {
  meta: () => request<MetaResponse>('/api/meta'),
  signup: (body: { name: string; email: string; password: string }) =>
    request<AuthResponse>('/api/auth/signup', { method: 'POST', body }),
  login: (body: { email: string; password: string }) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body }),
  me: (token: string) => request<{ user: UserPublic }>('/api/auth/me', { token }),

  matches: () => request<{ matches: MatchSnapshot[] }>('/api/matches'),
  match: (id: string) => request<{ match: MatchSnapshot }>(`/api/matches/${encodeURIComponent(id)}`),
  matchSquads: (id: string) => request<{ squads: MatchSquads | null }>(`/api/matches/${encodeURIComponent(id)}/squads`),
  results: (limit = 20) => request<{ results: ResultRecord[] }>(`/api/results?limit=${limit}`),
  resultDetail: (matchId: string, cycle: number) =>
    request<ResultDetailResponse>(`/api/results/${encodeURIComponent(matchId)}/${cycle}`),
  upcoming: () => request<{ upcoming: UpcomingFixture[] }>('/api/upcoming'),
  upcomingPreview: (id: string) =>
    request<UpcomingPreview>(`/api/upcoming/${encodeURIComponent(id)}/preview`),
  series: () => request<{ series: SeriesSummary[] }>('/api/series'),
  rankings: (params: { gender: PlayerGender; format: RankingFormat; category: RankingCategory }) =>
    request<RankingsResponse>(
      `/api/rankings?gender=${params.gender}&format=${encodeURIComponent(params.format)}&category=${params.category}`,
    ),
  players: (q = '') =>
    request<{ players: PlayerSummary[] }>(`/api/players${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`),
  player: (id: string) =>
    request<{ player: PlayerProfile }>(`/api/players/${encodeURIComponent(id)}`),
  teams: (q = '') =>
    request<{ teams: TeamSummary[] }>(`/api/teams${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`),
  team: (id: string) =>
    request<{ team: TeamDetail }>(`/api/teams/${encodeURIComponent(id)}`),
  scorecard: (id: string) =>
    request<{ scorecard: ScorecardData }>(`/api/matches/${encodeURIComponent(id)}/scorecard`),
  globalLeaderboard: () =>
    request<{ leaderboard: GlobalLeaderboardEntry[] }>('/api/leaderboard/global'),
  mySummary: (token: string) =>
    request<MySummaryResponse>('/api/me/summary', { token }),

  ballsSince: (id: string, since: number) =>
    request<{ balls: BallEvent[] }>(`/api/matches/${encodeURIComponent(id)}/balls?since=${since}`),
  cycleBalls: (id: string, cycle: number) =>
    request<{ balls: BallEvent[] }>(`/api/matches/${encodeURIComponent(id)}/cycles/${cycle}/balls`),

  leaderboard: (id: string) =>
    request<LeaderboardResponse>(`/api/matches/${encodeURIComponent(id)}/leaderboard`),
  myPredictions: (id: string, token: string) =>
    request<MyPredictionsResponse>(`/api/matches/${encodeURIComponent(id)}/predictions/me`, { token }),
  predict: (id: string, token: string, body: { innings: number; over: number; bucket: Bucket }) =>
    request<{ prediction: PredictionRecord; target: PredictionTarget }>(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      token,
      body,
    }),

  chat: (id: string, limit = 60) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat?limit=${limit}`),
  sendChat: (id: string, token: string, text: string) =>
    request<{ message: ChatMessage }>(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      token,
      body: { text },
    }),

  ask: (id: string, question: string) =>
    request<{ answer: string; source: 'data' | 'llm' | 'refusal' }>(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: { question },
    }),

  latestSummary: (id: string) =>
    request<{ summary: SummaryRecord | null }>(`/api/matches/${encodeURIComponent(id)}/summary/latest`),

  adminUsers: (token: string) =>
    request<{ users: UserPublic[] }>('/api/admin/users', { token }),
  adminChat: (matchId: string, token: string) =>
    request<{ messages: ChatMessage[] }>(`/api/admin/chat?matchId=${encodeURIComponent(matchId)}`, { token }),
  adminPredictions: (matchId: string, token: string) =>
    request<{ predictions: PredictionRecord[] }>(`/api/admin/predictions?matchId=${encodeURIComponent(matchId)}`, { token }),
  adminResetCycle: (matchId: string, token: string) =>
    request<{ ok: true; match: MatchSnapshot | null }>(`/api/matches/${encodeURIComponent(matchId)}/reset-cycle`, {
      method: 'POST',
      token,
    }),

  simulate: (id: string, token: string, action: 'ball' | 'start' | 'stop') =>
    request<{ ok: true; action?: string; auto?: boolean; match?: MatchSnapshot | null }>(
      `/api/matches/${encodeURIComponent(id)}/simulate`,
      { method: 'POST', token, body: { action } },
    ),

  pushSubscribe: (token: string, subscription: PushSubscriptionInput) =>
    request<{ ok: true }>('/api/push/subscribe', { method: 'POST', token, body: subscription }),
  pushUnsubscribe: (token: string, endpoint: string) =>
    request<{ ok: true }>('/api/push/subscribe', { method: 'DELETE', token, body: { endpoint } }),
};
