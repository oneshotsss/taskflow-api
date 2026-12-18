// make perf-seed: (re)creates taskflow_perf with a realistic volume of data.
// Same sizes -> same data -> runs are comparable across commits.
const { Client, Pool } = require('pg');
const { settings } = require('./common');
const migrations = require('../../src/db/migrations');

const seedPerfDb = async () => {
  const admin = new Client({ connectionString: settings.adminUrl });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${settings.perfDb} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${settings.perfDb}`);
  await admin.end();

  const pool = new Pool({ connectionString: settings.perfUrl });
  await migrations.runSchemaMigrations(pool);
  await migrations.runDataMigrations(pool);

  const { projects, tasksPerProject } = settings;
  const t0 = Date.now();
  await pool.query(
    `INSERT INTO users (name, email)
     SELECT 'User ' || g, 'user' || g || '@perf.local' FROM generate_series(1, 100) g`
  );
  await pool.query(
    `INSERT INTO projects (name, user_id, created_at)
     SELECT 'Project ' || g, 1 + (g % 100), now() - (g || ' minutes')::interval
     FROM generate_series(1, $1) g`,
    [projects]
  );
  // Statuses spread like a living board: ~50% DONE, ~20% IN_PROGRESS, ~30% TODO.
  await pool.query(
    `INSERT INTO tasks (title, status, project_id, created_at)
     SELECT 'Task ' || p || '-' || t,
            CASE WHEN t % 10 < 5 THEN 'DONE' WHEN t % 10 < 7 THEN 'IN_PROGRESS' ELSE 'TODO' END,
            p, now() - ((p * $2 + t) || ' seconds')::interval
     FROM generate_series(1, $1) p, generate_series(1, $2) t
     ORDER BY p, t`,
    [projects, tasksPerProject]
  );
  await migrations.runIndexMigrations(pool);
  await pool.query('ANALYZE');
  const { rows } = await pool.query(
    `SELECT (SELECT count(*) FROM projects) AS projects, (SELECT count(*) FROM tasks) AS tasks,
            pg_size_pretty(pg_database_size(current_database())) AS size`
  );
  await pool.end();
  console.log(
    `[perf-seed] ${settings.perfDb}: ${rows[0].projects} projects, ${rows[0].tasks} tasks, ` +
      `${rows[0].size} (${Date.now() - t0} ms)`
  );
};

if (require.main === module) {
  seedPerfDb().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seedPerfDb };
