import "server-only";
import type { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { deleteObject } from "@/lib/storage";

export type CohortPurgeCounts = {
  sessions: number;
  modules: number;
  materials: number;
  assignments: number;
  submissions: number;
  assessments: number;
  questions: number;
  attempts: number;
  results: number;
  attendance: number;
  enrollments: number;
  invitations: number;
  applications: number;
};

/**
 * Removes everything a cohort owns when the cohort itself is deleted. Called only
 * after the action has refused while any certificate exists, so nothing that an
 * employer could still verify publicly is touched here.
 *
 * Shared modules (`cohortId: null`) are the programme syllabus and are never
 * deleted. Certificate rows are not touched either — the caller refuses first.
 * Private R2 objects behind application documents and material uploads are
 * removed last and best-effort: a storage hiccup must not resurrect a deleted
 * cohort, and the cron sweep catches a stranded object.
 */
export async function purgeCohortRecords(cohortId: ObjectId): Promise<CohortPurgeCounts> {
  const c = await collections();
  const hex = cohortId.toHexString();

  const [assessmentRows, applicationRows, materialRows] = await Promise.all([
    c.assessments.find({ cohortId }, { projection: { _id: 1 } }).toArray(),
    c.applications.find({ cohortId }, { projection: { olevel: 1, photo: 1 } }).toArray(),
    c.materials.find({ cohortId }, { projection: { uploadKey: 1 } }).toArray(),
  ]);
  const assessmentIds = assessmentRows.flatMap((row) => (row._id ? [row._id] : []));
  const documentKeys = [
    ...applicationRows.flatMap((row) => [row.olevel?.key, row.photo?.key]),
    ...materialRows.map((row) => row.uploadKey),
  ].filter((key): key is string => Boolean(key));

  const count = async (promise: Promise<{ deletedCount: number }>) => (await promise).deletedCount;

  const [
    sessions,
    modules,
    materials,
    assignments,
    submissions,
    assessments,
    questions,
    attempts,
    results,
    attendance,
    enrollments,
    invitations,
    applications,
  ] = await Promise.all([
    count(c.sessions.deleteMany({ cohortId })),
    count(c.modules.deleteMany({ cohortId })),
    count(c.materials.deleteMany({ cohortId })),
    count(c.assignments.deleteMany({ cohortId })),
    count(c.submissions.deleteMany({ cohortId })),
    count(c.assessments.deleteMany({ cohortId })),
    assessmentIds.length
      ? count(c.questions.deleteMany({ assessmentId: { $in: assessmentIds } }))
      : Promise.resolve(0),
    count(c.attempts.deleteMany({ cohortId })),
    count(c.results.deleteMany({ cohortId })),
    count(c.attendance.deleteMany({ cohortId })),
    count(c.enrollments.deleteMany({ cohortId })),
    count(c.invitations.deleteMany({ cohortId })),
    count(c.applications.deleteMany({ cohortId })),
  ]);

  // A per-cohort results-release override keyed by the now-dead id, and the two
  // counters that named their series after it.
  await Promise.all([
    c.settings.deleteMany({ key: `results:${hex}` }),
    c.counters.deleteMany({ _id: { $in: [`student:${hex}`, `application:${hex}`] } }),
  ]);

  if (documentKeys.length > 0) {
    await c.uploads.deleteMany({ key: { $in: documentKeys } });
    await Promise.all(documentKeys.map((key) => deleteObject(key).catch(() => undefined)));
  }

  return {
    sessions,
    modules,
    materials,
    assignments,
    submissions,
    assessments,
    questions,
    attempts,
    results,
    attendance,
    enrollments,
    invitations,
    applications,
  };
}
