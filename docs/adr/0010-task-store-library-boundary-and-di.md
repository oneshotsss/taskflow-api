# [ADR-0010] Extract Data Access into `@taskflow/task-store` (TypeScript) with Injected Dependencies

- Status: accepted
- Date: 2026-12-13

## Context and Problem Statement

Load tests on 2000 projects × 50 tasks (`docs/perf/baseline/`) showed that the data-access layer
(`src/repositories/`) is the most vulnerable module: `findAll` / `findAllWithTasks` returned whole
tables (≈10.5 MB per response, 190–576 ms CPU per request, RSS up to 1.5 GB). Under the mixed load
10% of the requests pushed p95 of ALL requests to 902 ms because the event loop was saturated. App
code itself was 0.3% of CPU; the cost was in what the repository returned.

The module also had no contract: two implementations (PostgreSQL, in-memory) were plain JS objects
"with the same methods", both reached for global singletons (`getPool()`, the app logger,
`AppError`), and nothing checked that they really matched.

The task: move this module into a separate library with a typed public contract, dependencies
(DB, resources) injected, and a core that does not know its implementations.

## Decision Drivers

- The fix (bounded result sets) must be enforced by the contract, not by each caller.
- The library must not depend on the app (pool, logger, HTTP errors) — only on what is injected.
- The boundary "core ↛ implementations" must be checked automatically, not by review.
- Same image on staging and prod; CI must still build and test it (ADR-0007, ADR-0009).

## Considered Options

1. **npm workspace package `packages/task-store` in TypeScript, compiled to CommonJS with `tsc`**;
   core + two implementations in separate entry points (`/postgres`, `/memory`), factories take
   their dependencies as arguments.
2. Keep JS, describe the contract with JSDoc `@typedef` + `// @ts-check`.
3. A DI container (awilix / inversify) for the whole app.
4. Separate repository published to a registry.

## Decision Outcome

Chosen option 1.

- **Contract** (`src/contract.ts`): `ProjectStore`, `TaskStore`, `Page<T>`, `PageRequest`, domain
  types. Lists exist only as `list(page)` / `listWithTasks(page)` — an unbounded "find all" is no
  longer expressible. `pageRequest()` clamps `limit` to `MAX_PAGE_LIMIT` = 200.
- **Ports** (what an implementation receives): `SqlExecutor` (`query(sql, params)`),
  `TransactionRunner`, `ConflictErrorFactory`, optional `Logger`. Factories:
  `createPostgresStores({ db, transaction, conflictError })`, `createMemoryStores({ conflictError })`.
- **Composition root** `src/repositories/index.js` is the only file that knows which implementation
  runs and wires app resources in: `db` = `runQuery` on the app pool (keeps query logging and
  SQLSTATE → 400/409 mapping), `transaction` = `withTransaction` (keeps retries on 40001/40P01),
  `conflictError` = `ConflictError` (HTTP 409).
- **Boundary test** (`packages/task-store/test/boundary.test.ts`): core files import no
  implementation; implementations do not import each other; the library imports nothing outside
  itself except `node:` builtins (no `pg`, no `../../src`). Runs in CI job `library`.
- Pure DI by function arguments, no container: three dependencies do not justify one (option 3).
- Option 2 gives no compiler-checked contract between two implementations; option 4 adds
  versioning/publishing for a single consumer.

### Positive Consequences

- `tsc --strict` checks that both implementations satisfy the same interface.
- The PostgreSQL store is unit-testable with a fake executor (no `jest.mock` of modules); the same
  SQL is captured by `make explain` through the injected executor, so the measured SQL is exactly
  the shipped SQL.
- Pagination is a property of the contract: every new list method has to take a `PageRequest`.

### Negative Consequences

- A build step: `npm run build` before tests/start (pre-scripts), an extra Docker stage, an extra
  CI job. Jest runs against `dist/`, library tests run `.ts` directly with `node --test`
  (type stripping; hence `erasableSyntaxOnly`: no enums or parameter properties).
- Branch coverage of the library's SQL is measured on compiled `dist/` by the integration suite.
