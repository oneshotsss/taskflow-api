.PHONY: run test test-unit test-integration test-e2e mutation db-up lint format format-check \
	build smoke ci migrate seed \
	perf-seed load profile explain

GIT_SHA ?= $(shell git rev-parse HEAD)

run:
	npm run start

# Everything: starts PostgreSQL in Docker, then unit + integration + E2E.
test:
	npm run test:all

test-unit:
	npm run test:unit

test-integration: db-up
	npm run test:integration

test-e2e: db-up
	npm run test:e2e

# Mutation testing (Stryker). HTML report: reports/mutation/mutation.html
mutation:
	npm run test:mutation

db-up:
	docker compose up -d --wait postgres

lint:
	npm run lint

format:
	npm run format

format-check:
	npm run format:check

# Production image, the same one CI builds and staging runs.
build:
	docker build --build-arg GIT_SHA=$(GIT_SHA) -t taskflow-api:local .

# Image on an empty DB: schema migrations on start, /ready and /version (as in CI).
smoke: build db-up
	node scripts/smoke-image.js taskflow-api:local $(GIT_SHA)

# The CI gate locally: style, lint, build + smoke, all tests.
ci: format-check lint smoke test

# All migration steps (schema -> data -> indexes) against DATABASE_URL.
migrate:
	npm run db:migrate

# Demo data, separate from migrations.
seed:
	npm run db:seed

# Performance (lab 5). Separate database taskflow_perf, re-seeded before every
# run so numbers are comparable. Reports: reports/perf/*.md
#   PERF_PROJECTS / PERF_TASKS_PER_PROJECT  data volume (default 2000 x 50)
#   PERF_REPEATS / PERF_DURATION / PERF_CONNECTIONS / PERF_SCENARIOS
perf-seed: db-up
	npm run perf:seed

load: db-up
	npm run perf:load

profile: db-up
	npm run perf:profile

explain: perf-seed
	npm run perf:explain
