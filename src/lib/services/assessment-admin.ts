import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { AssessmentDoc, AssessmentQuestionDoc, ExamAttemptDoc } from "@/lib/db/types";

/**
 * Admin-side reads for a single paper. Kept apart from `services/assessments.ts`
 * because that module is the student path: it strips the correct option off every
 * row it returns. Nothing here is ever handed to a portal page — the answer key
 * stays inside this file and its admin callers.
 */

export type AssessmentAdminDetail = {
  assessment: AssessmentDoc;
  questionCount: number;
  totalMarks: number;
  attemptsStarted: number;
  attemptsSubmitted: number;
};

export async function findAssessment(id: string): Promise<AssessmentDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { assessments } = await collections();
  return assessments.findOne({ _id: new ObjectId(id) });
}

export async function assessmentAdminDetail(id: string): Promise<AssessmentAdminDetail | null> {
  const assessment = await findAssessment(id);
  if (!assessment?._id) return null;
  const { questions, attempts } = await collections();
  const [bank, started, submitted] = await Promise.all([
    questions.find({ assessmentId: assessment._id }, { projection: { marks: 1 } }).toArray(),
    attempts.countDocuments({ assessmentId: assessment._id }),
    attempts.countDocuments({ assessmentId: assessment._id, status: { $ne: "in_progress" } }),
  ]);
  return {
    assessment,
    questionCount: bank.length,
    totalMarks: bank.reduce((sum, row) => sum + row.marks, 0),
    attemptsStarted: started,
    attemptsSubmitted: submitted,
  };
}

/** Every attempt for one paper, with the name attached in one `$in` batch — no per-row lookup. */
export async function attemptsWithNames(assessmentId: string) {
  if (!ObjectId.isValid(assessmentId)) return [];
  const oid = new ObjectId(assessmentId);
  const { attempts, enrollments, students } = await collections();
  const rows: ExamAttemptDoc[] = await attempts
    .find({ assessmentId: oid })
    .sort({ percent: -1, submittedAt: -1 })
    .limit(200)
    .toArray();

  const userIds = [...new Set(rows.map((row) => row.userId))];
  const [enrolled, studentRows] =
    userIds.length === 0
      ? [[], []]
      : await Promise.all([
          enrollments
            .find({ userId: { $in: userIds } })
            .project<{ userId: string; name: string; email: string }>({ _id: 0, userId: 1, name: 1, email: 1 })
            .toArray(),
          students.find({ userId: { $in: userIds } }).project<{ userId: string; fullName: string; regId: string }>({
            _id: 0,
            userId: 1,
            fullName: 1,
            regId: 1,
          }).toArray(),
        ]);

  const nameByUser = new Map<string, { name: string; email: string; regId: string }>();
  for (const row of studentRows) {
    nameByUser.set(row.userId, { name: row.fullName, email: "", regId: row.regId });
  }
  for (const row of enrolled) {
    const prior = nameByUser.get(row.userId);
    nameByUser.set(row.userId, {
      name: prior?.name || row.name,
      email: row.email || prior?.email || "",
      regId: prior?.regId || row.userId,
    });
  }

  return rows.map((row) => {
    const who = nameByUser.get(row.userId);
    return {
      id: String(row._id),
      userId: row.userId,
      regId: row.regId || who?.regId || "—",
      name: who?.name || row.regId || row.userId,
      email: who?.email || "",
      startedAt: row.startedAt,
      submittedAt: row.submittedAt ?? null,
      answered: row.answers.length,
      marks: row.marks ?? null,
      maxMarks: row.maxMarks ?? null,
      percent: row.percent ?? null,
      status: row.status,
      /** Derived, not stored: an attempt with no submission timestamp whose deadline had passed was closed by the clock. */
      autoClosed: row.status !== "in_progress" && row.submittedAt == null,
    };
  });
}

/** Question count and marks for many papers at once — one grouped read, never N queries. */
export async function bankTotals(assessmentIds: ObjectId[]) {
  if (assessmentIds.length === 0) return new Map<string, { questions: number; marks: number }>();
  const { questions } = await collections();
  const rows = await questions
    .aggregate([
      { $match: { assessmentId: { $in: assessmentIds } } },
      { $group: { _id: "$assessmentId", questions: { $sum: 1 }, marks: { $sum: "$marks" } } },
    ])
    .toArray();
  return new Map(rows.map((row) => [String(row._id), { questions: Number(row.questions), marks: Number(row.marks) }]));
}

export async function attemptsStartedBy(assessmentIds: ObjectId[]) {
  if (assessmentIds.length === 0) return new Map<string, number>();
  const { attempts } = await collections();
  const rows = await attempts
    .aggregate([
      { $match: { assessmentId: { $in: assessmentIds } } },
      { $group: { _id: "$assessmentId", started: { $sum: 1 } } },
    ])
    .toArray();
  return new Map(rows.map((row) => [String(row._id), Number(row.started)]));
}

/** The full bank for the editor. Admin-only: rows carry `answer`. */
export async function bankForEditor(assessmentId: string): Promise<AssessmentQuestionDoc[]> {
  if (!ObjectId.isValid(assessmentId)) return [];
  const { questions } = await collections();
  return questions.find({ assessmentId: new ObjectId(assessmentId) }).sort({ position: 1 }).limit(200).toArray();
}
