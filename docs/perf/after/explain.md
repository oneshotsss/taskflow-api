# EXPLAIN ANALYZE — 2026-12-13T15:32:44.497Z

## Summary

| query                                     | with index               | without idx_tasks_project_id |
| ----------------------------------------- | ------------------------ | ---------------------------- |
| GET /projects — listWithTasks, first page | Execution Time: 7.642 ms | Execution Time: 451.556 ms   |
| GET /projects — listWithTasks, deep page  | Execution Time: 6.451 ms | Execution Time: 176.148 ms   |
| GET /projects/:id — findByIdWithTasks     | Execution Time: 0.290 ms | Execution Time: 3.276 ms     |
| GET /tasks — list, first page             | Execution Time: 0.035 ms | Execution Time: 0.035 ms     |
| GET /tasks — list, deep page              | Execution Time: 0.049 ms | Execution Time: 0.037 ms     |
| PATCH /tasks/:id/status — findById        | Execution Time: 0.027 ms | Execution Time: 0.026 ms     |

Data: 2000 projects × 50 tasks (taskflow_perf).

| table             | rows   | size (with indexes) |
| ----------------- | ------ | ------------------- |
| idempotency_keys  | 0      | 16 kB               |
| projects          | 2000   | 216 kB              |
| schema_migrations | 4      | 24 kB               |
| tasks             | 100000 | 9608 kB             |
| users             | 100    | 40 kB               |

Indexes:

- `CREATE UNIQUE INDEX idempotency_keys_pkey ON public.idempotency_keys USING btree (scope, key)`
- `CREATE INDEX idx_tasks_project_id ON public.tasks USING btree (project_id)`
- `CREATE UNIQUE INDEX projects_pkey ON public.projects USING btree (id)`
- `CREATE UNIQUE INDEX schema_migrations_pkey ON public.schema_migrations USING btree (step, name)`
- `CREATE UNIQUE INDEX tasks_pkey ON public.tasks USING btree (id)`
- `CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email)`
- `CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)`

## GET /projects — listWithTasks, first page

```
Subquery Scan on p  (cost=0.28..8554.09 rows=51 width=60) (actual time=0.500..7.545 rows=51 loops=1)
  Buffers: shared hit=2658
  ->  Limit  (cost=0.28..2.44 rows=51 width=28) (actual time=0.014..0.045 rows=51 loops=1)
        Buffers: shared hit=3
        ->  Index Scan using projects_pkey on projects  (cost=0.28..85.28 rows=2000 width=28) (actual time=0.013..0.039 rows=51 loops=1)
              Index Cond: (id > 0)
              Buffers: shared hit=3
  SubPlan 1
    ->  Aggregate  (cost=167.67..167.68 rows=1 width=32) (actual time=0.141..0.141 rows=1 loops=51)
          Buffers: shared hit=2655
          ->  Sort  (cost=167.04..167.17 rows=50 width=34) (actual time=0.044..0.045 rows=50 loops=51)
                Sort Key: t.id
                Sort Method: quicksort  Memory: 27kB
                Buffers: shared hit=2655
                ->  Bitmap Heap Scan on tasks t  (cost=4.68..165.63 rows=50 width=34) (actual time=0.010..0.032 rows=50 loops=51)
                      Recheck Cond: (project_id = p.id)
                      Heap Blocks: exact=2550
                      Buffers: shared hit=2652
                      ->  Bitmap Index Scan on idx_tasks_project_id  (cost=0.00..4.67 rows=50 width=0) (actual time=0.007..0.007 rows=50 loops=51)
                            Index Cond: (project_id = p.id)
                            Buffers: shared hit=102
Planning:
  Buffers: shared hit=58
Planning Time: 0.406 ms
Execution Time: 7.642 ms
```

Without `idx_tasks_project_id`:

```
Subquery Scan on p  (cost=0.28..106288.92 rows=51 width=60) (actual time=87.356..254.761 rows=51 loops=1)
  Buffers: shared hit=42435
  ->  Limit  (cost=0.28..2.44 rows=51 width=28) (actual time=82.494..82.757 rows=51 loops=1)
        Buffers: shared hit=3
        ->  Index Scan using projects_pkey on projects  (cost=0.28..85.28 rows=2000 width=28) (actual time=0.049..0.254 rows=51 loops=1)
              Index Cond: (id > 0)
              Buffers: shared hit=3
  SubPlan 1
    ->  Aggregate  (cost=2084.04..2084.05 rows=1 width=32) (actual time=3.348..3.348 rows=1 loops=51)
          Buffers: shared hit=42432
          ->  Sort  (cost=2083.41..2083.54 rows=50 width=34) (actual time=3.185..3.187 rows=50 loops=51)
                Sort Key: t.id
                Sort Method: quicksort  Memory: 27kB
                Buffers: shared hit=42432
                ->  Seq Scan on tasks t  (cost=0.00..2082.00 rows=50 width=34) (actual time=0.003..3.159 rows=50 loops=51)
                      Filter: (project_id = p.id)
                      Rows Removed by Filter: 99950
                      Buffers: shared hit=42432
Planning:
  Buffers: shared hit=8
Planning Time: 0.347 ms
JIT:
  Functions: 12
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 3.396 ms, Inlining 0.000 ms, Optimization 9.815 ms, Emission 72.682 ms, Total 85.893 ms
Execution Time: 451.556 ms
```

