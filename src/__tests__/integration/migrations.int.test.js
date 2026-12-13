// Migration runner against a real PostgreSQL (spec.md §8): the three steps are
// separate, re-runnable, safe for concurrent instances, and fail fast on locks.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getPool, closePool } = require('../../db/pool');
const {
  runSchemaMigrations,
  runDataMigrations,
  runIndexMigrations,
  runBackgroundMigrations,
  LOCK_KEYS,
} = require('../../db/migrations');
const { migrate } = require('../../db/migrate');
const { seed, DEMO_USERS } = require('../../db/seed');

const db = () => getPool();
const applied = async (step) =>
  (
    await db().query('SELECT name FROM schema_migrations WHERE step = $1 ORDER BY name', [step])
  ).rows.map((r) => r.name);
const indexState = async (name) =>
  (
    await db().query(
      `SELECT i.indisvalid AS valid FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
       WHERE c.relname = $1`,
      [name]
    )
  ).rows[0];

// A throwaway migrations directory with extra files, for failure scenarios.
const tmpMigrations = (step, files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-mig-'));
  fs.mkdirSync(path.join(dir, step));
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, step, name), body);
  }
  return dir;
};

beforeEach(async () => {
  await db().query('TRUNCATE idempotency_keys, tasks, projects, users RESTART IDENTITY CASCADE');
});

afterAll(async () => {
  await db().query(`DELETE FROM schema_migrations WHERE name LIKE 'zz_%'`);
  await db().query('DROP TABLE IF EXISTS zz_probe');
  await closePool();
});

describe('versioned steps', () => {
  it('records every step separately and a second run applies nothing', async () => {
    expect(await applied('schema')).toEqual(['001_baseline.sql']);
    expect(await applied('data')).toEqual(['001_backfill_created_at.js']);
    expect(await applied('indexes')).toEqual(['001_idx_tasks_project_id.js']);

    expect(await migrate(db())).toEqual({ schema: [], data: [], indexes: [] });
  });

  it('index step builds the index CONCURRENTLY, outside the schema step', async () => {
    await db().query('DROP INDEX idx_tasks_project_id');
    await db().query(`DELETE FROM schema_migrations WHERE step = 'indexes'`);

    expect(await runSchemaMigrations(db())).toEqual([]); // schema does not touch indexes
    expect(await indexState('idx_tasks_project_id')).toBeUndefined();

    expect(await runIndexMigrations(db())).toEqual(['001_idx_tasks_project_id.js']);
    expect(await indexState('idx_tasks_project_id')).toEqual({ valid: true });
  });

  it('rebuilds an INVALID index left by an interrupted CONCURRENTLY build', async () => {
    await db().query(
      `UPDATE pg_index SET indisvalid = false
       WHERE indexrelid = 'idx_tasks_project_id'::regclass`
    );
    await db().query(`DELETE FROM schema_migrations WHERE step = 'indexes'`);

    await runIndexMigrations(db());

    expect(await indexState('idx_tasks_project_id')).toEqual({ valid: true });
  });

  it('data step backfills rows in batches and is safe to re-run', async () => {
    await db().query(`INSERT INTO users (name, email, created_at) VALUES ('Old', 'o@x.io', NULL)`);
    await db().query(`DELETE FROM schema_migrations WHERE step = 'data'`);

    expect(await runDataMigrations(db())).toEqual(['001_backfill_created_at.js']);
    const { rows } = await db().query('SELECT created_at FROM users');
    expect(rows[0].created_at).toBeInstanceOf(Date);
  });

  it('background run reports both non-blocking steps as done', async () => {
    expect(await runBackgroundMigrations(db())).toEqual({ data: 'done', indexes: 'done' });
  });
});

describe('concurrent instances (blue + green)', () => {
  it('a non-blocking step is skipped while another instance holds its lock', async () => {
    const other = await db().connect();
    try {
      await other.query('SELECT pg_advisory_lock($1)', [LOCK_KEYS.data]);
      await db().query(`DELETE FROM schema_migrations WHERE step = 'data'`);

      expect(await runDataMigrations(db())).toEqual([]);
      expect(await applied('data')).toEqual([]);
    } finally {
      await other.query('SELECT pg_advisory_unlock($1)', [LOCK_KEYS.data]);
      other.release();
    }
    expect(await runDataMigrations(db())).toEqual(['001_backfill_created_at.js']);
  });

  it('background run marks a failed step and does not throw (the app keeps serving)', async () => {
    const pool = { connect: () => Promise.reject(new Error('db down')) };
    expect(await runBackgroundMigrations(pool)).toEqual({ data: 'failed', indexes: 'failed' });
  });
});

describe('schema step fails fast instead of hanging the deploy', () => {
  it('gives up after lock_timeout when a table is locked by a long transaction', async () => {
    const dir = tmpMigrations('schema', {
      'zz_add_column.sql': 'ALTER TABLE tasks ADD COLUMN zz_note TEXT',
    });
    const holder = await db().connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE tasks IN ACCESS EXCLUSIVE MODE');

      const started = Date.now();
      await expect(runSchemaMigrations(db(), { dir, lockTimeout: '1s' })).rejects.toThrow(
        /Schema migration zz_add_column.sql failed: canceling statement due to lock timeout/
      );
      expect(Date.now() - started).toBeLessThan(4000);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    expect(await applied('schema')).toEqual(['001_baseline.sql']); // nothing recorded
    const cols = await db().query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'tasks' AND column_name = 'zz_note'`
    );
    expect(cols.rowCount).toBe(0);
  });

  it('rolls back a broken migration completely', async () => {
    const dir = tmpMigrations('schema', {
      'zz_broken.sql': 'CREATE TABLE zz_probe (id INT); SELECT * FROM no_such_table;',
    });
    await expect(runSchemaMigrations(db(), { dir })).rejects.toThrow(/zz_broken.sql failed/);
    const probe = await db().query(`SELECT to_regclass('zz_probe') AS t`);
    expect(probe.rows[0].t).toBeNull();
  });
});

describe('seed (separate from migrations)', () => {
  it('inserts demo data once and is idempotent', async () => {
    expect(await seed(db())).toBe(DEMO_USERS.length);
    expect(await seed(db())).toBe(0);
    const { rows } = await db().query('SELECT email FROM users');
    expect(rows.map((r) => r.email)).toEqual(DEMO_USERS.map((u) => u.email));
  });

  it('is not part of migrate()', async () => {
    await migrate(db());
    expect((await db().query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n).toBe(0);
  });
});
