# EXPLAIN ANALYZE — 2026-12-13T15:00:08.226Z

## Summary

| query                                 | with index                 | without idx_tasks_project_id |
| ------------------------------------- | -------------------------- | ---------------------------- |
| GET /projects — findAllWithTasks      | Execution Time: 231.829 ms | Execution Time: 220.427 ms   |
| GET /projects/:id — findByIdWithTasks | Execution Time: 0.236 ms   | Execution Time: 3.491 ms     |
| GET /tasks — findAll                  | Execution Time: 9.597 ms   | Execution Time: 9.937 ms     |
| PATCH /tasks/:id/status — findById    | Execution Time: 0.027 ms   | Execution Time: 0.027 ms     |

Data: 2000 projects × 50 tasks (taskflow_perf).

| table             | rows   | size (with indexes) |
| ----------------- | ------ | ------------------- |
| idempotency_keys  | 0      | 16 kB               |
| projects          | 5936   | 480 kB              |
| schema_migrations | 4      | 24 kB               |
| tasks             | 118998 | 11 MB               |
| users             | 100    | 40 kB               |

Indexes:

- `CREATE UNIQUE INDEX idempotency_keys_pkey ON public.idempotency_keys USING btree (scope, key)`
- `CREATE INDEX idx_tasks_project_id ON public.tasks USING btree (project_id)`
- `CREATE UNIQUE INDEX projects_pkey ON public.projects USING btree (id)`
- `CREATE UNIQUE INDEX schema_migrations_pkey ON public.schema_migrations USING btree (step, name)`
- `CREATE UNIQUE INDEX tasks_pkey ON public.tasks USING btree (id)`
- `CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email)`
- `CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)`

## GET /projects — findAllWithTasks

```
GroupAggregate  (cost=0.57..9041.23 rows=5398 width=55) (actual time=0.480..231.545 rows=5471 loops=1)
  Group Key: p.id
  Buffers: shared hit=113939
  ->  Merge Left Join  (cost=0.57..7508.05 rows=117256 width=55) (actual time=0.024..46.635 rows=117603 loops=1)
        Merge Cond: (p.id = t.project_id)
        Buffers: shared hit=113939
        ->  Index Scan using projects_pkey on projects p  (cost=0.28..200.08 rows=5398 width=23) (actual time=0.007..1.054 rows=5471 loops=1)
              Buffers: shared hit=3338
        ->  Index Scan using idx_tasks_project_id on tasks t  (cost=0.29..5828.78 rows=117256 width=32) (actual time=0.012..33.714 rows=117603 loops=1)
              Buffers: shared hit=110601
Planning:
  Buffers: shared hit=88
Planning Time: 0.525 ms
Execution Time: 231.829 ms
```

Without `idx_tasks_project_id`:

```
GroupAggregate  (cost=16476.60..18302.92 rows=5398 width=55) (actual time=40.890..218.864 rows=5471 loops=1)
  Group Key: p.id
  Buffers: shared hit=991, temp read=1151 written=1154
  ->  Sort  (cost=16476.60..16769.74 rows=117256 width=55) (actual time=40.768..50.344 rows=117603 loops=1)
        Sort Key: p.id
        Sort Method: external merge  Disk: 9208kB
        Buffers: shared hit=991, temp read=1151 written=1154
        ->  Hash Right Join  (cost=160.46..2593.06 rows=117256 width=55) (actual time=0.569..18.096 rows=117603 loops=1)
              Hash Cond: (t.project_id = p.id)
              Buffers: shared hit=991
              ->  Seq Scan on tasks t  (cost=0.00..2124.56 rows=117256 width=32) (actual time=0.003..4.209 rows=117603 loops=1)
                    Buffers: shared hit=952
              ->  Hash  (cost=92.98..92.98 rows=5398 width=23) (actual time=0.544..0.545 rows=5471 loops=1)
                    Buckets: 8192  Batches: 1  Memory Usage: 379kB
                    Buffers: shared hit=39
                    ->  Seq Scan on projects p  (cost=0.00..92.98 rows=5398 width=23) (actual time=0.003..0.187 rows=5471 loops=1)
                          Buffers: shared hit=39
Planning:
  Buffers: shared hit=14
Planning Time: 0.205 ms
Execution Time: 220.427 ms
```

