# [ADR-0007] CI on GitHub Actions with a Single Required Check

- Status: accepted
- Date: 2026-12-03

## Context and Problem Statement

Lab 4 requires a CI that blocks merging into `main` unless style, lint, build, tests and commit
messages are all green. Locally the same checks exist as husky hooks, but hooks are optional
(`--no-verify`, a fresh clone without `npm install`) — they were bypassed in lab 1. The check has to
run on the server side, where the author cannot skip it.

## Decision Drivers

- The gate must be enforced by GitHub itself (branch protection), not by goodwill.
- Integration and E2E tests need a real PostgreSQL, but CI must not touch the staging/prod DB.
- One place to configure branch protection that does not break when jobs are added or renamed.
- Each failure must be visible as its own red check, so the reason is clear from the PR page.

## Considered Options

1. **GitHub Actions**, one job per check + an aggregating `ci-ok` job as the only required check
2. GitHub Actions, one job running `make ci` sequentially
3. External CI (GitLab CI mirror, CircleCI)

For commit messages: **commitlint** (`@commitlint/config-conventional`) vs. a hand-written regex vs.
checking only the PR title (squash merges).

## Decision Outcome

Chosen option: **1 + commitlint on every commit of the PR**, because:

- Actions lives in the same repository and its checks plug straight into branch protection; no
  extra account or mirror (option 3).
- Separate jobs run in parallel (~2 min instead of ~4) and show exactly which rule broke; a single
  `make ci` job (option 2) shows one red cross for five different reasons.
- `ci-ok` uses `if: always()` + `needs`, so branch protection names one check; adding a job does not
  require changing repository settings, and a skipped job (`conventional-commits` on push) is not
  treated as a failure.
- Tests get a throwaway `postgres:16-alpine` **service container** for the job — no secret, no
  network path to staging/prod.
- commitlint is the de-facto standard parser for Conventional Commits; the same config runs in the
  `commit-msg` hook, so the developer sees the error before CI does. A regex would drift from the
  spec (scopes, `!`, footers); checking only the PR title does not stop bad messages from landing
  with a merge commit.

### Positive Consequences

- A PR with any violation shows red `ci-ok` and the merge button is disabled.
- The `build` job smoke-tests the **same Dockerfile** staging uses, on an empty DB, so "migrations
  on start" and `/version` are checked before anything is deployed.

### Negative Consequences

- `npm ci` runs in four jobs (cache helps, ~15 s each).
- Old history (`spec: ...`, uppercase subjects) does not satisfy the rule; it is checked only for
  the PR range (`base..head`), not retroactively.
