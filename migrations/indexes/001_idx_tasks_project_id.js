// Used by GET /projects (LEFT JOIN tasks ON project_id) and the ON DELETE CASCADE.
module.exports = {
  index: 'idx_tasks_project_id',
  sql: 'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_tasks_project_id ON tasks (project_id)',
};
