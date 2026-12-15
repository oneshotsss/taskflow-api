# [ADR-0008] Staging on Render, Triggered by a Deploy Hook from CD

- Status: accepted
- Date: 2026-12-03

## Context and Problem Statement

Every green commit on `main` must be deployed to a staging service reachable from the internet.
Constraints from the assignment: the CI runner gets **no access to the staging/prod database**, and
there is **no SSH from GitHub Actions** to the server to restart it. The new version must not get
traffic until it is ready (blue-green). Budget: free tier.

## Decision Drivers

- No SSH and no DB credentials in GitHub.
- Zero-downtime switch gated by a health check, done by the platform.
- Same Docker image and same start-up (migrations inside the container) on staging and prod.
- Free, public HTTPS URL; reproducible setup from a file in the repo.

## Considered Options

1. **Render** web service (Docker) + Render PostgreSQL, deploy via **deploy hook** from CD
2. Render with its own auto-deploy ("after CI checks pass")
3. VPS + docker compose, deploy by SSH from Actions
4. Fly.io / Railway
5. Build the image in CI, push to GHCR, let the host pull it

## Decision Outcome

Chosen option: **1**, because:

- The deploy hook is a single secret URL: CD can start a deploy but cannot read the DB or run
  commands on the host. Option 3 is ruled out by the assignment (SSH) and needs a paid VPS.
- Render's zero-downtime deploy starts the new instance, waits until `healthCheckPath` (`/ready`)
  answers 200 and only then moves traffic and stops the old one — the blue-green behaviour required,
  without writing a load balancer.
- Render builds the repo's `Dockerfile` — the same file the CI `build` job builds and smoke-tests.
- `render.yaml` (Blueprint) declares service + database in the repo.
- Option 2 hides the deploy inside Render; with the hook the CD workflow itself waits for
  `/version` = merged SHA and fails visibly if the deploy never lands — evidence in Actions.
- Fly.io and Railway (4) need a card / have no permanent free tier. Option 5 (GHCR + image deploy) is
  the better prod setup (build once, promote the same digest); it is the planned next step, the free
  plan here rebuilds from the same commit and Dockerfile instead.

### Positive Consequences

- CD has exactly one secret (`RENDER_DEPLOY_HOOK_URL`) and one variable (`STAGING_URL`).
- The CD run shows the deployed SHA in its summary; `/version` gives it to Task 5.

### Negative Consequences

- Free instances sleep after ~15 min idle; the first request takes ~1 min (CD poll allows 15 min).
- Free Render PostgreSQL expires after 30 days — acceptable for a course staging environment.
- The image is built twice (CI and Render) from the same commit, not promoted by digest.
