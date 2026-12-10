import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { nextSequence, renderId } from "@/lib/refs";
import type { ClassSessionDoc, CohortDoc, StudentDoc } from "@/lib/db/types";

/**
 * A registration number nobody is using. The counter alone is not enough: it
 * starts at 1 and any row that was written without going through it (a seed, a
 * restored backup) makes the rendered id collide with a unique index — which
 * surfaces as a 500 at activation, after the person has already chosen a
 * password. So the rendered value is checked against the students and the open
 * invitations, and the counter advances until it is free.
 */
export async function mintStudentRegId(cohort: CohortDoc): Promise<string> {
  const { students, invitations } = await collections();
  for (let attempt = 0; attempt < 25; attempt++) {
    const seq = await nextSequence(`student:${cohort._id!.toHexString()}`);
    const regId = renderId(cohort.idFormat || "SOB/{cohort}/{seq:3}", seq, {
      cohort: cohort.name,
      year: String(cohort.year),
    });
    const [student, invitation] = await Promise.all([
      students.findOne({ regId }, { projection: { _id: 1 } }),
      invitations.findOne({ regId, acceptedAt: null }, { projection: { _id: 1 } }),
    ]);
    if (!student && !invitation) return regId;
  }
  throw new Error("Could not mint an unused registration number");
}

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
