import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { CohortDoc } from "@/lib/db/types";
import { plural } from "@/lib/utils";

/**
 * Admin-side cohort reads. The public/portal side of cohorts lives in
 * `programme.ts` and `students.ts`; this file only holds what the admin pages
 * need to scope a query, so the two never drift on which cohort is "current".
 *
 * The bottom half feeds `/admin/cohorts` specifically: the same counts are what
 * make a delete decision safe, so they are computed once per collection rather than
 * once per cohort per screen.
 */

/**
 * Operational cohort list — the pickers on timetable, students, assessments, results
 * and certificates. Archived cohorts are deliberately absent: archiving exists to take
 * a finished intake out of these lists while keeping every record readable by its own
 * link. `{ archivedAt: null }` also matches rows written before the field existed.
 */
export async function listCohorts(limit = 20): Promise<CohortDoc[]> {
  const { cohorts } = await collections();
  return cohorts.find({ archivedAt: null }).sort({ year: -1 }).limit(limit).toArray();
}

/**
 * Resolves the `?cohort=` parameter. An unknown or malformed id falls back to
 * the current cohort rather than erroring, because the filter chips are links
 * someone may have bookmarked from a previous cohort. An explicit id is honoured
 * even when the cohort is archived — that is how an archived intake's records stay
 * reachable — but the fallback never lands on one.
 */
export async function resolveCohortId(id?: string | null): Promise<ObjectId | null> {
  if (id && ObjectId.isValid(id)) return new ObjectId(id);
  const { cohorts } = await collections();
  const current = await cohorts
    .find({ status: { $in: ["open", "active"] }, archivedAt: null })
    .sort({ year: -1 })
    .limit(1)
    .next();
  if (current?._id) return current._id;
  const newest = await cohorts.find({ archivedAt: null }).sort({ year: -1 }).limit(1).next();
  return newest?._id ?? null;
}

/** Id → document, for rendering a cohort name beside a stored id. */
export async function cohortNames(): Promise<Map<string, string>> {
  const rows = await listCohorts(50);
  return new Map(rows.map((row) => [String(row._id), row.name]));
}

/** Id → document, for an action that must check the stored row before writing. */
export async function cohortDoc(id: string): Promise<CohortDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { cohorts } = await collections();
  return cohorts.findOne({ _id: new ObjectId(id) });
}

/** The cohort already claiming a year, if any — so a form can name the rival instead of tripping `uniq_year`. */
export async function cohortForYear(year: number, exceptId?: string): Promise<CohortDoc | null> {
  const { cohorts } = await collections();
  const filter: Record<string, unknown> = { year };
  if (exceptId && ObjectId.isValid(exceptId)) filter._id = { $ne: new ObjectId(exceptId) };
  return cohorts.findOne(filter);
}

/** Collections whose rows would be orphaned — and silently stranded — by a cohort delete. */
const DEPENDENCIES = [
  { key: "students", one: "student" },
  { key: "enrollments", one: "enrolment" },
  { key: "applications", one: "application" },
  { key: "invitations", one: "invitation" },
  { key: "sessions", one: "class session" },
  { key: "modules", one: "module" },
  { key: "assignments", one: "assignment" },
  { key: "assessments", one: "assessment" },
  { key: "results", one: "result" },
  { key: "certificates", one: "certificate" },
] as const satisfies ReadonlyArray<{ key: keyof ReturnType<typeof dependents>; one: string }>;

/** Only here so a renamed collection key fails at compile time rather than at delete time. */
function dependents(c: Awaited<ReturnType<typeof collections>>) {
  return {
    students: c.students,
    enrollments: c.enrollments,
    applications: c.applications,
    invitations: c.invitations,
    sessions: c.sessions,
    modules: c.modules,
    assignments: c.assignments,
    assessments: c.assessments,
    results: c.results,
    certificates: c.certificates,
  };
}

export type CohortCounts = Record<(typeof DEPENDENCIES)[number]["key"], number>;

export type CohortView = {
  id: string;
  name: string;
  year: number;
  status: CohortDoc["status"];
  /** ISO instants; the screens print them with `formatWat`, which reads as the Lagos day. */
  startsAt: string;
  endsAt: string;
  regOpenAt: string;
  regCloseAt: string;
  idFormat: string;
  certSerialFormat: string;
  createdAt: string;
  /** When the cohort was archived, or null while it is live. */
  archivedAt: string | null;
  counts: CohortCounts;
  /** Where the application window sits, decided the same way `registrationState()` decides it. */
  window: "archived" | "never_opens" | "not_started" | "open" | "closed";
};

