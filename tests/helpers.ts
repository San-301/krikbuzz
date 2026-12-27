import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKrikbuzz, type CreateOptions, type Krikbuzz } from '../backend/src/app';
import { dropPgSchema } from '../backend/src/pgDb';

export interface TestBackend {
  ctx: Krikbuzz;
  cleanup: () => Promise<void>;
}

export interface TestStorage {
  /** Opens the same SQLite file or PostgreSQL schema again, like a server restart. */
  open: (options: Omit<CreateOptions, 'dbPath'>) => Promise<Krikbuzz>;
  cleanup: () => Promise<void>;
}

/** One storage location that can be opened more than once, to test data after a restart. */
export async function createTestStorage(prefix: string): Promise<TestStorage> {
  const pgUrl = process.env.TEST_DATABASE_URL?.trim();
  if (pgUrl) {
    const schema = `krikbuzz_test_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
    return {
      open: (options) => createKrikbuzz({ ...options, databaseUrl: pgUrl, databaseSchema: schema }),
      cleanup: async () => {
        await dropPgSchema(pgUrl, schema).catch((err) => {
          console.warn('[tests] PostgreSQL schema cleanup failed:', err instanceof Error ? err.message : err);
        });
      },
    };
  }

  const tempDir = mkdtempSync(join(tmpdir(), prefix));
  const dbPath = join(tempDir, 'test.db');
  return {
    open: (options) => createKrikbuzz({ ...options, databaseUrl: null, dbPath }),
    cleanup: async () => {
      rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

/**
 * Uses SQLite by default. Set TEST_DATABASE_URL to run the exact same contract tests on
 * PostgreSQL. Each test file gets its own schema, so files can run in parallel and never
 * touch the app's public tables.
 */
export async function createTestBackend(
  prefix: string,
  options: Omit<CreateOptions, 'dbPath'>,
): Promise<TestBackend> {
  const pgUrl = process.env.TEST_DATABASE_URL?.trim();
  if (pgUrl) {
    const schema = `krikbuzz_test_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
    const ctx = await createKrikbuzz({ ...options, databaseUrl: pgUrl, databaseSchema: schema });
    return {
      ctx,
      cleanup: async () => {
        await ctx.close().catch(() => undefined);
        await dropPgSchema(pgUrl, schema).catch((err) => {
          console.warn('[tests] PostgreSQL schema cleanup failed:', err instanceof Error ? err.message : err);
        });
      },
    };
  }

  const tempDir = mkdtempSync(join(tmpdir(), prefix));
  const ctx = await createKrikbuzz({ ...options, databaseUrl: null, dbPath: join(tempDir, 'test.db') });
  return {
    ctx,
    cleanup: async () => {
      await ctx.close().catch(() => undefined);
      rmSync(tempDir, { recursive: true, force: true });
    },
  };
}
