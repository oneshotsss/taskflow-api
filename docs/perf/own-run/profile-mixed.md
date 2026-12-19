# CPU profile — scenario `mixed`, 15s, 2026-12-18T18:28:29.552Z

Raw profile: `reports\perf\cpuprofile\CPU.20261218.202814.39924.0.001.cpuprofile` (Chrome DevTools → Performance → Load profile).

## Self time by area

| area                                   | self time | share |
| -------------------------------------- | --------- | ----- |
| node core / native (JSON, net, Buffer) | 5989 ms   | 38.8% |
| idle/program                           | 3249 ms   | 21.0% |
| pg driver (parse rows)                 | 2325 ms   | 15.1% |
| express                                | 2255 ms   | 14.6% |
| app code (src/)                        | 975 ms    | 6.3%  |
| other deps                             | 375 ms    | 2.4%  |
| GC                                     | 275 ms    | 1.8%  |

## Top functions by self time

| function                         | self time | share |
| -------------------------------- | --------- | ----- |
| `(idle) — (native)`              | 2638 ms   | 17.1% |
| `writev — (native)`              | 2099 ms   | 13.6% |
| `stringify — response.js:1026`   | 989 ms    | 6.4%  |
| `parseRow — result.js:63`        | 939 ms    | 6.1%  |
| `(program) — (native)`           | 611 ms    | 4.0%  |
| `json — response.js:236`         | 379 ms    | 2.5%  |
| `currentThreshold — logger.js:8` | 369 ms    | 2.4%  |
| `parseDate — index.js:8`         | 336 ms    | 2.2%  |
| `(garbage collector) — (native)` | 275 ms    | 1.8%  |
| `addFields — result.js:82`       | 237 ms    | 1.5%  |
| `bind — node:async_hooks:251`    | 220 ms    | 1.4%  |
| `(anonymous) — (native)`         | 204 ms    | 1.3%  |
| `handle — application.js:152`    | 199 ms    | 1.3%  |
| `emit — node:events:456`         | 173 ms    | 1.1%  |
| `utf8Slice — (native)`           | 154 ms    | 1.0%  |
| `update — hash:134`              | 145 ms    | 0.9%  |
| `runMicrotasks — (native)`       | 142 ms    | 0.9%  |
| `next — index.js:188`            | 133 ms    | 0.9%  |
| `describeSql — query.js:29`      | 118 ms    | 0.8%  |
| `Hash — hash:90`                 | 109 ms    | 0.7%  |
