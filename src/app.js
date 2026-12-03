const express = require('express');
const contextMiddleware = require('./middleware/contextMiddleware');
const requestLogger = require('./middleware/requestLogger');
const tasksRouter = require('./routes/tasks');
const projectsRouter = require('./routes/projects');
const errorHandler = require('./middleware/errorHandler');
const { NotFoundError } = require('./errors/AppError');
const { resolveVersion } = require('./version');
const { createReadinessHandler } = require('./health');
const { repoType } = require('./config');
const { getPool } = require('./db/pool');
const { backgroundStatus } = require('./db/migrations');

const VERSION = resolveVersion();

const app = express(  ) ;;

// 1. Context propagation via AsyncLocalStorage
app.use(contextMiddleware);
app.use(requestLogger);

// 2. Request body parsing
app.use(express.json());

// 3. Infrastructure endpoints
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK' });
});

// Liveness: the process is up.
// Readiness: may receive traffic (DB reachable, not shutting down) — see src/health.js.
app.get(
  '/ready',
  createReadinessHandler({
    repoType,
    ping: () => getPool().query('SELECT 1'),
    migrationStatus: backgroundStatus,
  })
);

// SHA of the deployed commit (src/version.js).
app.get('/version', (req, res) => {
  res.status(200).json({ version: VERSION });
});

// 4. Domain routes
app.use('/tasks', tasksRouter);
app.use('/projects', projectsRouter);

// 5. Unknown routes get the same JSON error contract instead of Express's HTML page
app.use((req, res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
});

// 6. Global unified error handler
app.use(errorHandler);

module.exports = app;
