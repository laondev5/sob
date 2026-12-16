export type Paged<T> = {
  rows: T[];
  page: number;
  pages: number;
  total: number;
  pageSize: number;
};

/** Clamp a `?page=` value to a positive integer. */
export function pageOf(value: string | undefined): number {
  return Math.max(1, Math.trunc(Number(value ?? "1")) || 1);
}

/**
 * In-memory pagination for lists whose read is already bounded (a programme
 * only has nine months, a week only has so many classes). Growing collections
 * paginate in Mongo instead.
 */
export function paginate<T>(items: T[], page: number, pageSize: number): Paged<T> {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const safe = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  return {
    rows: items.slice((safe - 1) * pageSize, safe * pageSize),
    page: safe,
    pages,
    total,
    pageSize,
  };
}
