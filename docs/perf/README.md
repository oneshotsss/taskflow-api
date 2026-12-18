# Performance measurements (lab 5)

Raw reports: [`baseline/`](baseline/) (commit `2e4cf69`, before) and [`after/`](after/) (paged
`@taskflow/task-store`). Decisions: [ADR-0010](../adr/0010-task-store-library-boundary-and-di.md),
[ADR-0011](../adr/0011-keyset-pagination-array-and-link-header.md).

## How to reproduce

```bash
make load      # all scenarios, 3 × 10 s each after 3 s warm-up → reports/perf/load-latest.md
make profile   # V8 CPU profile under the mixed load → reports/perf/profile-mixed.md (+ .cpuprofile)
make explain   # EXPLAIN (ANALYZE, BUFFERS) of the store's SQL, with and without the index
```

Windows without `make`: `npm run perf:load`, `npm run perf:profile`, `npm run perf:explain`.
Knobs: `PERF_PROJECTS`, `PERF_TASKS_PER_PROJECT` (data, default 2000 × 50), `PERF_REPEATS`,
`PERF_DURATION`, `PERF_CONNECTIONS`, `PERF_SCENARIOS=list-tasks,mixed`.

## Frontend

Not applicable: the project is an HTTP API without a UI, so there is nothing for Lighthouse,
PageSpeed or web-vitals to measure. All measurements below are server-side.

## Method

- Separate database `taskflow_perf` (PostgreSQL 16 in Docker), **re-created before every scenario**
  (write scenarios add ~70 000 rows per run) and a **fresh server process per scenario** (heap of one
  scenario must not inflate the RSS of the next).
- Real service: `node src/index.js` through `scripts/perf/server-probe.js`, which only adds IPC
  counters: process CPU time, event-loop utilisation (ELU), number and duration of SQL calls, RSS.
- Load: autocannon, 10 connections; latencies recorded per response, so p50/p95/p99 are exact
  (autocannon itself has no p95). Values are mean ± stdev over 3 repeats.
- The report header carries `/version` (commit SHA) of the measured build.
- **CPU vs waiting:** `CPU ms/req` and `ELU` show Node's own work; "time in SQL calls %" is the
  share of request time inside `runQuery` (includes the driver parsing rows, which is CPU, not only
  waiting). ELU ≈ 1.0 with high latency = CPU-bound event loop; DB-side cost is in `explain.md`.
- Environment: Windows 11, Node 24.15, one laptop running both the load generator and the
  service. Absolute numbers drift by ~15% between sessions (see "Noise" below), so only compare
  runs made back to back.

## Results: baseline → after (p95, 3 × 10 s)

| scenario                       | RPS         | p50 ms     | p95 ms      | p99 ms      | KB/resp     | CPU ms/req  | peak RSS MB |
| ------------------------------ | ----------- | ---------- | ----------- | ----------- | ----------- | ----------- | ----------- |
| `GET /tasks`                   | 2.3 → 1584  | 3560 → 6.1 | 4808 → 8.5  | 5322 → 10.9 | 10547 → 5.2 | 576 → 0.62  | 1498 → 209  |
| `GET /projects`                | 6.5 → 204   | 1424 → 48  | 2235 → 70   | 2593 → 79   | 10731 → 260 | 190 → 5.3   | 1108 → 260  |
| `GET /projects/:id`            | 2654 → 2177 | 3.6 → 4.4  | 5.4 → 6.4   | 8.5 → 9.8   | 5.6 → 5.6   | 0.38 → 0.45 | 211 → 213   |
| `POST /tasks`                  | 2805 → 2134 | 3.4 → 4.5  | 4.9 → 6.2   | 8.2 → 9.3   | 0.4         | 0.30 → 0.43 | 215         |
| `POST /projects` (3 tasks)     | 1040 → 822  | 9.3 → 11.8 | 12.1 → 15.4 | 15.0 → 19.2 | 0.7         | 0.84 → 1.08 | 208 → 209   |
| **mixed** (typical traffic)    | 36 → 1116   | 100 → 6.4  | 902 → 23    | 1396 → 31   | 1076 → 18   | 32.3 → 0.93 | 488 → 221   |
| `GET /tasks?after=<random>`    | — → 1531    | — → 6.4    | — → 8.6     | — → 10.9    | 5.6         | 0.62        | 211         |
| `GET /projects?after=<random>` | — → 213     | — → 46     | — → 68      | — → 77      | 265         | 4.9         | 272         |

Mixed = get-project 60%, create-task 20%, create-project 10%, list-projects 5%, list-tasks 5%
(weights from spec.md §5 "Load Scenarios", set in `scripts/perf/scenarios.js`).

## Noise: are point requests slower after the refactor?

Baseline and after were measured in different sessions, and `GET /projects/:id`, `POST /tasks`
look 20% slower. Measured again **interleaved** (old commit `2e4cf69` in a worktree, then the new
one, twice):

| run          | get-project RPS / p95 | create-task RPS / p95 |
| ------------ | --------------------- | --------------------- |
| old, round 1 | 2421 / 6.6            | 2058 / 6.4            |
| new, round 1 | 2050 / 6.7            | 2048 / 6.6            |
| old, round 2 | 2077 / 6.6            | 2075 / 6.6            |
| new, round 2 | 2076 / 6.5            | 2125 / 6.3            |

Within noise: no regression from the extra layer (DI closures, `runQuery` wrapper). The 20% was the
machine, not the code.

## Database (EXPLAIN ANALYZE, `explain.md`)

| query                                  | before                         | after                              |
| -------------------------------------- | ------------------------------ | ---------------------------------- |
| `GET /projects` (all / one page of 50) | 232 ms, all 117 k rows joined  | 7.6 ms (451 ms without the index)  |
| `GET /tasks` (all / one page of 50)    | 9.6 ms, 100 k rows             | 0.04 ms, first and deep page alike |
| `GET /projects/:id`                    | 0.24 ms (3.5 ms without index) | 0.28 ms (4.5 ms without index)     |

Found on the way: the first paged version of `GET /projects` (`LEFT JOIN tasks … GROUP BY` on a
page of projects) still **seq-scanned all 100 000 tasks** with a hash join — 17 ms, and identical
without `idx_tasks_project_id`, i.e. the index was not used. Rewritten as a correlated subquery
per project: index lookups only, 7.6 ms, and the cost follows the page size, not the table size.

## Profile (mixed load, `profile-mixed.md`)

| area                                | baseline | after |
| ----------------------------------- | -------- | ----- |
| `JSON.stringify` of responses       | 34.1%    | 3.3%  |
| pg driver (parse rows; `parseDate`) | 30.7%    | 19.3% |
| GC                                  | 5.3%     | 1.8%  |
| app code (`src/`)                   | 0.3%     | 6.2%  |

The after-profile covers ~30× more requests in the same 15 s; CPU is now spread over network writes
(`writev` 11%), row parsing and Express, with no single hot spot.
