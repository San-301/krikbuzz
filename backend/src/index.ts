import { createKrikbuzz } from './app';

async function main(): Promise<void> {
  const ctx = await createKrikbuzz();
  const { port, host } = await ctx.listen();
  console.log('');
  console.log('  Krikbuzz Live');
  console.log(`  API + WebSocket : http://${host}:${port}`);
  console.log(`  Health          : http://${host}:${port}/api/health`);
  console.log(`  AI provider     : ${ctx.ai.info().configured ? `${ctx.ai.info().provider} (${ctx.ai.info().model})` : 'instant grounded mode (no LLM key set)'}`);
  console.log(`  Storage         : ${ctx.store.kind}${ctx.store.kind === 'postgres' ? ` (PostgreSQL schema: ${ctx.config.databaseSchema})` : ''}`);
  console.log(`  Event hub       : ${ctx.hub.kind}`);
  const matchCount = ctx.simulators.size;
  console.log(`  Simulators      : ${ctx.simulator.isLeader ? `${matchCount} matches, one ball every ${ctx.config.simTickMs} ms` : 'disabled on this instance'}`);
  console.log('');
  if (ctx.config.jwtSecret === 'krikbuzz-dev-secret-change-me') {
    console.warn('  [warn] Using the development JWT secret. Set JWT_SECRET before deploying.');
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[krikbuzz] ${signal} received, shutting down...`);
    try {
      await ctx.close();
    } catch (err) {
      console.error('[krikbuzz] shutdown error:', err);
    }
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[krikbuzz] failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
