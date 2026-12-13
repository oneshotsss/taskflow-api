// DI check for the PostgreSQL implementation: it runs SQL only through the
// injected executor/transaction and throws the injected conflict error.
// The real SQL is exercised against PostgreSQL by the app's integration suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresStores } from '../src/postgres/index.ts';
import type { QueryResult, SqlExecutor } from '../src/index.ts';

type Call = { sql: string; params: unknown[] | undefined; via: 'db' | 'tx' };

const fake = (answer: (sql: string) => Partial<QueryResult<unknown>> = () => ({})) => {
  const calls: Call[] = [];
  const executor = (via: Call['via']): SqlExecutor => ({
    query: async <Row>(sql: string, params?: unknown[]) => {
      calls.push({ sql, params, via });
      return { rows: [], rowCount: 0, ...answer(sql) } as QueryResult<Row>;
    },
  });
  let transactions = 0;
  class Conflict extends Error {}
  const stores = createPostgresStores({
    db: executor('db'),
    transaction: async (work) => {
      transactions++;
      return work(executor('tx'));
    },
    conflictError: (m) => new Conflict(m),
  });
  return { stores, calls, Conflict, transactions: () => transactions };
};

test('list asks for limit + 1 rows after the cursor and returns a page', async () => {
  const rows = [{ id: 11 }, { id: 12 }, { id: 13 }];
  const { stores, calls } = fake(() => ({ rows, rowCount: 3 }));
  const page = await stores.tasks.list({ limit: 2, after: 10 });
  assert.deepEqual(calls[0]!.params, [10, 3]);
  assert.match(calls[0]!.sql, /WHERE id > \$1 ORDER BY id LIMIT \$2/);
  assert.equal(page.nextAfter, 12);
  assert.equal(page.items.length, 2);
});

test('listWithTasks limits projects BEFORE aggregating tasks', async () => {
  const { stores, calls } = fake();
  await stores.projects.listWithTasks({ limit: 50, after: 0 });
  assert.match(calls[0]!.sql, /WITH selected AS \([\s\S]*LIMIT \$2[\s\S]*\)[\s\S]*json_agg/);
});

test('delete and create run inside the injected transaction only', async () => {
  const { stores, calls, transactions } = fake((sql) =>
    sql.startsWith('INSERT INTO projects') ? { rows: [{ id: 1, name: 'p' }], rowCount: 1 } : {}
  );
  await stores.projects.deleteWithTasks(1);
  await stores.projects.createWithTasks({
    name: 'p',
    userId: null,
    initialTasks: [{ title: 'a' }],
  });
  assert.equal(transactions(), 2);
  assert.ok(calls.every((c) => c.via === 'tx'));
});

test('an Idempotency-Key reused with another body throws the injected error', async () => {
  const { stores, Conflict } = fake((sql) =>
    sql.includes('FROM idempotency_keys')
      ? { rows: [{ requestHash: 'other', responseBody: {} }], rowCount: 1 }
      : { rows: [], rowCount: 0 }
  );
  await assert.rejects(
    stores.projects.createWithTasks(
      { name: 'p', userId: null, initialTasks: [] },
      { idempotency: { scope: 's', key: 'k', requestHash: 'mine' } }
    ),
    Conflict
  );
});
