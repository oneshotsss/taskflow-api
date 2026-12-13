// Runs the real service (src/index.js) and answers the load runner over IPC
// with process-level numbers that separate CPU work from waiting:
//   - cpu:   user+system CPU time of THIS process (ms)
//   - elu:   event-loop utilisation (0..1): share of time the loop was busy
//   - db:    number of SQL queries and total time spent waiting for them (ms)
//   - mem:   RSS and heap used (MB)
// Nothing in src/ knows about this file; runQuery is wrapped from the outside.
const { performance } = require('node:perf_hooks');
const query = require('../../src/db/query');

let dbCalls = 0;
let dbMs = 0;
let peakRss = 0;
const originalRunQuery = query.runQuery;
query.runQuery = async (...args) => {
  const started = performance.now();
  try {
    return await originalRunQuery(...args);
  } finally {
    dbCalls += 1;
    dbMs += performance.now() - started;
  }
};

const { setInterval } = require('node:timers');

setInterval(() => {
  peakRss = Math.max(peakRss, process.memoryUsage().rss);
}, 100).unref();

let lastCpu = process.cpuUsage();
let lastElu = performance.eventLoopUtilization();
let lastAt = performance.now();

process.on('message', (msg) => {
  // On Windows a signal kills the process outright and --cpu-prof writes nothing,
  // so the runner asks for a normal exit over IPC instead.
  if (msg === 'exit') process.exit(0);
  if (msg !== 'stats') return;
  const cpu = process.cpuUsage(lastCpu);
  const elu = performance.eventLoopUtilization(lastElu);
  const now = performance.now();
  const mem = process.memoryUsage();
  process.send({
    wallMs: now - lastAt,
    cpuMs: (cpu.user + cpu.system) / 1000,
    elu: elu.utilization,
    dbCalls,
    dbMs,
    rssMb: mem.rss / 2 ** 20,
    peakRssMb: Math.max(peakRss, mem.rss) / 2 ** 20,
    heapUsedMb: mem.heapUsed / 2 ** 20,
  });
  lastCpu = process.cpuUsage();
  lastElu = performance.eventLoopUtilization();
  lastAt = now;
  dbCalls = 0;
  dbMs = 0;
  peakRss = 0;
});

require('../../src/index.js');