## GET /projects/:id — findByIdWithTasks

```
GroupAggregate  (cost=4.78..108.05 rows=1 width=55) (actual time=0.188..0.188 rows=1 loops=1)
  Buffers: shared hit=58
  ->  Nested Loop Left Join  (cost=4.78..107.77 rows=27 width=55) (actual time=0.037..0.098 rows=53 loops=1)
        Buffers: shared hit=58
        ->  Index Scan using projects_pkey on projects p  (cost=0.28..8.30 rows=1 width=23) (actual time=0.009..0.010 rows=1 loops=1)
              Index Cond: (id = 1000)
              Buffers: shared hit=3
        ->  Bitmap Heap Scan on tasks t  (cost=4.50..99.20 rows=27 width=32) (actual time=0.023..0.080 rows=53 loops=1)
              Recheck Cond: (project_id = 1000)
              Heap Blocks: exact=53
              Buffers: shared hit=55
              ->  Bitmap Index Scan on idx_tasks_project_id  (cost=0.00..4.50 rows=27 width=0) (actual time=0.016..0.016 rows=53 loops=1)
                    Index Cond: (project_id = 1000)
                    Buffers: shared hit=2
Planning:
  Buffers: shared hit=19
Planning Time: 0.214 ms
Execution Time: 0.236 ms
```

Without `idx_tasks_project_id`:

```
GroupAggregate  (cost=0.28..2426.55 rows=1 width=55) (actual time=3.436..3.438 rows=1 loops=1)
  Buffers: shared hit=955
  ->  Nested Loop Left Join  (cost=0.28..2426.27 rows=27 width=55) (actual time=0.046..3.309 rows=53 loops=1)
        Buffers: shared hit=955
        ->  Index Scan using projects_pkey on projects p  (cost=0.28..8.30 rows=1 width=23) (actual time=0.009..0.011 rows=1 loops=1)
              Index Cond: (id = 1000)
              Buffers: shared hit=3
        ->  Seq Scan on tasks t  (cost=0.00..2417.70 rows=27 width=32) (actual time=0.036..3.292 rows=53 loops=1)
              Filter: (project_id = 1000)
              Rows Removed by Filter: 117550
              Buffers: shared hit=952
Planning:
  Buffers: shared hit=7
Planning Time: 0.183 ms
Execution Time: 3.491 ms
```

## GET /tasks — findAll

```
Index Scan using tasks_pkey on tasks  (cost=0.29..4010.23 rows=117256 width=32) (actual time=0.008..7.060 rows=117603 loops=1)
  Buffers: shared hit=18576
Planning:
  Buffers: shared hit=17
Planning Time: 0.185 ms
Execution Time: 9.597 ms
```

Without `idx_tasks_project_id`:

```
Index Scan using tasks_pkey on tasks  (cost=0.29..4010.23 rows=117256 width=32) (actual time=0.010..7.332 rows=117603 loops=1)
  Buffers: shared hit=18568
Planning:
  Buffers: shared hit=5
Planning Time: 0.096 ms
Execution Time: 9.937 ms
```

## PATCH /tasks/:id/status — findById

```
Index Scan using tasks_pkey on tasks  (cost=0.29..8.31 rows=1 width=32) (actual time=0.009..0.010 rows=1 loops=1)
  Index Cond: (id = 50000)
  Buffers: shared hit=3
Planning:
  Buffers: shared hit=17
Planning Time: 0.161 ms
Execution Time: 0.027 ms
```

Without `idx_tasks_project_id`:

```
Index Scan using tasks_pkey on tasks  (cost=0.29..8.31 rows=1 width=32) (actual time=0.010..0.011 rows=1 loops=1)
  Index Cond: (id = 50000)
  Buffers: shared hit=3
Planning:
  Buffers: shared hit=5
Planning Time: 0.102 ms
Execution Time: 0.027 ms
```
