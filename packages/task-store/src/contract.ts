// Public, typed contract of @taskflow/task-store.
// This file and the rest of the core (index.ts, pagination.ts, idempotency.ts)
// know NOTHING about PostgreSQL or the in-memory prototype: implementations
// import the core, never the other way round (checked by test/boundary.test.ts).

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

export interface Task {
  id: number;
  title: string;
  status: TaskStatus;
  projectId: number | null;
  /** ISO-8601, UTC. */
  createdAt: string | Date;
}

export interface Project {
  id: number;
  name: string;
  userId: number | null;
  createdAt: string | Date;
}

export interface ProjectWithTasks extends Project {
  tasks: Task[];
}

export interface NewTask {
  title: string;
  projectId: number | null;
  status?: TaskStatus;
}

export interface NewProject {
  name: string;
  userId: number | null;
  initialTasks: Array<{ title: string }>;
}

/** Keyset pagination: items with id > after, ordered by id, at most `limit`. */
export interface PageRequest {
  limit: number;
  after: number;
}

export interface Page<T> {
  items: T[];
  /** Pass as `after` to get the next page; null on the last page. */
  nextAfter: number | null;
}

export interface IdempotencyRequest {
  scope: string;
  key: string;
  requestHash: string;
}

export interface CreateProjectResult {
  project: ProjectWithTasks;
  /** true: the stored response of an earlier request with the same key. */
  replayed: boolean;
}

export interface ProjectStore {
  createWithTasks(
    input: NewProject,
    options?: { idempotency?: IdempotencyRequest }
  ): Promise<CreateProjectResult>;
  listWithTasks(page: PageRequest): Promise<Page<ProjectWithTasks>>;
  findByIdWithTasks(id: number): Promise<ProjectWithTasks | null>;
  /** null when the project does not exist (then nothing is deleted). */
  deleteWithTasks(id: number): Promise<{ deletedTasks: number } | null>;
}

export interface TaskStore {
  create(input: NewTask): Promise<Task>;
  findById(id: number): Promise<Task | null>;
  list(page: PageRequest): Promise<Page<Task>>;
  updateStatus(id: number, status: TaskStatus): Promise<Task | null>;
}

export interface Stores {
  projects: ProjectStore;
  tasks: TaskStore;
}

// ---- Ports: what an implementation needs from the outside (injected) ----

export interface QueryResult<Row> {
  rows: Row[];
  rowCount: number | null;
}

/** Anything that runs SQL: a pool, a transaction client, or a wrapper around them. */
export interface SqlExecutor {
  query<Row = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<Row>>;
}

/** Runs `work` in ONE transaction on ONE connection (commit/rollback/retry are the caller's). */
export type TransactionRunner = <T>(work: (tx: SqlExecutor) => Promise<T>) => Promise<T>;

/** Builds the error thrown on an Idempotency-Key conflict (the app maps it to HTTP 409). */
export type ConflictErrorFactory = (message: string) => Error;

export interface Logger {
  debug(message: string): void;
}
