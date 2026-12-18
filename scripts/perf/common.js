// Shared settings for `make perf-seed | load | profile | explain`.
// Everything runs against a SEPARATE database (taskflow_perf) so dev and test
// data are never touched, and every run is reproducible from the same seed size.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');

const ROOT = path.join(__dirname, '..', '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const pgPort = process.env.POSTGRES_PORT || '5432';
const base = `postgres://taskflow_user:taskflow_password@localhost:${pgPort}`;

const settings = {
  adminUrl: `${base}/taskflow_db`,
  perfDb: 'taskflow_perf',
  perfUrl: process.env.PERF_DATABASE_URL || `${base}/taskflow_perf`,
  // Data volume (spec.md §9). Override: PERF_PROJECTS=5000 PERF_TASKS_PER_PROJECT=20 make perf-seed
  projects: Number(process.env.PERF_PROJECTS) || 2000,
  tasksPerProject: Number(process.env.PERF_TASKS_PER_PROJECT) || 50,
  port: Number(process.env.PERF_PORT) || 3900,
  reportsDir: path.join(ROOT, 'reports', 'perf'),
};

// Starts the real service (`node src/index.js` through the probe) on the perf DB.
const startServer = async ({ nodeArgs = [], env = {} } = {}) => {
  const child = spawn(process.execPath, [...nodeArgs, path.join(__dirname, 'server-probe.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      LOG_LEVEL: 'warn', // per-request info logs would dominate the profile
      DATABASE_URL: settings.perfUrl,
      PORT: String(settings.port),
      ...env,
    },
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  const url = `http://127.0.0.1:${settings.port}`;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
    try {
      if ((await fetch(`${url}/ready`)).ok) break;
    } catch {
      /* not listening yet */
    }
    await sleep(200);
  }
  const stats = () =>
    new Promise((resolve) => {
      child.once('message', resolve);
      child.send('stats');
    });
  const stop = async () => {
    const exited = once(child, 'exit');
    child.send('exit');
    await exited;
  };
  return { url, child, stats, stop };
};

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const stdev = (xs) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

const writeReport = (name, content) => {
  fs.mkdirSync(settings.reportsDir, { recursive: true });
  const file = path.join(settings.reportsDir, name);
  fs.writeFileSync(file, content);
  return path.relative(ROOT, file);
};

const gitSha = () => {
  try {
    return require('node:child_process')
      .execSync('git rev-parse --short HEAD', { cwd: ROOT })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
};

module.exports = { ROOT, settings, startServer, percentile, mean, stdev, writeReport, gitSha };
