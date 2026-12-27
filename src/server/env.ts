import dotenv from 'dotenv';

dotenv.config();

export interface LLMConfig {
  provider: 'groq' | 'gemini' | 'openrouter' | 'byteplus' | 'compatible' | 'none';
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  corsOrigin: string;
  dbPath: string;
  /** When set, PostgreSQL is used instead of SQLite. */
  databaseUrl: string | null;
  databaseSchema: string;
  jwtSecret: string;
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  simTickMs: number;
  simulatorEnabled: boolean;
  redisUrl: string | null;
  llm: LLMConfig;
  push: { publicKey: string; privateKey: string; subject: string };
}

function selectedLLM(env: NodeJS.ProcessEnv): LLMConfig {
  const timeoutMs = Number(env.LLM_TIMEOUT_MS || 6000);
  const explicit = (env.LLM_PROVIDER || '').trim().toLowerCase();
  const provider = explicit || (
    env.GROQ_API_KEY ? 'groq'
      : env.GEMINI_API_KEY ? 'gemini'
        : env.OPENROUTER_API_KEY ? 'openrouter'
          : env.ARK_API_KEY ? 'byteplus'
            : env.LLM_API_KEY && env.LLM_BASE_URL ? 'compatible'
              : 'none'
  );

  switch (provider) {
    case 'groq':
      return {
        provider: 'groq',
        apiKey: env.GROQ_API_KEY || env.LLM_API_KEY || '',
        baseUrl: env.LLM_BASE_URL || 'https://api.groq.com/openai/v1',
        model: env.LLM_MODEL || 'openai/gpt-oss-20b',
        timeoutMs,
      };
    case 'gemini':
      return {
        provider: 'gemini',
        apiKey: env.GEMINI_API_KEY || env.LLM_API_KEY || '',
        baseUrl: env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta',
        model: env.LLM_MODEL || 'gemini-2.5-flash',
        timeoutMs,
      };
    case 'openrouter':
      return {
        provider: 'openrouter',
        apiKey: env.OPENROUTER_API_KEY || env.LLM_API_KEY || '',
        baseUrl: env.LLM_BASE_URL || 'https://openrouter.ai/api/v1',
        model: env.LLM_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
        timeoutMs,
      };
    case 'byteplus':
      return {
        provider: 'byteplus',
        apiKey: env.ARK_API_KEY || env.LLM_API_KEY || '',
        baseUrl: env.BYTEPLUS_BASE_URL || env.LLM_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
        model: env.BYTEPLUS_MODEL || env.ARK_MODEL || env.LLM_MODEL || '',
        timeoutMs,
      };
    case 'compatible':
    case 'openai':
      return {
        provider: 'compatible',
        apiKey: env.LLM_API_KEY || '',
        baseUrl: env.LLM_BASE_URL || '',
        model: env.LLM_MODEL || '',
        timeoutMs,
      };
    default:
      return { provider: 'none', apiKey: '', baseUrl: '', model: '', timeoutMs };
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const simTickMs = Number(env.SIM_TICK_MS || 2500);
  const rawPort = Number(env.PORT);
  const port = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 4000;
  return {
    port,
    host: env.HOST || '127.0.0.1',
    nodeEnv: env.NODE_ENV || 'development',
    corsOrigin: env.CORS_ORIGIN || '*',
    dbPath: env.DB_PATH || './data/krikbuzz.db',
    databaseUrl: env.DATABASE_URL?.trim() || null,
    databaseSchema: (env.PG_SCHEMA || 'public').trim(),
    jwtSecret: env.JWT_SECRET || 'krikbuzz-dev-secret-change-me',
    adminEmail: (env.ADMIN_EMAIL || 'admin@krikbuzz.dev').toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD || 'admin123',
    adminName: env.ADMIN_NAME || 'Krikbuzz Admin',
    simTickMs: Number.isFinite(simTickMs) && simTickMs > 0 ? simTickMs : 2500,
    simulatorEnabled: env.SIMULATOR_ENABLED !== 'false',
    redisUrl: env.REDIS_URL || null,
    llm: selectedLLM(env),
    push: {
      publicKey: (env.VAPID_PUBLIC_KEY || '').trim(),
      privateKey: (env.VAPID_PRIVATE_KEY || '').trim(),
      subject: (env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.dev').trim(),
    },
  };
}