function zeroCounts(): CohortCounts {
  return Object.fromEntries(DEPENDENCIES.map(({ key }) => [key, 0])) as CohortCounts;
}

async function countsByCohort(): Promise<Map<string, CohortCounts>> {
  const targets = dependents(await collections());
  const entries = await Promise.all(
    DEPENDENCIES.map(async ({ key }) => {
      // The shared syllabus is stored with `cohortId: null`, which belongs to no cohort
      // and must not block one from being deleted.
      const rows = await targets[key]
        .aggregate<{ _id: unknown; n: number }>([
          { $match: { cohortId: { $type: "objectId" } } },
          { $group: { _id: "$cohortId", n: { $sum: 1 } } },
        ])
        .toArray();
      return [key, rows] as const;
    }),
  );

  const map = new Map<string, CohortCounts>();
  for (const [key, rows] of entries) {
    for (const row of rows) {
      const id = String(row._id);
      const current = map.get(id) ?? zeroCounts();
      current[key] = row.n;
      map.set(id, current);
    }
  }
  return map;
}

function windowOf(cohort: CohortDoc, now: Date): CohortView["window"] {
  // An archived cohort is out of every public and operational query regardless of
  // its status, and saying "window closed" would imply the dates still mean something.
  if (cohort.archivedAt) return "archived";
  // A draft never reaches the public form, a completed cohort is not in
  // `registrationState()`'s query, and for the two live statuses the dates decide.
  if (cohort.status === "draft") return "never_opens";
  if (cohort.status === "completed") return "closed";
  if (cohort.regCloseAt.getTime() <= now.getTime()) return "closed";
  if (cohort.regOpenAt.getTime() > now.getTime()) return "not_started";
  return "open";
}

function viewOf(cohort: CohortDoc, counts: CohortCounts, now: Date): CohortView {
  return {
    id: String(cohort._id),
    name: cohort.name,
    year: cohort.year,
    status: cohort.status,
    startsAt: cohort.startsAt.toISOString(),
    endsAt: cohort.endsAt.toISOString(),
    regOpenAt: cohort.regOpenAt.toISOString(),
    regCloseAt: cohort.regCloseAt.toISOString(),
    idFormat: cohort.idFormat,
    certSerialFormat: cohort.certSerialFormat ?? "",
    createdAt: cohort.createdAt.toISOString(),
    archivedAt: cohort.archivedAt ? cohort.archivedAt.toISOString() : null,
    counts,
    window: windowOf(cohort, now),
  };
}

/**
 * Every cohort, archived included — this feeds `/admin/cohorts` itself, which is the one
 * screen where an archived cohort must still be visible so it can be restored. Pickers
 * use `listCohorts`, which leaves them out.
 */
export async function listCohortViews(): Promise<CohortView[]> {
  const { cohorts } = await collections();
  const [docs, counts] = await Promise.all([
    cohorts.find({}).sort({ year: -1, createdAt: -1 }).toArray(),
    countsByCohort(),
  ]);
  const now = new Date();
  return docs.map((doc) => viewOf(doc, counts.get(String(doc._id)) ?? zeroCounts(), now));
}

export async function cohortView(id: string): Promise<CohortView | null> {
  const doc = await cohortDoc(id);
  if (!doc) return null;
  const counts = await countsByCohort();
  return viewOf(doc, counts.get(String(doc._id)) ?? zeroCounts(), new Date());
}

/** Counts for one cohort — what the delete guard and the id-template lock both check. */
export async function countsForCohort(cohortId: ObjectId): Promise<CohortCounts> {
  const counts = await countsByCohort();
  return counts.get(String(cohortId)) ?? zeroCounts();
}

/** What a delete would strand, as sentences. Empty means deleting is safe. */
export function blockersOf(counts: CohortCounts): string[] {
  return DEPENDENCIES.filter(({ key }) => counts[key] > 0).map(({ key, one }) =>
    plural(counts[key], one),
  );
}

export type UnassignedStudent = {
  userId: string;
  fullName: string;
  email: string;
  regId: string;
  admittedAt: string;
};

/**
 * Students kept when their cohort was deleted. They still have an account and a
 * registration number but no cohort, so the portal says "not assigned yet" and
 * nothing marks them. The cohort detail page offers to place them on that cohort.
 */
export async function unassignedStudents(limit = 50): Promise<UnassignedStudent[]> {
  const { students } = await collections();
  const rows = await students.find({ cohortId: null }).sort({ admittedAt: 1 }).limit(limit).toArray();
  return rows.map((row) => ({
    userId: row.userId,
    fullName: row.fullName,
    email: row.email,
    regId: row.regId,
    admittedAt: row.admittedAt.toISOString(),
  }));
}
