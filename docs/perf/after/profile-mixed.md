# CPU profile — scenario `mixed`, 15s, 2026-12-13T15:38:32.957Z

Raw profile: `reports\perf\cpuprofile\CPU.20261213.173817.45396.0.001.cpuprofile` (Chrome DevTools → Performance → Load profile).

## Self time by area

| area                                   | self time | share |
| -------------------------------------- | --------- | ----- |
| node core / native (JSON, net, Buffer) | 6279 ms   | 40.1% |
| pg driver (parse rows)                 | 3021 ms   | 19.3% |
| express                                | 2479 ms   | 15.8% |
| idle/program                           | 2094 ms   | 13.4% |
| app code (src/)                        | 966 ms    | 6.2%  |
| other deps                             | 541 ms    | 3.5%  |
| GC                                     | 281 ms    | 1.8%  |

## Top functions by self time

| function                         | self time | share |
| -------------------------------- | --------- | ----- |
| `writev — (native)`              | 1717 ms   | 11.0% |
| `parseRow — result.js:63`        | 1692 ms   | 10.8% |
| `(idle) — (native)`              | 1447 ms   | 9.2%  |
| `json — response.js:236`         | 965 ms    | 6.2%  |
| `(program) — (native)`           | 647 ms    | 4.1%  |
| `stringify — response.js:1026`   | 520 ms    | 3.3%  |
| `(garbage collector) — (native)` | 281 ms    | 1.8%  |
| `addFields — result.js:82`       | 242 ms    | 1.5%  |
| `currentThreshold — logger.js:8` | 230 ms    | 1.5%  |
| `handle — application.js:152`    | 205 ms    | 1.3%  |
| `(anonymous) — (native)`         | 197 ms    | 1.3%  |
| `bind — node:async_hooks:251`    | 188 ms    | 1.2%  |
| `runMicrotasks — (native)`       | 185 ms    | 1.2%  |
| `parseDate — index.js:8`         | 183 ms    | 1.2%  |
| `Hash — hash:90`                 | 181 ms    | 1.2%  |
| `update — hash:134`              | 159 ms    | 1.0%  |
| `(anonymous) — logger.js:26`     | 153 ms    | 1.0%  |
| `writeBuffer — (native)`         | 143 ms    | 0.9%  |
| `next — index.js:188`            | 140 ms    | 0.9%  |
| `describeSql — query.js:29`      | 131 ms    | 0.8%  |
