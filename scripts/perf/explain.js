// make explain: EXPLAIN (ANALYZE, BUFFERS) of the hot queries on taskflow_perf.
// The SQL is captured from the real repository methods (a recording executor),
// so this is exactly what the service sends — no copy-pasted queries.
// Each query is also run once with idx_tasks_project_id dropped inside a
// rolled-back transaction, to show what the index is worth.
const { Pool } = require('pg');
const { settings, writeReport } = require('./common');

const capture = async (call) => {
  const seen = [];
  const recorder = {
    query: async (sql, params) => {
      seen.push({ sql, params });
      return { rows: [], rowCount: 0 };
    },
  };
  await call(recorder);
  return seen[0];
};

const main = async () => {
  process.env.DATABASE_URL = settings.perfUrl;
  const projectRepo = require('../../src/repositories/postgres/postgresProjectRepository');
  const taskRepo = require('../../src/repositories/postgres/postgresTaskRepository');
  const midProject = Math.ceil(settings.projects / 2);
  const midTask = Math.ceil((settings.projects * settings.tasksPerProject) / 2);

  const queries = [
    ['GET /projects — findAllWithTasks', (c) => projectRepo.findAllWithTasks(c)],
    ['GET /projects/:id — findByIdWithTasks', (c) => projectRepo.findByIdWithTasks(midProject, c)],
    ['GET /tasks — findAll', (c) => taskRepo.findAll(c)],
    ['PATCH /tasks/:id/status — findById', (c) => taskRepo.findById(midTask, c)],
  ];

  const pool = new Pool({ connectionString: settings.perfUrl });
  const counts = (
    await pool.query(
      `SELECT relname AS table, n_live_tup AS rows, pg_size_pretty(pg_total_relation_size(relid)) AS size
       FROM pg_stat_user_tables ORDER BY relname`
    )
  ).rows;
  const indexes = (
    await pool.query(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`
    )
  ).rows;

  const out = [
    `# EXPLAIN ANALYZE — ${new Date().toISOString()}`,
    '',
    `Data: ${settings.projects} projects × ${settings.tasksPerProject} tasks (taskflow_perf).`,
    '',
    '| table | rows | size (with indexes) |',
    '| --- | --- | --- |',
    ...counts.map((r) => `| ${r.table} | ${r.rows} | ${r.size} |`),
    '',
    'Indexes:',
    '',
    ...indexes.map((i) => `- \`${i.indexdef}\``),
    '',
  ];

  const client = await pool.connect();
  const summary = [];
  try {
    for (const [title, call] of queries) {
      const { sql, params } = await capture(call);
      const explain = `EXPLAIN (ANALYZE, BUFFERS) ${sql}`;
      const plan = (await client.query(explain, params)).rows.map((r) => r['QUERY PLAN']);
      await client.query('BEGIN');
      await client.query('DROP INDEX IF EXISTS idx_tasks_project_id');
      const noIdx = (await client.query(explain, params)).rows.map((r) => r['QUERY PLAN']);
      await client.query('ROLLBACK');
      const ms = (lines) => lines.find((l) => l.startsWith('Execution Time'));
      summary.push(`| ${title} | ${ms(plan)} | ${ms(noIdx)} |`);
      out.push(`## ${title}`, '', '```', plan.join('\n'), '```', '');
      out.push('Without `idx_tasks_project_id`:', '', '```', noIdx.join('\n'), '```', '');
    }
  } finally {
    client.release();
    await pool.end();
  }

  const table = [
    '## Summary',
    '',
    '| query | with index | without idx_tasks_project_id |',
    '| --- | --- | --- |',
    ...summary,
    '',
  ];
  const md = [...out.slice(0, 2), ...table, ...out.slice(2)].join('\n');
  console.log(table.join('\n'));
  console.log(`[explain] report: ${writeReport('explain.md', md)}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
