# Taskflow API — Specification

## 1. Purpose

Taskflow API is a RESTful backend application for managing projects and tasks. It allows users to create projects, organize tasks, retrieve project data and update task statuses. The application uses JavaScript, Node.js, Express.js and PostgreSQL.

## 2. Architecture

**Request flow:**

`Routes → Controllers → Services → Repositories → PostgreSQL`

Each layer has a separate responsibility: routes handle HTTP requests, controllers process requests and responses, services implement business logic, and repositories handle database operations.

## 3. Data Model

The database consists of three main tables:

- **users** — stores user names and email addresses.
- **projects** — stores projects and references their owners through `user_id → users.id`.
- **tasks** — stores task titles and statuses, with `project_id → projects.id` referencing the parent project.

One user can own multiple projects, and each project can contain multiple tasks. Foreign keys maintain referential integrity, while cascading deletion removes dependent tasks when a project is deleted. Schema definitions are maintained in `migrations/`.

## 4. Main Scenarios

- **POST /projects** — creates a project and its tasks within a single database transaction. Supports `Idempotency-Key` to prevent duplicate operations.
- **GET /projects** — retrieves projects together with their tasks using a single database query, avoiding the N+1 problem.
- **PATCH /tasks/:id/status** — updates a task status only through the allowed sequence: `TODO → IN_PROGRESS → DONE`.
- **DELETE /projects/:id** — deletes a project and all its associated tasks.

The API uses consistent error responses with HTTP status codes: 400 (bad request), 404 (not found), 409 (conflict), 413 (payload too large) and 500 (internal server error).

## 5. CI/CD

**Continuous Integration (CI)** runs on every pull request targeting `main` and includes five checks:

1. Conventional Commits — validates commit message format.
2. Prettier — checks code formatting.
3. ESLint — validates code quality with zero warnings.
4. Docker — builds the application image and runs a smoke test.
5. Tests — executes unit, API, integration and E2E suites.

Tests run against a temporary PostgreSQL instance inside CI. CI has no access to the staging database. A sixth check, `ci-ok`, becomes successful only when all five checks pass.

**Merge protection:** GitHub branch protection requires pull requests and a successful `ci-ok` check before merging into `main`, including for administrators. PR #7 demonstrates this protection: commits violating individual rules cause checks to fail and keep the Merge button disabled.

**Continuous Deployment (CD)** starts after CI successfully completes on `main`. The CD workflow sends a POST request to a secret Render deploy hook, triggering a Dockerfile-based build. No SSH access or database credentials are stored in GitHub; only the deploy hook URL is stored as a secret. CD waits until `/version` on staging reports the merged commit SHA and then performs a `/ready` smoke test.

**Container startup and deployment order:**

1. Verify database availability (fail-fast).
2. Apply blocking schema migrations before starting the server, using `lock_timeout`.
3. Run seed data only on staging when `SEED_ON_START` is enabled.
4. Start the server and expose `/ready` returning HTTP 200. Render switches traffic to the new version while the previous version remains available (blue-green deployment).
5. Execute data migrations and build indexes in the background. Large indexes use `CREATE INDEX CONCURRENTLY` and are not built during startup.

## 6. Acceptance Criteria

- Projects and tasks can be created, retrieved, updated and deleted through the defined API endpoints.
- Project creation is transactional and supports idempotent requests.
- Task status transitions follow the defined sequence.
- Project deletion removes its associated tasks and preserves database integrity.
- All five CI checks must pass before `ci-ok` becomes green; branch protection prevents merging otherwise.
- Successful CI on `main` triggers deployment to Render staging, where `/version` reports the correct commit SHA.
- CI uses temporary PostgreSQL, has no staging database access, and deployment separates schema migrations, data migrations, index creation and seed execution.

Detailed testing strategy and coverage are documented in **ADR-0006**.