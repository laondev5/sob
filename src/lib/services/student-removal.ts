import "server-only";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db/client";
import { collections } from "@/lib/db/collections";
import type { StudentDoc } from "@/lib/db/types";

export type RemovedStudentRecords = {
  attendance: number;
  submissions: number;
  attempts: number;
  results: number;
};

/**
 * Deletes every row a student owns and the sign-in account itself, leaving the
 * admission application in place (it is the record they were admitted on) with
 * its link to the account cleared. One implementation for two callers — the
 * single-student delete and a cohort delete that takes its students with it —
 * so the two cannot drift on what "removed" means.
 */
export async function removeStudentAccount(student: StudentDoc): Promise<RemovedStudentRecords> {
  const {
    attendance,
    submissions,
    attempts,
    results,
    enrollments,
    notifications,
    invitations,
    applications,
    students,
    users,
  } = await collections();
  const userId = student.userId;

  const [nAttendance, nSubmissions, nAttempts, nResults] = await Promise.all([
    attendance.countDocuments({ userId }),
    submissions.countDocuments({ userId }),
    attempts.countDocuments({ userId }),
    results.countDocuments({ userId }),
  ]);

  await Promise.all([
    attendance.deleteMany({ userId }),
    submissions.deleteMany({ userId }),
    attempts.deleteMany({ userId }),
    results.deleteMany({ userId }),
    enrollments.deleteMany({ userId }),
    notifications.deleteMany({ userId }),
    invitations.deleteMany({ email: student.email }),
  ]);
  await applications.updateMany(
    { studentUserId: userId },
    { $set: { studentUserId: null, updatedAt: new Date() } },
  );
  await students.deleteOne({ userId });

  /* A deleted student who can still log in is a data-retention problem. Better
     Auth's session/account tables are not part of the typed collections, so they
     are reached directly; `userId` may be stored as a string or an ObjectId. */
  const oid = ObjectId.isValid(userId) ? new ObjectId(userId) : null;
  const match = oid ? { $or: [{ userId }, { userId: oid }] } : { userId };
  const db = await getDb();
  await Promise.all([
    db.collection("session").deleteMany(match),
    db.collection("account").deleteMany(match),
    users.deleteOne(oid ? { _id: oid } : { id: userId }),
  ]);

  return { attendance: nAttendance, submissions: nSubmissions, attempts: nAttempts, results: nResults };
}
