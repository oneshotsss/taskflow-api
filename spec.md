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

Сервісом користуються 8 розробників, які паралельно працюють із кількома проєктами. Найчастіше вони відкривають проєкти, переглядають задачі та змінюють їхні статуси. Створення задач відбувається рідше, а нові проєкти створюються приблизно раз на тиждень.

Для моделювання типового навантаження використовується такий розподіл запитів:

- `GET /projects/:id` — 50%;
- `GET /tasks` — 20%;
- `PATCH /tasks/:id/status` — 15%;
- `POST /tasks` — 14%;
- `GET /projects` — 0,9%;
- `POST /projects` — 0,1%.

Ваги визначені за очікуваною частотою дій команди: перегляд і робота з наявними задачами переважають над їх створенням, а створення проєктів є рідкісною операцією. Тому на нього виділено лише 0,1%, а не 10%. Зміна статусу виконується для унікальних задач, які мають стан `TODO`, і переводить їх лише в `IN_PROGRESS`, щоб не порушувати дозволений перехід станів.
Для тестування створюється набір із 2000 проєктів, кожен із яких містить 50 задач — загалом 100 000 задач. Навантаження імітується 10 одночасними клієнтами у трьох прогонах тривалістю 10 секунд кожен. Цільовий показник — p95 менше 100 мс для кожного типу запиту. Списки проєктів і задач повертаються сторінками по 50 записів із використанням keyset-пагінації через параметр `?after=<id>`.

## 6. CI/CD

CI перевіряє код перед мерджем: запускає тести, перевіряє форматування, ESLint, Conventional Commits і збирає Docker-образ зі smoke-тестом. Якщо хоча б одна перевірка падає, `ci-ok` не проходить і GitHub не дає злити зміни в main, навіть адміну. Коли CI успішно проходить на main, запускається CD, який через Render deploy hook починає деплой на staging. Після цього він перевіряє, чи на staging дійсно запустився потрібний коміт, і робить перевірку через `/ready`. При запуску спочатку перевіряється доступність бази даних, потім виконуються основні schema-міграції, а seed запускається окремо, якщо це дозволено налаштуваннями. Після цього стартує сервер, а data-міграції та створення індексів виконуються окремо у фоні, щоб не затримувати запуск.

## 7. Acceptance Criteria

- All four main API scenarios work according to their defined behavior.
- Project creation is transactional and supports idempotent requests.
- Project retrieval avoids N+1 queries, and task status transitions follow the defined lifecycle.
- Project deletion removes associated tasks within a transaction.
- Branch protection blocks merging unless `ci-ok` succeeds, including for administrators.
- Successful CI on `main` triggers staging deployment, and `/version` reports the expected commit SHA.
- CI uses temporary PostgreSQL without staging database access; schema migrations, data migrations, index creation and seed execution are separate steps.

Detailed testing strategy, coverage and mutation testing are documented in **ADR-0006**.
