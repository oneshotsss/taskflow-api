# CPU profile — scenario `mixed`, 8s, 2026-12-13T14:59:47.363Z

Raw profile: `reports\perf\cpuprofile\CPU.20261213.165938.13584.0.001.cpuprofile` (Chrome DevTools → Performance → Load profile).

## Self time by area

| area                                   | self time | share |
| -------------------------------------- | --------- | ----- |
| express                                | 3038 ms   | 34.6% |
| pg driver (parse rows)                 | 2694 ms   | 30.7% |
| node core / native (JSON, net, Buffer) | 1984 ms   | 22.6% |
| idle/program                           | 547 ms    | 6.2%  |
| GC                                     | 463 ms    | 5.3%  |
| other deps                             | 26 ms     | 0.3%  |
| app code (src/)                        | 24 ms     | 0.3%  |

## Top functions by self time

| function                                                                                   | self time | share |
| ------------------------------------------------------------------------------------------ | --------- | ----- |
| `stringify — response.js:1026`                                                             | 2989 ms   | 34.1% |
| `parseDate — index.js:8`                                                                   | 1143 ms   | 13.0% |
| `parseRow — result.js:63`                                                                  | 670 ms    | 7.6%  |
| `utf8Slice — (native)`                                                                     | 479 ms    | 5.5%  |
| `(garbage collector) — (native)`                                                           | 463 ms    | 5.3%  |
| `(idle) — (native)`                                                                        | 439 ms    | 5.0%  |
| `toString — node:buffer:908`                                                               | 212 ms    | 2.4%  |
| `parseInteger — textParsers.js:109`                                                        | 206 ms    | 2.3%  |
| `_handleDataRow — client.js:455`                                                           | 169 ms    | 1.9%  |
| `parseDataRowMessage — parser.js:228`                                                      | 166 ms    | 1.9%  |
| `update — hash:134`                                                                        | 164 ms    | 1.9%  |
| `RegExp: (\d{1,})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(\.\d{1,})?.*?( BC)?$ — (native)` | 163 ms    | 1.9%  |
| `(anonymous) — (native)`                                                                   | 151 ms    | 1.7%  |
| `emit — node:events:456`                                                                   | 129 ms    | 1.5%  |
| `(program) — (native)`                                                                     | 108 ms    | 1.2%  |
| `(anonymous) — connection.js:138`                                                          | 103 ms    | 1.2%  |
| `spawnSync — child_process:1128`                                                           | 75 ms     | 0.9%  |
| `parse — parser.js:26`                                                                     | 67 ms     | 0.8%  |
| `writev — (native)`                                                                        | 60 ms     | 0.7%  |
| `handlePacket — parser.js:91`                                                              | 58 ms     | 0.7%  |
