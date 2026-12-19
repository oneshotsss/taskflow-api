// make load: baseline load test against the real service on taskflow_perf.
// Each scenario: warm-up, then PERF_REPEATS runs of PERF_DURATION seconds.
// Reported per scenario (mean ± stdev across repeats): RPS, p50/p95/p99,
// server CPU per request, event-loop utilisation, DB wait share, peak RSS.
//   PERF_SCENARIOS=list-projects,get-project make load   — run a subset
const autocannon = require('autocannon');
const { settings, startServer, percentile, mean, stdev, writeReport, gitSha } = require('./common');

const DURATION = Number(process.env.PERF_DURATION) || 10;
const REPEATS = Number(process.env.PERF_REPEATS) || 3;
const CONNECTIONS = Number(process.env.PERF_CONNECTIONS) || 10;
const WARMUP = Number(process.env.PERF_WARMUP) || 3;

const { REQUESTS, MIX, MIX_ONLY, resetState } = require('./scenarios');
const { seedPerfDb } = require('./seed');
const { projects, tasksPerProject } = settings;

const runOnce = (url, scenario, duration) =>
  new Promise((resolve, reject) => {
    const latencies = [];
    let bytes = 0;
    const instance = autocannon(
      {
        url,
        connections: CONNECTIONS,
        duration,
        timeout: 60,
        requests: [{ setupRequest: (req) => ({ ...req, ...REQUESTS[scenario]() }) }],
      },
      (err, result) => (err ? reject(err) : resolve({ result, latencies, bytes }))
    );
    instance.on('response', (_client, _status, resBytes, ms) => {
      latencies.push(ms);
      bytes += resBytes;
    });
  });

const fmt = (xs, digits = 1) =>
  xs.length > 1
    ? `${mean(xs).toFixed(digits)} ± ${stdev(xs).toFixed(digits)}`
    : xs[0].toFixed(digits);

const main = async () => {
  const defaults = Object.keys(REQUESTS).filter((name) => !MIX_ONLY.includes(name));
  const wanted = (process.env.PERF_SCENARIOS || defaults.join(',')).split(',');
  const rows = [];
  const raw = [];
  let version;
  for (const scenario of wanted) {
    if (!REQUESTS[scenario]) throw new Error(`unknown scenario ${scenario}`);
    // Every scenario starts from the same data and a fresh process: writes of the
    // previous scenario and its heap must not leak into the next measurement.
    await seedPerfDb();
    resetState();
    const server = await startServer();
    version = await (await fetch(`${server.url}/version`)).json();
    try {
      await runOnce(server.url, scenario, WARMUP);
      await server.stats(); // reset counters after warm-up
      const runs = [];
      for (let i = 0; i < REPEATS; i++) {
        const { result, latencies, bytes } = await runOnce(server.url, scenario, DURATION);
        const s = await server.stats();
        latencies.sort((a, b) => a - b);
        const n = latencies.length;
        const run = {
          requests: n,
          rps: n / DURATION,
          p50: percentile(latencies, 50),
          p95: percentile(latencies, 95),
          p99: percentile(latencies, 99),
          errors: result.errors + result.timeouts,
          non2xx: result.non2xx,
          kbPerReq: bytes / n / 1024,
          cpuMsPerReq: s.cpuMs / n,
          cpuPct: (100 * s.cpuMs) / s.wallMs,
          elu: s.elu,
          dbMsPerReq: s.dbMs / Math.max(1, n),
          queriesPerReq: s.dbCalls / Math.max(1, n),
          // share of request time spent waiting for PostgreSQL
          dbShare: s.dbMs / latencies.reduce((a, b) => a + b, 0),
          peakRssMb: s.peakRssMb,
        };
        runs.push(run);
        console.log(
          `[load] ${scenario} #${i + 1}: ${run.rps.toFixed(0)} rps, p50 ${run.p50.toFixed(1)} p95 ${run.p95.toFixed(1)} ` +
            `p99 ${run.p99.toFixed(1)} ms, cpu ${run.cpuMsPerReq.toFixed(2)} ms/req, db ${(run.dbShare * 100).toFixed(0)}%`
        );
      }
      raw.push({ scenario, runs });
      const col = (k) => runs.map((r) => r[k]);
      rows.push(
        `| ${scenario} | ${fmt(col('rps'))} | ${fmt(col('p50'))} | ${fmt(col('p95'))} | ${fmt(col('p99'))} ` +
          `| ${fmt(col('kbPerReq'))} | ${fmt(col('cpuMsPerReq'), 2)} | ${fmt(col('cpuPct'), 0)} ` +
          `| ${fmt(col('elu'), 2)} | ${fmt(
            col('dbShare').map((x) => x * 100),
            0
          )} ` +
          `| ${fmt(col('queriesPerReq'), 1)} | ${fmt(col('peakRssMb'), 0)} ` +
          `| ${col('errors').reduce((a, b) => a + b, 0)}/${col('non2xx').reduce((a, b) => a + b, 0)} |`
      );
    } finally {
      await server.stop();
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const header = [
    `# Load test — ${new Date().toISOString()}`,
    '',
    `- /version: \`${version.version}\` (git ${gitSha()}), Node ${process.version}, ${process.platform}`,
    `- Data: ${projects} projects × ${tasksPerProject} tasks (taskflow_perf), re-seeded and a fresh server process per scenario`,
    `- Mix (mixed): ${MIX.map(([n, w]) => `${n} ${w}%`).join(', ')}`,
    `- ${CONNECTIONS} connections, ${REPEATS} × ${DURATION}s per scenario after ${WARMUP}s warm-up; values are mean ± stdev across repeats`,
    '',
    '| scenario | RPS | p50 ms | p95 ms | p99 ms | KB/resp | CPU ms/req | CPU % | ELU | time in SQL calls % | queries/req | peak RSS MB | errors/non-2xx |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  const md = [...header, ...rows, ''].join('\n');
  writeReport(`load-${stamp}.json`, JSON.stringify({ version, settings, raw }, null, 2));
  console.log(`\n${md}\n[load] report: ${writeReport('load-latest.md', md)}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
