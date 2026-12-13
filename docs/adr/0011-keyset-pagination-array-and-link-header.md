# [ADR-0011] Keyset Pagination for List Endpoints: Array Body + `Link: rel="next"`

- Status: accepted
- Date: 2026-12-13

## Context and Problem Statement

`GET /tasks` and `GET /projects` returned every row (`docs/perf/baseline/load.md`): p95 4.8 s and
2.2 s, 10.5 MB per response, and under mixed load they blocked all other requests (p95 902 ms).
Any fix that keeps "return everything" only moves the cost (streaming JSON lowers RAM, not CPU or
transfer). The lists must be bounded; the question is how the API exposes pages.

## Decision Drivers

- Cost per request must not grow with the table size or with the page number.
- Existing clients and tests read the body as a JSON array.
- Stable under concurrent inserts (no skipped / repeated rows between pages).

## Considered Options

1. **Keyset (`?after=<last id>&limit=N`), body stays an array, next page in
   `Link: </tasks?limit=N&after=ID>; rel="next"`** (RFC 8288, the GitHub API style)
2. Keyset, body becomes `{ items, nextCursor }`
3. `?offset=&limit=`

## Decision Outcome

Chosen option 1 (the shape of the response chosen by the author of the service; option 2 was the
alternative presented).

- Default `limit` 50, max 200, `after` ≥ 0; anything else (`01`, `1.5`, repeated params) → 400
  `VALIDATION_ERROR`. No `Link` header = last page.
- SQL: `WHERE id > $after ORDER BY id LIMIT $limit + 1` on the primary key; the extra row only tells
  whether a next page exists.
- `GET /projects`: the page of projects is selected first (CTE), its tasks are read with a
  correlated subquery per project. With `LEFT JOIN … GROUP BY` PostgreSQL seq-scanned all 100 000
  tasks for a page of 50 projects (17 ms, index unused); with the subquery each project is one
  lookup in `idx_tasks_project_id` (7.6 ms; 451 ms if the index is missing).

### Positive Consequences

- Measured (`docs/perf/after/load.md`): `GET /tasks` p95 4808 → 8.5 ms, `GET /projects` p95
  2235 → 70 ms, mixed load p95 902 → 23 ms and 36 → 1116 RPS, peak RSS 1.1–1.5 GB → 210–270 MB.
- A deep page costs the same as the first one (`list-tasks-deep` / `list-projects-deep` scenarios).
- Old clients keep working (still an array) — they now get only the first 50 items.

### Negative Consequences

- Behaviour change: a client that relied on "the array is everything" silently sees 50 items
  unless it follows `Link`. Documented in README; spec.md has to state it.
- No random access ("page 7"), only "next". Offset (option 3) would allow it but its cost grows
  with the offset and rows shift under concurrent inserts.
- A project's embedded `tasks` are still unbounded (≈50 per project in the measured data).
