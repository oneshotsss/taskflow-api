#!/usr/bin/env node
// `make smoke`: run the production image the way staging does, on an EMPTY
// database, and check what CI checks: schema migrations ran on start, GET /ready
// is 200, GET /version is the commit. Usage: node scripts/smoke-image.js <image> <sha>
const { execSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { ensureDatabase } = require('../test/db');

const [image = 'taskflow-api:local', sha] = process.argv.slice(2);
const DB = 'taskflow_smoke_test';
const PORT = 3999;
const pgPort = process.env.POSTGRES_PORT || '5432';
const name = `taskflow-smoke-${Date.now()}`;
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const main = async () => {
  await ensureDatabase(DB, { recreate: true });
  sh(
    `docker run -d --name ${name} -p ${PORT}:3000 -e PORT=3000 -e LOG_LEVEL=info ` +
      `--add-host=host.docker.internal:host-gateway ` +
      `-e DATABASE_URL=postgres://taskflow_user:taskflow_password@host.docker.internal:${pgPort}/${DB} ${image}`
  );
  try {
    let ready;
    for (let i = 0; i < 30 && !ready; i++) {
      await sleep(1000);
      ready = await fetch(`http://localhost:${PORT}/ready`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    const logs = sh(`docker logs ${name} 2>&1`);
    console.log(logs);
    if (!ready) throw new Error('/ready did not answer 200 within 30s');
    const { version } = await (await fetch(`http://localhost:${PORT}/version`)).json();
    if (sha && version !== sha) throw new Error(`/version is ${version}, expected ${sha}`);
    if (!logs.includes('[migrate:schema] applied 001_baseline.sql')) {
      throw new Error('schema migrations did not run on container start');
    }
    console.log(`SMOKE OK: /ready ${JSON.stringify(ready)}; /version ${version}`);
  } finally {
    sh(`docker rm -f ${name}`);
  }
};

main().catch((err) => {
  console.error(`SMOKE FAILED: ${err.message}`);
  process.exit(1);
});
