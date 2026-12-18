# CI/CD evidence (lab 4)

Links to real runs. Filled in after the runs happened.

| What                                                    | Link / result                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Green CI on the lab 4 PR                                | [PR #6](https://github.com/oneshotsss/taskflow-api/pull/6), [run 48025818462](https://github.com/oneshotsss/taskflow-api/actions/runs/48025818462): 6/6 jobs green (`3e9ece6`)                                                                                                                                                            |
| Branch protection on `main`                             | Rule for `main`: PR required, required check `ci-ok`, branch up to date, no bypass (also for admins)                                                                                                                                                                                                                                      |
| Broken PR: CI red, merge blocked (`audit/ci-must-fail`) | [PR #7](https://github.com/oneshotsss/taskflow-api/pull/7), [run 49117558701](https://github.com/oneshotsss/taskflow-api/actions/runs/49117558701): 6/6 jobs red, `ci-ok` (Required) red, "Merge pull request" disabled (`e84393b`)                                                                                                       |
| CD triggered by the merge of PR #6 (`d64e748`)          | [run 49613736871](https://github.com/oneshotsss/taskflow-api/actions/runs/49613736871): started automatically after green CI on `main` ([run 49613577137](https://github.com/oneshotsss/taskflow-api/actions/runs/49613577137)); attempt 1 red — "secret RENDER_DEPLOY_HOOK_URL is not set"; attempt 2 (after the secret was added) green |
| Render deploy started by the hook                       | Trigger "Deploy Hook", commit `d64e748`, 53 s, live; hook with `&ref=<sha>` answered `{"deploy":{"id":"dep-dciegi3l550s738mki0g"}}` (no fallback)                                                                                                                                                                                         |
| Staging `/version`                                      | `d64e748ef427af3dc7062e8a6961bc07cc8a9cd5` (= merge commit of PR #6); `/ready` → `READY`, migrations schema/data/indexes `done`                                                                                                                                                                                                           |
| CD of a **new** commit (merge of PR #8, `4a8c694`)      | CI on `main` [run 50262962762](https://github.com/oneshotsss/taskflow-api/actions/runs/50262962762) → CD [run 50263102070](https://github.com/oneshotsss/taskflow-api/actions/runs/50263102070) green, deploy job 09:07:54–09:08:31 UTC: this time the wait step really waited for the new SHA                                            |
| Zero-downtime check during that deploy                  | Polled staging `/ready` + `/version` every ~1.7 s from 11:06:14 to 11:08:46 (local): 87 samples, **all `/ready` = 200**; `/version` switched `d64e748` → `4a8c694` at 11:08:23 with no failed request in between                                                                                                                          |
| Staging URL                                             | https://taskflow-api-staging-gkm9.onrender.com (Render, free plan, Blueprint `render.yaml`)                                                                                                                                                                                                                                               |

## What the broken PR breaks (one commit per rule)

| Commit message (as written)              | Violation                           | Job that must fail     |
| ---------------------------------------- | ----------------------------------- | ---------------------- |
| `Added stuff`                            | not a Conventional Commit           | `conventional-commits` |
| `style: break formatting on purpose`     | unformatted `src/app.js`            | `style`                |
| `refactor: leave an unused variable`     | ESLint `no-unused-vars` (a warning) | `lint`                 |
| `build: copy a file that does not exist` | Dockerfile `COPY` of a missing path | `build`                |
| `fix: break the TODO -> DONE rule`       | business rule broken, tests red     | `test`                 |

## Known gap found on the first real deploy

Re-running CD for a commit that staging already serves proves nothing: the step "Wait until staging
serves this commit" passed in 1 s while the Render deploy it had just triggered took 53 s. Only a
deploy of a new SHA shows that the new version actually went live.
