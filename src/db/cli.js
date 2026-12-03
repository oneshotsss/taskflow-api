#!/usr/bin/env node
// Manual entry point for the same migration code the container runs on start:
//   npm run db:migrate              all steps: schema -> data -> indexes
//   npm run db:migrate -- schema    one step only
//   npm run db:seed                 demo data (separate from migrations)
const { initDatabase, closePool } = require('./pool');
const { migrate } = require('./migrate');
const { seed } = require('./seed');
const logger = require('../utils/logger');

const main = async ([command, ...steps]) => {
  await initDatabase();
  try {
    if (command === 'migrate') await migrate(undefined, steps.length ? steps : undefined);
    else if (command === 'seed') await seed();
    else throw new Error(`Unknown command "${command}". Use: migrate [schema|data|indexes] | seed`);
  } finally {
    await closePool();
  }
};

main(process.argv.slice(2)).catch((err) => {
  logger.error('db command failed', err);
  process.exit(1);
});
