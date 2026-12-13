import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStores } from '../src/memory/index.ts';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, pageRequest, toPage } from '../src/index.ts';

class Conflict extends Error {}
const stores = () =>
  createMemoryStores({
    conflictError: (m) => new Conflict(m),
    now: () => new Date('2026-12-13T00:00:00.000Z'),
  });

test('pageRequest fills defaults and clamps to [1, MAX]', () => {
  assert.deepEqual(pageRequest(), { limit: DEFAULT_PAGE_LIMIT, after: 0 });
  assert.deepEqual(pageRequest({ limit: 10_000, after: -5 }), { limit: MAX_PAGE_LIMIT, after: 0 });
  assert.deepEqual(pageRequest({ limit: 0, after: 7 }), { limit: 1, after: 7 });
});

test('toPage drops the probe row and points to the last returned id', () => {
  const rows = [{ id: 3 }, { id: 5 }, { id: 9 }];
  assert.deepEqual(toPage(rows, 2), { items: [{ id: 3 }, { id: 5 }], nextAfter: 5 });
  assert.deepEqual(toPage(rows, 3), { items: rows, nextAfter: null });
  assert.deepEqual(toPage([], 3), { items: [], nextAfter: null });
});

test('tasks.list walks every task exactly once, page by page', async () => {
  const { tasks } = stores();
  for (let i = 1; i <= 5; i++) await tasks.create({ title: `t${i}`, projectId: null });
  const seen: number[] = [];
  let after = 0;
  for (;;) {
    const page = await tasks.list({ limit: 2, after });
    seen.push(...page.items.map((t) => t.id));
    if (page.nextAfter === null) break;
    after = page.nextAfter;
  }
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
});

test('projects.listWithTasks pages projects and embeds only their tasks', async () => {
  const { projects } = stores();
  await projects.createWithTasks({ name: 'a', userId: null, initialTasks: [{ title: 'x' }] });
  await projects.createWithTasks({ name: 'b', userId: null, initialTasks: [] });
  const first = await projects.listWithTasks({ limit: 1, after: 0 });
  assert.equal(first.items.length, 1);
  assert.equal(first.items[0]!.tasks.length, 1);
  assert.equal(first.nextAfter, 1);
  const second = await projects.listWithTasks({ limit: 1, after: 1 });
  assert.deepEqual(
    second.items.map((p) => p.name),
    ['b']
  );
  assert.equal(second.nextAfter, null);
});

test('idempotency: replay returns the stored body, another body is a conflict', async () => {
  const { projects } = stores();
  const idem = { scope: 's', key: 'k', requestHash: 'h1' };
  const input = { name: 'p', userId: null, initialTasks: [{ title: 'x' }] };
  const first = await projects.createWithTasks(input, { idempotency: idem });
  const again = await projects.createWithTasks(input, { idempotency: idem });
  assert.equal(again.replayed, true);
  assert.deepEqual(again.project, first.project);
  await assert.rejects(
    projects.createWithTasks(input, { idempotency: { ...idem, requestHash: 'h2' } }),
    Conflict
  );
});

test('deleteWithTasks removes the project with its tasks; unknown id -> null', async () => {
  const { projects, tasks } = stores();
  const { project } = await projects.createWithTasks({
    name: 'p',
    userId: null,
    initialTasks: [{ title: 'a' }, { title: 'b' }],
  });
  assert.deepEqual(await projects.deleteWithTasks(project.id), { deletedTasks: 2 });
  assert.equal((await tasks.list(pageRequest())).items.length, 0);
  assert.equal(await projects.deleteWithTasks(project.id), null);
});

test('reset forgets everything and restarts ids', async () => {
  const s = stores();
  await s.tasks.create({ title: 'a', projectId: null });
  s.reset();
  assert.equal((await s.tasks.create({ title: 'b', projectId: null })).id, 1);
});
