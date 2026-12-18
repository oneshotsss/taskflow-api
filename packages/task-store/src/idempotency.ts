import type { ConflictErrorFactory, CreateProjectResult, ProjectWithTasks } from './contract.ts';

export interface StoredKey {
  requestHash: string;
  responseBody: ProjectWithTasks | null;
}

/** Shared by every implementation: what to do when an Idempotency-Key was already stored. */
export const resolveStoredKey = (
  stored: StoredKey,
  requestHash: string,
  conflictError: ConflictErrorFactory
): CreateProjectResult => {
  if (stored.requestHash !== requestHash) {
    throw conflictError('Idempotency-Key was already used with a different request body');
  }
  if (!stored.responseBody) {
    // Unreachable with the single-transaction design, kept as a safety net.
    throw conflictError('A request with this Idempotency-Key is still in progress');
  }
  return { project: stored.responseBody, replayed: true };
};
