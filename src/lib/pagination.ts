export const DEFAULT_ITEMS_LIMIT = 25;
export const DEFAULT_SEARCH_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;

/** Clamps a page size to 1–100, falling back to the default when unset/invalid. */
export function clampLimit(
  limit: number | undefined | null,
  fallback: number = DEFAULT_ITEMS_LIMIT
): number {
  if (limit === undefined || limit === null || !Number.isFinite(limit)) {
    return fallback;
  }
  return Math.min(MAX_PAGE_LIMIT, Math.max(1, Math.trunc(limit)));
}

/** Normalizes an offset to an integer >= 0 (0/undefined/invalid all become 0). */
export function normalizeOffset(offset: number | undefined | null): number {
  if (offset === undefined || offset === null || !Number.isFinite(offset)) {
    return 0;
  }
  return Math.max(0, Math.trunc(offset));
}

export interface PaginationMeta {
  total: number;
  limit: number;
  offset: number;
}
