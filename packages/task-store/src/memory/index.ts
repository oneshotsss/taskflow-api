// In-memory implementation of the store contract (prototype mode, unit/API tests).
// Same contract and same pagination as PostgreSQL, so services never branch
// on the storage type.
import type {
  ConflictErrorFactory,
  CreateProjectResult,
  IdempotencyRequest,
  Logger,
  NewProject,
  NewTask,
  Page,
  PageRequest,
  Project,
  ProjectStore,
  ProjectWithTasks,
  Stores,
  Task,
  TaskStatus,
  TaskStore,
} from '../contract.ts';
import { resolveStoredKey } from '../idempotency.ts';
import type { StoredKey } from '../idempotency.ts';
import { toPage } from '../pagination.ts';

export interface MemoryStoreDeps {
  conflictError: ConflictErrorFactory;
  logger?: Logger;
  now?: () => Date;
}

export interface MemoryStores extends Stores {
  /** Test helper: forget everything and restart ids at 1. */
  reset(): void;
}

const copy = <T>(value: T): T => ({ ...value });

class MemoryTaskStore implements TaskStore {
  rows: Task[] = [];
  private nextId = 1;
  private readonly deps: Required<MemoryStoreDeps>;
  constructor(deps: Required<MemoryStoreDeps>) {
    this.deps = deps;
  }

  async create({ title, projectId, status = 'TODO' }: NewTask): Promise<Task> {
    this.deps.logger.debug('[memory] task.create');
    const task: Task = {
      id: this.nextId++,
      title,
      status,
      projectId: projectId ?? null,
      createdAt: this.deps.now().toISOString(),
    };
    this.rows.push(task);
    return copy(task);
  }

  async findById(id: number): Promise<Task | null> {
    const task = this.rows.find((t) => t.id === id);
    return task ? copy(task) : null;
  }

  async list({ limit, after }: PageRequest): Promise<Page<Task>> {
    // rows are appended with growing ids, so they are already ordered by id
    const rows = this.rows.filter((t) => t.id > after).slice(0, limit + 1);
    return toPage(rows.map(copy), limit);
  }

  async updateStatus(id: number, status: TaskStatus): Promise<Task | null> {
    const task = this.rows.find((t) => t.id === id);
    if (!task) return null;
    task.status = status;
    return copy(task);
  }

  ofProject(projectId: number): Task[] {
    return this.rows.filter((t) => t.projectId === projectId).map(copy);
  }

  deleteOfProject(projectId: number): number {
    const before = this.rows.length;
    this.rows = this.rows.filter((t) => t.projectId !== projectId);
    return before - this.rows.length;
  }

  reset(): void {
    this.rows = [];
    this.nextId = 1;
  }
}

class MemoryProjectStore implements ProjectStore {
  private rows: Project[] = [];
  private nextId = 1;
  private keys = new Map<string, StoredKey>();

  private readonly deps: Required<MemoryStoreDeps>;
  private readonly tasks: MemoryTaskStore;
  constructor(deps: Required<MemoryStoreDeps>, tasks: MemoryTaskStore) {
    this.deps = deps;
    this.tasks = tasks;
  }

  private withTasks(project: Project): ProjectWithTasks {
    return { ...project, tasks: this.tasks.ofProject(project.id) };
  }

  async listWithTasks({ limit, after }: PageRequest): Promise<Page<ProjectWithTasks>> {
    this.deps.logger.debug('[memory] project.listWithTasks');
    const rows = this.rows.filter((p) => p.id > after).slice(0, limit + 1);
    return toPage(
      rows.map((p) => this.withTasks(p)),
      limit
    );
  }

  async findByIdWithTasks(id: number): Promise<ProjectWithTasks | null> {
    const project = this.rows.find((p) => p.id === id);
    return project ? this.withTasks(project) : null;
  }

  async deleteWithTasks(id: number): Promise<{ deletedTasks: number } | null> {
    const index = this.rows.findIndex((p) => p.id === id);
    if (index === -1) return null;
    const deletedTasks = this.tasks.deleteOfProject(id);
    this.rows.splice(index, 1);
    return { deletedTasks };
  }

  // No awaits on real I/O between steps, so this is atomic for the
  // single-threaded prototype: either everything is stored or nothing is.
  async createWithTasks(
    { name, userId, initialTasks }: NewProject,
    { idempotency }: { idempotency?: IdempotencyRequest } = {}
  ): Promise<CreateProjectResult> {
    this.deps.logger.debug('[memory] project.createWithTasks');
    const mapKey = idempotency && `${idempotency.scope}:${idempotency.key}`;
    const stored = mapKey ? this.keys.get(mapKey) : undefined;
    if (idempotency && stored) {
      return resolveStoredKey(stored, idempotency.requestHash, this.deps.conflictError);
    }

    const project: Project = {
      id: this.nextId++,
      name,
      userId: userId ?? null,
      createdAt: this.deps.now().toISOString(),
    };
    this.rows.push(project);
    const tasks: Task[] = [];
    for (const t of initialTasks) {
      tasks.push(await this.tasks.create({ title: t.title, projectId: project.id }));
    }
    const body = JSON.parse(JSON.stringify({ ...project, tasks })) as ProjectWithTasks;
    if (idempotency && mapKey) {
      this.keys.set(mapKey, { requestHash: idempotency.requestHash, responseBody: body });
    }
    return { project: body, replayed: false };
  }

  reset(): void {
    this.rows = [];
    this.nextId = 1;
    this.keys = new Map();
  }
}

export const createMemoryStores = (deps: MemoryStoreDeps): MemoryStores => {
  const full: Required<MemoryStoreDeps> = {
    logger: { debug: () => {} },
    now: () => new Date(),
    ...deps,
  };
  const tasks = new MemoryTaskStore(full);
  const projects = new MemoryProjectStore(full, tasks);
  return {
    tasks,
    projects,
    reset: () => {
      projects.reset();
      tasks.reset();
    },
  };
};
