// Readiness for blue-green deploys: the platform routes traffic to a new
// instance only after GET /ready answers 200, and keeps the old one serving
// until then. The server starts listening only after the blocking schema
// migrations, so "listening + DB reachable + not shutting down" means ready.
const state = { shuttingDown: false };

const createReadinessHandler =
  ({ repoType, ping, migrationStatus }) =>
  async (req, res) => {
    if (state.shuttingDown) {
      return res.status(503).json({ status: 'NOT_READY', reason: 'shutting down' });
    }
    if (repoType !== 'postgres') {
      return res.status(200).json({ status: 'READY', repoType });
    }
    try {
      await ping();
    } catch {
      return res.status(503).json({ status: 'NOT_READY', reason: 'database unreachable' });
    }
    return res
      .status(200)
      .json({ status: 'READY', repoType, migrations: { schema: 'done', ...migrationStatus } });
  };

module.exports = { createReadinessHandler, state };
