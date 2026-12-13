// Core entry point: types, ports, pagination and idempotency rules.
// Implementations live in separate entry points and are chosen by the app:
//   @taskflow/task-store/postgres  — createPostgresStores({ db, transaction, conflictError })
//   @taskflow/task-store/memory    — createMemoryStores({ conflictError })
export type * from './contract.ts';
export { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, pageRequest, toPage } from './pagination.ts';
export { resolveStoredKey } from './idempotency.ts';
export type { StoredKey } from './idempotency.ts';
