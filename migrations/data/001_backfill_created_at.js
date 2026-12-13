// created_at is nullable in the baseline schema (DEFAULT only), so rows inserted
// with an explicit NULL have no timestamp, and the API would answer createdAt: null.
// Backfill in small batches — each batch is its own short transaction, so no
// table is locked for long and the service keeps serving traffic meanwhile.
// Safe to re-run: it only touches rows that are still NULL.
// (The follow-up "contract" step — ALTER ... SET NOT NULL — is a separate schema
// migration in a later release, once no running version writes NULLs.)
const BATCH_SIZE = 1000;

const backfill = async (query, table) => {
  let total = 0;
  for (;;) {
    const { rowCount } = await query(
      `UPDATE ${table} SET created_at = NOW()
       WHERE id IN (SELECT id FROM ${table} WHERE created_at IS NULL LIMIT $1)`,
      [BATCH_SIZE]
    );
    total += rowCount;
    if (rowCount < BATCH_SIZE) return total;
  }
};

module.exports = {
  up: async ({ query }) => {
    const updated = {};
    for (const table of ['users', 'projects', 'tasks']) {
      updated[table] = await backfill(query, table);
    }
    return updated;
  },
};
