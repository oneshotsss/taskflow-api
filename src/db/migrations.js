// Versioned migrations, split into three steps that run differently
// (spec.md §8, ADR-0009):
//
//   schema  — migrations/schema/*.sql  DDL, BLOCKING: runs before the server
//             listens. Short lock_timeout/statement_timeout, so a migration
//             stuck behind a lock fails fast instead of hanging the deploy.
//   data    — migrations/data/*.js     data updates, NON-BLOCKING: run after the
//             server is listening, in small batches (each its own transaction).
//   indexes — migrations/indexes/*.js  CREATE INDEX CONCURRENTLY, NON-BLOCKING:
//             run after the server is listening, with NO statement timeout —
//             on a big table this can take an hour, and it must not sit inside
//             the start-up path ("timeout -> crash -> restart" loop).
//
// Applied migrations are recorded in schema_migrations (step, name). A PostgreSQL
// advisory lock per step makes concurrent instances (old + new during blue-green,
// or several replicas) safe: only one of them applies a step at a time.
const fs = require('node:fs');
const path = require('node:path');
const logger = require('../utils/logger');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'migrations');

// Arbitrary but fixed advisory-lock keys, one per step.
const LOCK_KEYS = { schema: 727001, data: 727002, indexes: 727003 };

const SCHEMA_LOCK_TIMEOUT = process.env.MIGRATION_LOCK_TIMEOUT || '5s';
const SCHEMA_STATEMENT_TIMEOUT = process.env.MIGRATION_STATEMENT_TIMEOUT || '60s';
// How long a new instance waits for another instance that is migrating the schema.
const SCHEMA_WAIT_FOR_LOCK = process.env.MIGRATION_WAIT_FOR_LOCK || '120s';

const listFiles = (step, ext, dir = MIGRATIONS_DIR) => {
  const stepDir = path.join(dir, step);
  if (!fs.existsSync(stepDir)) return [];
  return fs
    .readdirSync(stepDir)
    .filter((f) => f.endsWith(ext))
    .sort()
    .map((name) => ({ name, file: path.join(stepDir, name) }));
};

const ensureMigrationsTable = (client) =>
  client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      step VARCHAR(20) NOT NULL,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (step, name)
    )`);

const appliedNames = async (client, step) => {
  const { rows } = await client.query('SELECT name FROM schema_migrations WHERE step = $1', [step]);
  return new Set(rows.map((r) => r.name));
};

const record = (client, step, name) =>
  client.query(
    'INSERT INTO schema_migrations (step, name) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [step, name]
  );

// Runs fn(client) on one connection while holding the step's advisory lock.
// blocking=false: if another instance holds the lock, skip (it is doing the work).
const withStepLock = async (pool, step, { blocking }, fn) => {
  const client = await pool.connect();
  try {
    if (blocking) {
      await client.query(`SET statement_timeout = '${SCHEMA_WAIT_FOR_LOCK}'`);
      await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEYS[step]]);
      await client.query('RESET statement_timeout');
    } else {
      const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [
        LOCK_KEYS[step],
      ]);
      if (!rows[0].locked) {
        logger.info(`[migrate:${step}] another instance is running this step, skipping`);
        return [];
      }
    }
    try {
      await ensureMigrationsTable(client);
      return await fn(client);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEYS[step]]);
      // Session settings (e.g. statement_timeout = 0) must not leak into the pool.
      await client.query('RESET ALL');
    }
  } finally {
    client.release();
  }
};

// Step 1 — blocking DDL, each file in its own transaction.
const runSchemaMigrations = (pool, { dir, lockTimeout = SCHEMA_LOCK_TIMEOUT } = {}) =>
  withStepLock(pool, 'schema', { blocking: true }, async (client) => {
    const done = await appliedNames(client, 'schema');
    const applied = [];
    for (const { name, file } of listFiles('schema', '.sql', dir)) {
      if (done.has(name)) continue;
      const started = Date.now();
      try {
        await client.query('BEGIN');
        await client.query(`SET LOCAL lock_timeout = '${lockTimeout}'`);
        await client.query(`SET LOCAL statement_timeout = '${SCHEMA_STATEMENT_TIMEOUT}'`);
        await client.query(fs.readFileSync(file, 'utf8'));
        await record(client, 'schema', name);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Schema migration ${name} failed: ${err.message}`, { cause: err });
      }
      logger.info(`[migrate:schema] applied ${name} in ${Date.now() - started}ms`);
      applied.push(name);
    }
    return applied;
  });

// Step 2 — data updates. The migration batches its own work; each query it
// issues runs in autocommit mode, so no long transaction holds row locks.
const runDataMigrations = (pool, { dir } = {}) =>
  withStepLock(pool, 'data', { blocking: false }, async (client) => {
    const done = await appliedNames(client, 'data');
    const applied = [];
    for (const { name, file } of listFiles('data', '.js', dir)) {
      if (done.has(name)) continue;
      const started = Date.now();
      const result = await require(file).up({
        query: (text, params) => client.query(text, params),
      });
      await record(client, 'data', name);
      logger.info(
        `[migrate:data] applied ${name} in ${Date.now() - started}ms ${JSON.stringify(result ?? {})}`
      );
      applied.push(name);
    }
    return applied;
  });

// Step 3 — indexes. CONCURRENTLY cannot run inside a transaction and leaves an
// INVALID index behind if it fails; such an index is dropped and rebuilt.
const runIndexMigrations = (pool, { dir } = {}) =>
  withStepLock(pool, 'indexes', { blocking: false }, async (client) => {
    await client.query('SET statement_timeout = 0');
    const done = await appliedNames(client, 'indexes');
    const applied = [];
    for (const { name, file } of listFiles('indexes', '.js', dir)) {
      if (done.has(name)) continue;
      const { index, sql } = require(file);
      const started = Date.now();
      const invalid = await client.query(
        `SELECT 1 FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
         WHERE c.relname = $1 AND NOT i.indisvalid`,
        [index]
      );
      if (invalid.rowCount > 0) {
        logger.warn(`[migrate:indexes] ${index} is INVALID (interrupted build), rebuilding`);
        await client.query(`DROP INDEX CONCURRENTLY IF EXISTS ${index}`);
      }
      await client.query(sql);
      await record(client, 'indexes', name);
      logger.info(`[migrate:indexes] applied ${name} in ${Date.now() - started}ms`);
      applied.push(name);
    }
    return applied;
  });

// Status of the non-blocking steps, reported by GET /ready (informational:
// the service is ready as soon as the schema step is done and it listens).
const backgroundStatus = { data: 'pending', indexes: 'pending' };

const runBackgroundMigrations = async (pool) => {
  for (const [step, run] of [
    ['data', runDataMigrations],
    ['indexes', runIndexMigrations],
  ]) {
    backgroundStatus[step] = 'running';
    try {
      await run(pool);
      backgroundStatus[step] = 'done';
    } catch (err) {
      // Not fatal: the app works without them (slower without an index). The
      // step is retried on the next start; the error is visible in logs and /ready.
      backgroundStatus[step] = 'failed';
      logger.error(`[migrate:${step}] failed, will retry on next start`, err);
    }
  }
  return { ...backgroundStatus };
};

module.exports = {
  runSchemaMigrations,
  runDataMigrations,
  runIndexMigrations,
  runBackgroundMigrations,
  backgroundStatus,
  LOCK_KEYS,
};
