// Composition root of the data layer: the ONLY place that knows which
// implementation of @taskflow/task-store the app uses and what it is given.
//   - postgres: SQL goes through runQuery (logging + SQLSTATE -> domain errors)
//     on the app's pool; transactions through withTransaction (retries).
//   - memory:   prototype mode and unit/API tests.
// Services call getRepositories() at call time, so tests can swap stores with
// setRepositories() without touching module caches.
const { createPostgresStores } = require('@taskflow/task-store/postgres');
const { createMemoryStores } = require('@taskflow/task-store/memory');
const { repoType } = require('../config');
const dbQuery = require('../db/query');
const { getPool, withTransaction } = require('../db/pool');
const { ConflictError } = require('../errors/AppError');
const logger = require('../utils/logger');

const conflictError = (message) => new ConflictError(message);

// `target` is a pg client, or a function returning the pool (resolved per query
// so setPool() in tests and a re-created pool are picked up).
const executor = (target) => ({
  query: (sql, params) =>
    dbQuery.runQuery(typeof target === 'function' ? target() : target, sql, params),
});

let memory = null;

const postgresRepositories = () => {
  const stores = createPostgresStores({
    db: executor(getPool),
    transaction: (work) => withTransaction((client) => work(executor(client))),
    conflictError,
  });
  return { projectRepo: stores.projects, taskRepo: stores.tasks };
};

const build = () => {
  if (repoType !== 'memory') return postgresRepositories();
  memory = createMemoryStores({ conflictError, logger });
  return { projectRepo: memory.projects, taskRepo: memory.tasks };
};

let repositories = build();

const getRepositories = () => repositories;

const setRepositories = (overrides = {}) => {
  repositories = { ...repositories, ...overrides };
};

const resetRepositories = () => {
  repositories = build();
};

// Test helper for prototype mode: empty the in-memory stores, ids restart at 1.
const resetMemoryData = () => memory?.reset();

module.exports = {
  getRepositories,
  setRepositories,
  resetRepositories,
  resetMemoryData,
  postgresRepositories,
};
