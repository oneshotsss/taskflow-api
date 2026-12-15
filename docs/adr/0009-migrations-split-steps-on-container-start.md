# [ADR-0009] Migrations on Container Start, Split into Schema / Data / Index Steps

- Status: accepted
- Date: 2026-12-03

## Context and Problem Statement

Until lab 4 `src/db/migrate.js` ran one `CREATE TABLE IF NOT EXISTS ... CREATE INDEX ...` script on
every start: no versions, DDL and index in one statement, no timeouts. Requirements now:
migrations run inside the container on start (CI has no DB access), identically on staging and
prod; structural (blocking) changes and data updates are separate steps; seed is separate; index
creation is its own step that must not sit inside the start-up timeout (on a large table it takes up
to an hour → "timeout → crash → restart" loop); the old version serves traffic until the new one is
ready.

## Decision Drivers

- No new start-up failure modes caused by long operations.
- Safe when two instances start at once (old + new during blue-green, or replicas).
- Understandable and testable against a real PostgreSQL in the existing integration suite.

## Considered Options

1. **Own runner** (`src/db/migrations.js`, ~150 lines): `schema_migrations` table, three folders,
   advisory lock per step
2. node-pg-migrate / Knex migrations
3. Platform "pre-deploy command" (Render paid plans) running `npm run db:migrate`

## Decision Outcome

Chosen option: **1**, because the three-step lifecycle is the requirement itself and no library
models it directly: node-pg-migrate/Knex give one ordered list (indexes would need a second
migrations table and custom start-up code anyway), and option 3 is not on the free plan and would
run a different code path than prod.

- **schema** — awaited before `listen`; each file in a transaction with `lock_timeout 5s` and
  `statement_timeout 60s`: a migration stuck behind a lock fails in seconds with a clear error,
  instead of hanging until the platform kills the container.
- **data** — after `listen`, batches of 1000 rows in autocommit, re-runnable.
- **indexes** — after `listen`, `CREATE INDEX CONCURRENTLY`, `statement_timeout = 0`; an INVALID
  index from an interrupted build is dropped and rebuilt. A failure is logged and shown in `/ready`,
  and retried on next start — not fatal.
- **seed** — `src/db/seed.js`, run only by `npm run db:seed` or `SEED_ON_START=true` (staging).
- Advisory locks: schema waits (max 120 s) for another instance; data/indexes skip if another
  instance is already running them.
- Schema migrations are expand-only, because the old version runs on the new schema until the
  switch.

### Positive Consequences

- `/ready` turns 200 right after the schema step; the platform switches traffic only then.
- Every path is covered by `migrations.int.test.js` (lock timeout, rollback, INVALID index, lock
  skipping, idempotent seed) and the E2E log-order test.

### Negative Consequences

- Own code to maintain (no down-migrations, no CLI generator).
- Until the background index step finishes, queries run without the index (slower, still correct).
