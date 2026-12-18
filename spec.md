# Taskflow API — Specification

## 1. Purpose

Taskflow API is a RESTful backend application for managing projects and tasks. It allows users to create projects with initial tasks, retrieve project data, update task statuses and delete projects. The application is built with JavaScript, Node.js, Express.js and PostgreSQL.

## 2. Architecture

**Request flow:**

`Routes → Controllers → Services → Repositories → PostgreSQL`

Each layer has a separate responsibility: routes handle HTTP requests, controllers manage request/response handling, services implement business rules, and repositories encapsulate SQL queries and database transactions.

## 3. Data Model

The database consists of three main tables:

- **users** — stores user names and email addresses.
- **projects** — stores projects and references their owners through `user_id → users.id`.
- **tasks** — stores task titles and statuses, with `project_id → projects.id` referencing the parent project.

One user can own multiple projects, and each project can contain multiple tasks. Referential integrity is maintained through foreign keys. Schema definitions and database changes are managed through versioned migrations in `migrations/`.

## 4. Main Scenarios

- **POST /projects** — creates a project and its initial tasks within one database transaction. Supports `Idempotency-Key` to prevent duplicate operations; reusing a key with a different request body returns 409.
- **GET /projects** — retrieves projects together with their tasks using a single database query, avoiding the N+1 problem.
- **PATCH /tasks/:id/status** — updates task status only through the allowed lifecycle: `TODO → IN_PROGRESS → DONE`. Invalid transitions are rejected.
- **DELETE /projects/:id** — deletes a project and its associated tasks within a single database transaction.

The API uses consistent error handling with HTTP status codes: 400 (bad request), 404 (not found), 409 (conflict), 413 (payload too large) and 500 (internal server error).

## 5. Load Scenarios

Сервісом користується команда, яка працює з проєктами та задачами. У типовій роботі користувачі частіше переглядають наявні проєкти, ніж створюють нові.
Для моделювання навантаження використовується такий розподіл запитів:

- `GET /projects/:id` — 60%;
- `POST /tasks` — 20%;
- `POST /projects` — 10%;
- `GET /projects` — 5%;
- `GET /tasks` — 5%.

Для тестування створюється набір із 2000 проєктів, кожен із яких містить 50 задач — загалом 100 000 задач. Навантаження імітується 10 одночасними клієнтами у трьох прогонах тривалістю 10 секунд кожен. Цільовий показник — p95 менше 100 мс для кожного типу запиту. Списки проєктів і задач повертаються сторінками по 50 записів із використанням keyset-пагінації через параметр `?after=<id>`.

## 6. CI/CD

**Continuous Integration (CI)** runs on every pull request targeting `main` and consists of five checks:

1. Conventional Commits — validates commit message format.
2. Prettier — checks code formatting.
3. ESLint — validates code quality with zero warnings.
4. Docker — builds the application image and runs a smoke test.
5. Tests — executes unit, API, integration and E2E suites.

Tests run against a temporary PostgreSQL instance inside CI. CI has no access to the staging database. The `ci-ok` check succeeds only when all five checks pass.

**Merge protection:** GitHub branch protection requires pull requests and a successful `ci-ok` check before merging into `main`, including for administrators. The demonstration branch `audit/ci-must-fail` contains intentional violations to verify that failing checks prevent merging.

**Continuous Deployment (CD)** starts after CI successfully completes on `main`. The workflow sends a POST request to a secret Render deploy hook, triggering a Dockerfile-based build. GitHub stores only the deploy hook URL, without SSH credentials or database passwords. CD waits until `/version` on staging reports the expected commit SHA and then performs a `/ready` smoke test.

**Container startup and deployment order:**

1. Verify database availability (fail-fast).
2. Apply blocking schema migrations before starting the server, using `lock_timeout`.
3. Run seed data separately, only on staging when `SEED_ON_START` is enabled.
4. Start the server and expose `/ready` returning HTTP 200. Render switches traffic to the new version while the previous version remains available (blue-green deployment).
5. Execute data migrations and build indexes separately in the background. Large indexes use `CREATE INDEX CONCURRENTLY` and are not built during startup.

## 7. Acceptance Criteria

- All four main API scenarios work according to their defined behavior.
- Project creation is transactional and supports idempotent requests.
- Project retrieval avoids N+1 queries, and task status transitions follow the defined lifecycle.
- Project deletion removes associated tasks within a transaction.
- Branch protection blocks merging unless `ci-ok` succeeds, including for administrators.
- Successful CI on `main` triggers staging deployment, and `/version` reports the expected commit SHA.
- CI uses temporary PostgreSQL without staging database access; schema migrations, data migrations, index creation and seed execution are separate steps.

Detailed testing strategy, coverage and mutation testing are documented in **ADR-0006**.
