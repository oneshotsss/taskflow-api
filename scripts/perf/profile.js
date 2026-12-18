// make profile: V8 CPU profile of the real service under load.
// Starts the service with --cpu-prof, drives PERF_PROFILE_SCENARIO (default
// `mixed`) for PERF_DURATION seconds, stops it, and summarises the profile:
// self time by function and by area (pg driver, JSON, express, app code, GC).
// The raw .cpuprofile opens in Chrome DevTools → Performance → Load profile.
const fs = require('node:fs');
const path = require('node:path');
const autocannon = require('autocannon');
const { settings, startServer, writeReport, ROOT } = require('./common');

const SCENARIO = process.env.PERF_PROFILE_SCENARIO || 'mixed';
const DURATION = Number(process.env.PERF_DURATION) || 15;

const areaOf = ({ functionName, url }) => {
  if (functionName === '(garbage collector)') return 'GC';
  if (functionName === '(idle)' || functionName === '(program)') return 'idle/program';
  if (/node_modules[\\/](pg|pg-protocol|pg-types|postgres-)/.test(url))
    return 'pg driver (parse rows)';
  if (/node_modules[\\/](express|router|body-parser|finalhandler|send|qs|raw-body)/.test(url))
    return 'express';
  if (url.includes('/src/') || url.includes('\\src\\')) return 'app code (src/)';
  if (/^node:|internal/.test(url) || url === '') return 'node core / native (JSON, net, Buffer)';
  return 'other deps';
};

const summarise = (profile) => {
  const dt = new Map(); // node id -> self microseconds
  for (let i = 0; i < profile.samples.length; i++) {
    const id = profile.samples[i];
    dt.set(id, (dt.get(id) || 0) + (profile.timeDeltas[i] || 0));
  }
  const byFn = new Map();
  const byArea = new Map();
  let total = 0;
  for (const node of profile.nodes) {
    const us = dt.get(node.id) || 0;
    if (!us) continue;
    const cf = node.callFrame;
    const where = cf.url ? `${path.basename(cf.url)}:${cf.lineNumber + 1}` : '(native)';
    const key = `${cf.functionName || '(anonymous)'} — ${where}`;
    byFn.set(key, (byFn.get(key) || 0) + us);
    const area = areaOf(cf);
    byArea.set(area, (byArea.get(area) || 0) + us);
    total += us;
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  return { total, fns: top(byFn, 20), areas: top(byArea, 10) };
};

const main = async () => {
  const dir = path.join(settings.reportsDir, 'cpuprofile');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const server = await startServer({ nodeArgs: ['--cpu-prof', `--cpu-prof-dir=${dir}`] });

  // Reuse the scenario definitions of the load test.
  process.env.PERF_SCENARIOS = SCENARIO;
  const { REQUESTS } = require('./scenarios');
  await new Promise((resolve, reject) =>
    autocannon(
      {
        url: server.url,
        connections: 10,
        duration: DURATION,
        timeout: 60,
        requests: [{ setupRequest: (req) => ({ ...req, ...REQUESTS[SCENARIO]() }) }],
      },
      (err, res) => (err ? reject(err) : resolve(res))
    )
  );
  await server.stop();

  const file = fs.readdirSync(dir).find((f) => f.endsWith('.cpuprofile'));
  const { total, fns, areas } = summarise(JSON.parse(fs.readFileSync(path.join(dir, file))));
  const pct = (us) => `${((100 * us) / total).toFixed(1)}%`;
  const md = [
    `# CPU profile — scenario \`${SCENARIO}\`, ${DURATION}s, ${new Date().toISOString()}`,
    '',
    `Raw profile: \`${path.relative(ROOT, path.join(dir, file))}\` (Chrome DevTools → Performance → Load profile).`,
    '',
    '## Self time by area',
    '',
    '| area | self time | share |',
    '| --- | --- | --- |',
    ...areas.map(([a, us]) => `| ${a} | ${(us / 1000).toFixed(0)} ms | ${pct(us)} |`),
    '',
    '## Top functions by self time',
    '',
    '| function | self time | share |',
    '| --- | --- | --- |',
    ...fns.map(([f, us]) => `| \`${f}\` | ${(us / 1000).toFixed(0)} ms | ${pct(us)} |`),
    '',
  ].join('\n');
  console.log(md);
  console.log(`[profile] report: ${writeReport(`profile-${SCENARIO}.md`, md)}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
