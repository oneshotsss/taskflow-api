// PostgreSQL implementation of the store contract.
// It does not import `pg` and owns no pool: the app injects how to run SQL
// (`db`), how to run a transaction (`transaction`) and which error to throw on
// an Idempotency-Key conflict (`conflictError`).
import type {
  ConflictErrorFactory,
  NewTask,
  Page,
  PageRequest,
  ProjectStore,
  ProjectWithTasks,
  SqlExecutor,
  Stores,
  Task,
  TaskStatus,
  TaskStore,
  TransactionRunner,
} from '../contract.ts';
import { resolveStoredKey } from '../idempotency.ts';
import type { StoredKey } from '../idempotency.ts';
import { toPage } from '../pagination.ts';

export interface PostgresStoreDeps {
  db: SqlExecutor;
  transaction: TransactionRunner;
  conflictError: ConflictErrorFactory;
}

// Inside json_agg the driver does not parse timestamps, PostgreSQL renders them
// itself; format them exactly like Date#toISOString() so a task looks the same
// in POST and GET responses.
const isoTimestamp = (column: string): string =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const TASK_COLUMNS = `id, title, status, project_id AS "projectId", created_at AS "createdAt"`;

// Tasks of the selected projects in ONE query (no N+1); `selected` is a CTE.
// A correlated subquery, not LEFT JOIN + GROUP BY: with a join PostgreSQL
// seq-scans ALL tasks and hash-joins them even for a page of 50 projects
// (EXPLAIN in docs/perf/after/explain.md); here every project of the page is
// one lookup in idx_tasks_project_id, so the cost follows the page size.
const PROJECTS_WITH_TASKS = `
  SELECT
    p.id,
    p.name,
    p.user_id AS "userId",
    p.created_at AS "createdAt",
    COALESCE(
      (SELECT json_agg(
         json_build_object(
           'id', t.id,
           'title', t.title,
           'status', t.status,
           'projectId', t.project_id,
           'createdAt', ${isoTimestamp('t.created_at')}
         ) ORDER BY t.id)
       FROM tasks t WHERE t.project_id = p.id),
      '[]'::json
    ) AS tasks
  FROM selected p
  ORDER BY p.id`;

class PostgresTaskStore implements TaskStore {
  private readonly deps: PostgresStoreDeps;
  constructor(deps: PostgresStoreDeps) {
    this.deps = deps;
  }

  async create({ title, projectId, status = 'TODO' }: NewTask, db = this.deps.db): Promise<Task> {
    const res = await db.query<Task>(
      `INSERT INTO tasks (title, status, project_id) VALUES ($1, $2, $3) RETURNING ${TASK_COLUMNS}`,
      [title, status, projectId]
    );
    return res.rows[0]!;
  }

  async findById(id: number): Promise<Task | null> {
    const res = await this.deps.db.query<Task>(`SELECT ${TASK_COLUMNS} FROM tasks WHERE id = $1`, [
      id,
    ]);
    return res.rows[0] ?? null;
  }

  // Keyset pagination on the primary key: O(limit) whatever the page number.
  async list({ limit, after }: PageRequest): Promise<Page<Task>> {
    const res = await this.deps.db.query<Task>(
      `SELECT ${TASK_COLUMNS} FROM tasks WHERE id > $1 ORDER BY id LIMIT $2`,
      [after, limit + 1]
    );
    return toPage(res.rows, limit);
  }

  async updateStatus(id: number, status: TaskStatus): Promise<Task | null> {
    const res = await this.deps.db.query<Task>(
      `UPDATE tasks SET status = $1 WHERE id = $2 RETURNING ${TASK_COLUMNS}`,
      [status, id]
    );
    return res.rows[0] ?? null;
  }
}

class PostgresProjectStore implements ProjectStore {
  private readonly deps: PostgresStoreDeps;
  private readonly tasks: PostgresTaskStore;
  constructor(deps: PostgresStoreDeps, tasks: PostgresTaskStore) {
    this.deps = deps;
    this.tasks = tasks;
  }

