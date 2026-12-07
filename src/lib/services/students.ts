import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { ClassSessionDoc, CohortDoc, StudentDoc } from "@/lib/db/types";

export async function findStudentByUserId(userId: string): Promise<StudentDoc | null> {
  const { students } = await collections();
  return students.findOne({ userId });
}

export async function findCohortById(cohortId: ObjectId | null): Promise<CohortDoc | null> {
  if (!cohortId) return null;
  const { cohorts } = await collections();
  return cohorts.findOne({ _id: cohortId });
}

export async function upcomingClasses(
  cohortId: ObjectId,
  now = new Date(),
  limit = 5,
): Promise<ClassSessionDoc[]> {
  const { sessions } = await collections();
  return sessions
    .find({ cohortId, status: { $in: ["scheduled", "live"] }, startsAt: { $gte: now } })
    .sort({ startsAt: 1 })
    .limit(limit)
    .toArray();
}

/** Every published class for a cohort, oldest first — past and future. */
export async function cohortClasses(
  cohortId: ObjectId,
  limit = 60,
): Promise<ClassSessionDoc[]> {
  const { sessions } = await collections();
  return sessions.find({ cohortId }).sort({ startsAt: 1 }).limit(limit).toArray();
}

export type StudentScope = {
  student: StudentDoc;
  cohort: CohortDoc | null;
  cohortId: ObjectId;
};

/**
 * The pair every portal page needs. A student row can legitimately be missing for
 * a few hours after admission, before they activate, so callers get `null` and
 * decide how to say so rather than being redirected into a loop.
 */
export async function studentScope(userId: string): Promise<StudentScope | null> {
  const student = await findStudentByUserId(userId);
  if (!student?.cohortId) return null;
  const cohort = await findCohortById(student.cohortId);
  return { student, cohort, cohortId: student.cohortId };
}