## GET /projects — listWithTasks, deep page

```
Subquery Scan on p  (cost=0.28..8554.19 rows=51 width=60) (actual time=0.236..6.366 rows=51 loops=1)
  Buffers: shared hit=2655
  ->  Limit  (cost=0.28..2.55 rows=51 width=28) (actual time=0.030..0.048 rows=51 loops=1)
        Buffers: shared hit=3
        ->  Index Scan using projects_pkey on projects  (cost=0.28..44.78 rows=1000 width=28) (actual time=0.029..0.042 rows=51 loops=1)
              Index Cond: (id > 1000)
              Buffers: shared hit=3
  SubPlan 1
    ->  Aggregate  (cost=167.67..167.68 rows=1 width=32) (actual time=0.118..0.118 rows=1 loops=51)
          Buffers: shared hit=2652
          ->  Sort  (cost=167.04..167.17 rows=50 width=34) (actual time=0.032..0.033 rows=50 loops=51)
                Sort Key: t.id
                Sort Method: quicksort  Memory: 28kB
                Buffers: shared hit=2652
                ->  Bitmap Heap Scan on tasks t  (cost=4.68..165.63 rows=50 width=34) (actual time=0.007..0.026 rows=50 loops=51)
                      Recheck Cond: (project_id = p.id)
                      Heap Blocks: exact=2550
                      Buffers: shared hit=2652
                      ->  Bitmap Index Scan on idx_tasks_project_id  (cost=0.00..4.67 rows=50 width=0) (actual time=0.005..0.005 rows=50 loops=51)
                            Index Cond: (project_id = p.id)
                            Buffers: shared hit=102
Planning:
  Buffers: shared hit=17
Planning Time: 0.304 ms
Execution Time: 6.451 ms
```

Without `idx_tasks_project_id`:

```
Subquery Scan on p  (cost=0.28..106289.02 rows=51 width=60) (actual time=9.992..175.422 rows=51 loops=1)
  Buffers: shared hit=42435
  ->  Limit  (cost=0.28..2.55 rows=51 width=28) (actual time=6.729..7.020 rows=51 loops=1)
        Buffers: shared hit=3
        ->  Index Scan using projects_pkey on projects  (cost=0.28..44.78 rows=1000 width=28) (actual time=0.032..0.272 rows=51 loops=1)
              Index Cond: (id > 1000)
              Buffers: shared hit=3
  SubPlan 1
    ->  Aggregate  (cost=2084.04..2084.05 rows=1 width=32) (actual time=3.264..3.264 rows=1 loops=51)
          Buffers: shared hit=42432
          ->  Sort  (cost=2083.41..2083.54 rows=50 width=34) (actual time=3.116..3.118 rows=50 loops=51)
                Sort Key: t.id
                Sort Method: quicksort  Memory: 28kB
                Buffers: shared hit=42432
                ->  Seq Scan on tasks t  (cost=0.00..2082.00 rows=50 width=34) (actual time=0.034..3.095 rows=50 loops=51)
                      Filter: (project_id = p.id)
                      Rows Removed by Filter: 99950
                      Buffers: shared hit=42432
Planning:
  Buffers: shared hit=5
Planning Time: 0.213 ms
JIT:
  Functions: 12
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 0.482 ms, Inlining 0.000 ms, Optimization 0.223 ms, Emission 6.495 ms, Total 7.200 ms
Execution Time: 176.148 ms
```

## GET /projects/:id — findByIdWithTasks

```
Index Scan using projects_pkey on projects  (cost=0.28..175.97 rows=1 width=60) (actual time=0.221..0.222 rows=1 loops=1)
  Index Cond: (id = 1000)
  Buffers: shared hit=55
  SubPlan 1
    ->  Aggregate  (cost=167.67..167.68 rows=1 width=32) (actual time=0.192..0.193 rows=1 loops=1)
          Buffers: shared hit=52
          ->  Sort  (cost=167.04..167.17 rows=50 width=34) (actual time=0.066..0.068 rows=50 loops=1)
                Sort Key: t.id
                Sort Method: quicksort  Memory: 28kB
                Buffers: shared hit=52
                ->  Bitmap Heap Scan on tasks t  (cost=4.68..165.63 rows=50 width=34) (actual time=0.017..0.059 rows=50 loops=1)
                      Recheck Cond: (project_id = projects.id)
                      Heap Blocks: exact=50
                      Buffers: shared hit=52
                      ->  Bitmap Index Scan on idx_tasks_project_id  (cost=0.00..4.67 rows=50 width=0) (actual time=0.009..0.009 rows=50 loops=1)
                            Index Cond: (project_id = projects.id)
                            Buffers: shared hit=2
Planning:
  Buffers: shared hit=19
Planning Time: 0.269 ms
Execution Time: 0.290 ms
```

