# CI/CD evidence (lab 4)

Links to real runs. Filled in after the runs happened (see DEFENSE-task4.md).

| What                                                    | Link / result |
| ------------------------------------------------------- | ------------- |
| Green CI on the lab 4 PR                                | TODO          |
| Branch protection on `main` (screenshot)                | TODO          |
| Broken PR: CI red, merge blocked (`audit/ci-must-fail`) | TODO          |
| CD run after merge: staging `/version` = merge SHA      | TODO          |
| Staging URL                                             | TODO          |

## What the broken PR breaks (one commit per rule)

| Commit message (as written)              | Violation                           | Job that must fail     |
| ---------------------------------------- | ----------------------------------- | ---------------------- |
| `Added stuff`                            | not a Conventional Commit           | `conventional-commits` |
| `style: break formatting on purpose`     | unformatted `src/app.js`            | `style`                |
| `refactor: leave an unused variable`     | ESLint `no-unused-vars` (a warning) | `lint`                 |
| `build: copy a file that does not exist` | Dockerfile `COPY` of a missing path | `build`                |
| `fix: break the TODO -> DONE rule`       | business rule broken, tests red     | `test`                 |
