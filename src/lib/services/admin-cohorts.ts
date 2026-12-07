import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { CohortDoc } from "@/lib/db/types";

/**
 * Admin-side cohort reads. The public/portal side of cohorts lives in
 * `programme.ts` and `students.ts`; this file only holds what the admin pages
 * need to scope a query, so the two never drift on which cohort is "current".
 */

export async function listCohorts(limit = 20): Promise<CohortDoc[]> {
  const { cohorts } = await collections();
  return cohorts.find({}).sort({ year: -1 }).limit(limit).toArray();
}

/**
 * Resolves the `?cohort=` parameter. An unknown or malformed id falls back to
 * the current cohort rather than erroring, because the filter chips are links
 * someone may have bookmarked from a previous cohort.
 */
export async function resolveCohortId(id?: string | null): Promise<ObjectId | null> {
  if (id && ObjectId.isValid(id)) return new ObjectId(id);
  const { cohorts } = await collections();
  const current = await cohorts
    .find({ status: { $in: ["open", "active"] } })
    .sort({ year: -1 })
    .limit(1)
    .next();
  if (current?._id) return current._id;
  const newest = await cohorts.find({}).sort({ year: -1 }).limit(1).next();
  return newest?._id ?? null;
}

/** Id → document, for rendering a cohort name beside a stored id. */
export async function cohortNames(): Promise<Map<string, string>> {
  const rows = await listCohorts(50);
  return new Map(rows.map((row) => [String(row._id), row.name]));
}