Without `idx_tasks_project_id`:

```
Index Scan using projects_pkey on projects  (cost=0.28..2092.34 rows=1 width=60) (actual time=3.174..3.177 rows=1 loops=1)
  Index Cond: (id = 1000)
  Buffers: shared hit=835
  SubPlan 1
    ->  Aggregate  (cost=2084.04..2084.05 rows=1 width=32) (actual time=3.157..3.157 rows=1 loops=1)
          Buffers: shared hit=832
          ->  Sort  (cost=2083.41..2083.54 rows=50 width=34) (actual time=3.036..3.038 rows=50 loops=1)
                Sort Key: t.id
                Sort Method: quicksort  Memory: 28kB
                Buffers: shared hit=832
                ->  Seq Scan on tasks t  (cost=0.00..2082.00 rows=50 width=34) (actual time=0.047..3.024 rows=50 loops=1)
                      Filter: (project_id = projects.id)
                      Rows Removed by Filter: 99950
                      Buffers: shared hit=832
Planning:
  Buffers: shared hit=5
Planning Time: 0.162 ms
Execution Time: 3.276 ms
```

## GET /tasks — list, first page

```
Limit  (cost=0.29..2.17 rows=51 width=34) (actual time=0.011..0.017 rows=51 loops=1)
  Buffers: shared hit=3
  ->  Index Scan using tasks_pkey on tasks  (cost=0.29..3689.29 rows=100000 width=34) (actual time=0.010..0.013 rows=51 loops=1)
        Index Cond: (id > 0)
        Buffers: shared hit=3
Planning:
  Buffers: shared hit=20
Planning Time: 0.219 ms
Execution Time: 0.035 ms
```

Without `idx_tasks_project_id`:

```
Limit  (cost=0.29..2.17 rows=51 width=34) (actual time=0.010..0.016 rows=51 loops=1)
  Buffers: shared hit=3
  ->  Index Scan using tasks_pkey on tasks  (cost=0.29..3689.29 rows=100000 width=34) (actual time=0.008..0.012 rows=51 loops=1)
        Index Cond: (id > 0)
        Buffers: shared hit=3
Planning:
  Buffers: shared hit=8
Planning Time: 0.140 ms
Execution Time: 0.035 ms
```

## GET /tasks — list, deep page

```
Limit  (cost=0.29..2.18 rows=51 width=34) (actual time=0.017..0.025 rows=51 loops=1)
  Buffers: shared hit=4
  ->  Index Scan using tasks_pkey on tasks  (cost=0.29..1854.92 rows=50150 width=34) (actual time=0.016..0.020 rows=51 loops=1)
        Index Cond: (id > 50000)
        Buffers: shared hit=4
Planning:
  Buffers: shared hit=17
Planning Time: 0.174 ms
Execution Time: 0.049 ms
```

Without `idx_tasks_project_id`:

```
Limit  (cost=0.29..2.18 rows=51 width=34) (actual time=0.012..0.019 rows=51 loops=1)
  Buffers: shared hit=4
  ->  Index Scan using tasks_pkey on tasks  (cost=0.29..1854.92 rows=50150 width=34) (actual time=0.011..0.015 rows=51 loops=1)
        Index Cond: (id > 50000)
        Buffers: shared hit=4
Planning:
  Buffers: shared hit=5
Planning Time: 0.110 ms
Execution Time: 0.037 ms
```

## PATCH /tasks/:id/status — findById

```
Index Scan using tasks_pkey on tasks  (cost=0.29..8.31 rows=1 width=34) (actual time=0.009..0.010 rows=1 loops=1)
  Index Cond: (id = 50000)
  Buffers: shared hit=3
Planning:
  Buffers: shared hit=17
Planning Time: 0.155 ms
Execution Time: 0.027 ms
```

Without `idx_tasks_project_id`:

```
Index Scan using tasks_pkey on tasks  (cost=0.29..8.31 rows=1 width=34) (actual time=0.009..0.010 rows=1 loops=1)
  Index Cond: (id = 50000)
  Buffers: shared hit=3
Planning:
  Buffers: shared hit=5
Planning Time: 0.096 ms
Execution Time: 0.026 ms
```
