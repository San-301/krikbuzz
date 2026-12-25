import type {
  AuthResponse,
  BallEvent,
  Bucket,
  ChatMessage,
  LeaderboardResponse,
  MatchSnapshot,
  MyPredictionsResponse,
  PredictionRecord,
  PredictionTarget,
  SummaryRecord,
  UserPublic,
} from '../shared/types';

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
  simulator: { tickMs: number; leader: boolean };
  buckets: Bucket[];
  scoring: { exact: number; adjacent: number };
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
  ballsSince: (id: string, since: number) =>
    request<{ balls: BallEvent[] }>(`/api/matches/${encodeURIComponent(id)}/balls?since=${since}`),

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
};
