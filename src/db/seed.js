// Seed data is NOT a migration: it is environment-specific (demo/staging data),
// it never runs as part of `migrate`, and it is idempotent (ON CONFLICT DO NOTHING).
// Run it with `npm run db:seed`, or on start with SEED_ON_START=true (staging only).
const { getPool } = require('./pool');
const logger = require('../utils/logger');

const DEMO_USERS = [{ name: 'Demo User', email: 'demo@taskflow.local' }];

const seed = async (customPool) => {
  const pool = customPool || getPool();
  let inserted = 0;
  for (const user of DEMO_USERS) {
    const { rowCount } = await pool.query(
      'INSERT INTO users (name, email) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
      [user.name, user.email]
    );
    inserted += rowCount;
  }
  logger.info(
    `[seed] demo users inserted: ${inserted} (already present: ${DEMO_USERS.length - inserted})`
  );
  return inserted;
};

module.exports = { seed, DEMO_USERS };
