# CI/CD evidence (lab 4)

Links to real runs. Filled in after the runs happened (see DEFENSE-task4.md).

| What                                                    | Link / result                                                                                                                                                                                                                       |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Green CI on the lab 4 PR                                | [PR #6](https://github.com/oneshotsss/taskflow-api/pull/6), [run 48025818462](https://github.com/oneshotsss/taskflow-api/actions/runs/48025818462): 6/6 jobs green (`3e9ece6`)                                                      |
| Branch protection on `main`                             | Rule for `main`: PR required, required check `ci-ok`, branch up to date, no bypass (also for admins)                                                                                                                                |
| Broken PR: CI red, merge blocked (`audit/ci-must-fail`) | [PR #7](https://github.com/oneshotsss/taskflow-api/pull/7), [run 48025878748](https://github.com/oneshotsss/taskflow-api/actions/runs/48025878748): 6/6 jobs red, `ci-ok` (Required) red, "Merge pull request" disabled (`b58d884`) |
| CD run after merge: staging `/version` = merge SHA      | TODO (after Render is set up and PR #6 is merged)                                                                                                                                                                                   |
| Staging URL                                             | TODO                                                                                                                                                                                                                                |

## What the broken PR breaks (one commit per rule)

| Commit message (as written)              | Violation                           | Job that must fail     |
| ---------------------------------------- | ----------------------------------- | ---------------------- |
| `Added stuff`                            | not a Conventional Commit           | `conventional-commits` |
| `style: break formatting on purpose`     | unformatted `src/app.js`            | `style`                |
| `refactor: leave an unused variable`     | ESLint `no-unused-vars` (a warning) | `lint`                 |
| `build: copy a file that does not exist` | Dockerfile `COPY` of a missing path | `build`                |
| `fix: break the TODO -> DONE rule`       | business rule broken, tests red     | `test`                 |
