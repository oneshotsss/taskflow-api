const app = require('./app');
const { initDatabase, getPool, closePool } = require('./db/pool');
const { runSchemaMigrations, runBackgroundMigrations } = require('./db/migrations');
const { seed } = require('./db/seed');
const { state: health } = require('./health');
const logger = require('./utils/logger');
const { port: PORT, repoType: REPO_TYPE } = require('./config');

// Start-up order (spec.md §8):
//   1. fail-fast DB check
//   2. schema migrations — BLOCKING, before listen (short lock/statement timeouts)
//   3. seed — only if SEED_ON_START=true (staging), separate from migrations
//   4. listen -> GET /ready = 200 -> the platform switches traffic to this instance
//   5. data + index migrations — in the background, never block start-up
const start = async () => {
  if (REPO_TYPE === 'postgres') {
    logger.info('Initializing PostgreSQL connection pool...');
    await initDatabase();
    await runSchemaMigrations(getPool());
    if (process.env.SEED_ON_START === 'true') await seed();
  } else {
    logger.info('Running with in-memory repository (prototype mode)');
  }

  const server = app.listen(PORT, () => {
    logger.info(`Taskflow API server running on port ${PORT} [repo: ${REPO_TYPE}]`);
    if (REPO_TYPE === 'postgres') runBackgroundMigrations(getPool());
  });

  // Blue-green: when the platform retires this (old) instance it sends SIGTERM.
  // Stop being ready, finish in-flight requests, then close the pool.
  const shutdown = (signal) => {
    logger.info(`${signal} received, draining connections`);
    health.shuttingDown = true;
    server.close(async () => {
      await closePool();
      logger.info('Shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

start().catch((err) => {
  logger.error('Fatal startup error, terminating process', err);
  process.exit(1);
});
