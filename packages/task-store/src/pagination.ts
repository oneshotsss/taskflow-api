import type { Page, PageRequest } from './contract.ts';

/** Page size when the client does not ask for one. */
export const DEFAULT_PAGE_LIMIT = 50;
/** Hard cap: no request can make the service load a whole table again. */
export const MAX_PAGE_LIMIT = 200;

/** Fills defaults and clamps. Validation of raw user input is the caller's job. */
export const pageRequest = (input: Partial<PageRequest> = {}): PageRequest => ({
  limit: Math.min(Math.max(1, input.limit ?? DEFAULT_PAGE_LIMIT), MAX_PAGE_LIMIT),
  after: Math.max(0, input.after ?? 0),
});

/**
 * Implementations fetch `limit + 1` rows; the extra row only tells whether a
 * next page exists and is not returned.
 */
export const toPage = <T extends { id: number }>(rows: T[], limit: number): Page<T> => {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return { items, nextAfter: rows.length > limit && last ? last.id : null };
};