  // The page of projects is chosen FIRST (CTE), tasks are aggregated only for it.
  async listWithTasks({ limit, after }: PageRequest): Promise<Page<ProjectWithTasks>> {
    const res = await this.deps.db.query<ProjectWithTasks>(
      `WITH selected AS (
         SELECT id, name, user_id, created_at FROM projects
         WHERE id > $1 ORDER BY id LIMIT $2
       ) ${PROJECTS_WITH_TASKS}`,
      [after, limit + 1]
    );
    return toPage(res.rows, limit);
  }

  async findByIdWithTasks(id: number): Promise<ProjectWithTasks | null> {
    const res = await this.deps.db.query<ProjectWithTasks>(
      `WITH selected AS (
         SELECT id, name, user_id, created_at FROM projects WHERE id = $1
       ) ${PROJECTS_WITH_TASKS}`,
      [id]
    );
    return res.rows[0] ?? null;
  }

  // Tasks and project are removed in ONE transaction on ONE connection.
  async deleteWithTasks(id: number): Promise<{ deletedTasks: number } | null> {
    return this.deps.transaction(async (tx) => {
      const tasksRes = await tx.query('DELETE FROM tasks WHERE project_id = $1', [id]);
      const projectRes = await tx.query('DELETE FROM projects WHERE id = $1 RETURNING id', [id]);
      if (!projectRes.rowCount) return null;
      return { deletedTasks: tasksRes.rowCount ?? 0 };
    });
  }

  // The Idempotency-Key is claimed in the SAME transaction that creates the project:
  // a concurrent duplicate waits on the row lock, then reads the stored response;
  // if the first transaction rolls back, the key is released with it.
  async createWithTasks(
    input: Parameters<ProjectStore['createWithTasks']>[0],
    { idempotency }: Parameters<ProjectStore['createWithTasks']>[1] = {}
  ) {
    return this.deps.transaction(async (tx) => {
      if (idempotency) {
        const { scope, key, requestHash } = idempotency;
        const claimed = await tx.query(
          `INSERT INTO idempotency_keys (scope, key, request_hash) VALUES ($1, $2, $3)
           ON CONFLICT (scope, key) DO NOTHING RETURNING key`,
          [scope, key, requestHash]
        );
        if (claimed.rowCount === 0) {
          const stored = await tx.query<StoredKey>(
            `SELECT request_hash AS "requestHash", response_body AS "responseBody"
             FROM idempotency_keys WHERE scope = $1 AND key = $2`,
            [scope, key]
          );
          return resolveStoredKey(stored.rows[0]!, requestHash, this.deps.conflictError);
        }
      }

      const created = await tx.query<Omit<ProjectWithTasks, 'tasks'>>(
        `INSERT INTO projects (name, user_id) VALUES ($1, $2)
         RETURNING id, name, user_id AS "userId", created_at AS "createdAt"`,
        [input.name, input.userId]
      );
      const project = created.rows[0]!;
      const tasks: Task[] = [];
      for (const t of input.initialTasks) {
        tasks.push(await this.tasks.create({ title: t.title, projectId: project.id }, tx));
      }
      // JSON round-trip so a fresh response and a replayed one are byte-identical.
      const body = JSON.parse(JSON.stringify({ ...project, tasks })) as ProjectWithTasks;

      if (idempotency) {
        await tx.query(
          'UPDATE idempotency_keys SET response_body = $3 WHERE scope = $1 AND key = $2',
          [idempotency.scope, idempotency.key, body]
        );
      }
      return { project: body, replayed: false };
    });
  }
}

export const createPostgresStores = (deps: PostgresStoreDeps): Stores => {
  const tasks = new PostgresTaskStore(deps);
  return { tasks, projects: new PostgresProjectStore(deps, tasks) };
};
