// All migration steps in order, awaited one after another. Used by tests and by
// `npm run db:migrate` (manual / one-off runs). The service itself does NOT call
// this on start: src/index.js awaits only the schema step and runs data + indexes
// in the background (see src/db/migrations.js).
const { getPool } = require('./pool');
const logger = require('../utils/logger');
const { runSchemaMigrations, runDataMigrations, runIndexMigrations } = require('./migrations');

const STEPS = {
  schema: runSchemaMigrations,
  data: runDataMigrations,
  indexes: runIndexMigrations,
};

const migrate = async (customPool, steps = Object.keys(STEPS)) => {
  const pool = customPool || getPool();
  const applied = {};
  for (const step of steps) {
    if (!STEPS[step]) throw new Error(`Unknown migration step "${step}"`);
    applied[step] = await STEPS[step](pool);
  }
  logger.info(`Database migrations applied: ${JSON.stringify(applied)}`);
  return applied;
};

module.exports = { migrate, STEPS };
