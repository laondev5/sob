import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { notify } from "@/lib/notifications";
import type {
  AssignmentDoc,
  AssessmentDoc,
  ResultDoc,
  StudentDoc,
  SubmissionDoc,
} from "@/lib/db/types";

/**
 * Weighting for the overall record. Attendance is a small slice on purpose:
 * missing class is a real loss, but it should never be the reason a strong
 * candidate fails a paper.
 */
export const WEIGHTS = {
  firstAssessment: 20,
  secondAssessment: 20,
  finalExam: 40,
  assignmentAverage: 10,
  attendance: 10,
} as const;

export const PASS_PERCENT = 45;

export const GRADE_BANDS: Array<{ min: number; grade: string; award: string }> = [
  { min: 80, grade: "A", award: "Distinction" },
  { min: 70, grade: "B", award: "Upper Credit" },
  { min: 60, grade: "C", award: "Credit" },
  { min: 50, grade: "D", award: "Lower Credit" },
  { min: PASS_PERCENT, grade: "E", award: "Pass" },
  { min: 0, grade: "F", award: "Fail" },
];

export function gradeFor(percent: number) {
  return GRADE_BANDS.find((band) => percent >= band.min) ?? GRADE_BANDS[GRADE_BANDS.length - 1]!;
}

export type ResultBreakdown = {
  firstAssessment: number | null;
  secondAssessment: number | null;
  finalExam: number | null;
  assignmentAverage: number | null;
  attendancePercent: number | null;
};

/**
 * A component the student does not have scores zero rather than dropping out of
 * the average — quietly skipping a paper they never sat would hand them a full
 * mark for it.
 */
export function overallOf(parts: ResultBreakdown) {
  const total =
    (parts.firstAssessment ?? 0) * WEIGHTS.firstAssessment +
    (parts.secondAssessment ?? 0) * WEIGHTS.secondAssessment +
    (parts.finalExam ?? 0) * WEIGHTS.finalExam +
    (parts.assignmentAverage ?? 0) * WEIGHTS.assignmentAverage +
    (parts.attendancePercent ?? 0) * WEIGHTS.attendance;
  return Math.round(total / 100);
}

export type StudentResultView = {
  id: string;
  regId: string;
  parts: ResultBreakdown;
  overall: number;
  grade: string;
  award: string;
  passed: boolean;
  certificateEligible: boolean;
  publishedAt: Date;
};

export function toView(doc: ResultDoc): StudentResultView {
  return {
    id: String(doc._id),
    regId: doc.regId,
    parts: {
      firstAssessment: doc.firstAssessment ?? null,
      secondAssessment: doc.secondAssessment ?? null,
      finalExam: doc.finalExam ?? null,
      assignmentAverage: doc.assignmentAverage ?? null,
      attendancePercent: doc.attendancePercent ?? null,
    },
    overall: doc.overall,
    grade: doc.grade,
    award: gradeFor(doc.overall).award,
    passed: doc.passed,
    certificateEligible: doc.certificateEligible,
    publishedAt: doc.publishedAt ?? doc.computedAt,
  };
}

/** Only a released row is readable, and the query enforces it rather than the page. */
export async function studentResult(userId: string): Promise<StudentResultView | null> {
  const { results } = await collections();
  const doc = await results.findOne({ userId, published: true });
  return doc ? toView(doc) : null;
}

export type ComputeSummary = {
  computed: number;
  published: number;
  withheld: number;
  rows: Array<{ regId: string; overall: number; grade: string; passed: boolean }>;
};

/**
 * Recomputes every student's record from the graded work. Idempotent on
 * {cohortId, userId}, so a repeated tick leaves one row per student. Computing is
 * separate from releasing: `published` is set only once the cohort's publish date
 * has actually arrived, which is what keeps an early run from leaking marks.
 */
export async function computeCohortResults(
  cohortId: ObjectId,
  options: { publish?: boolean; now?: Date } = {},
): Promise<ComputeSummary> {
  const now = options.now ?? new Date();
  const { students, assessments, attempts, assignments, submissions, attendance, results } =
    await collections();

  const [cohortStudents, papers, assignmentRows] = await Promise.all([
    students.find({ cohortId, status: { $in: ["active", "graduated"] } }).toArray(),
    assessments.find({ cohortId }).toArray(),
    assignments.find({ cohortId }).toArray(),
  ]);

  const paperKind = new Map(
    papers.map((paper) => [String(paper._id), paper.kind] as [string, AssessmentDoc["kind"]]),
  );
  const assignmentMarks = new Map(
    assignmentRows.map((row) => [String(row._id), row.marks] as [string, number]),
  );

  const gate = await resultsPublicationGate(cohortId, now);
  const publish = Boolean(options.publish) && gate.reached;

  const summary: ComputeSummary = { computed: 0, published: 0, withheld: 0, rows: [] };

  for (const student of cohortStudents) {
    const [graded, marked, attended] = await Promise.all([
      attempts.find({ userId: student.userId, status: { $in: ["submitted", "graded"] } }).toArray(),
      submissions
        .find({ userId: student.userId, status: { $in: ["graded", "returned"] } })
        .toArray(),
      attendance.find({ cohortId, userId: student.userId }).toArray(),
    ]);

    const parts = breakdown(graded, marked, attended, paperKind, assignmentMarks);
    const overall = overallOf(parts);
    const band = gradeFor(overall);
    const passed = overall >= PASS_PERCENT;
    // A certificate needs the final paper to have actually been sat, not just a
    // weighted average propped up by attendance.
    const certificateEligible = passed && parts.finalExam !== null;

    const existing = await results.findOne({ cohortId, userId: student.userId });
    const doc: ResultDoc = {
      _id: existing?._id,
      cohortId,
      userId: student.userId,
      regId: student.regId,
      firstAssessment: parts.firstAssessment,
      secondAssessment: parts.secondAssessment,
      finalExam: parts.finalExam,
      assignmentAverage: parts.assignmentAverage,
      attendancePercent: parts.attendancePercent,
      overall,
      grade: band.grade,
      passed,
      certificateEligible,
      published: publish || Boolean(existing?.published),
      publishedAt: docPublishedAt(existing, publish, now),
      computedAt: now,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const wasPublished = Boolean(existing?.published);
    if (existing) {
      await results.updateOne({ _id: existing._id }, { $set: doc });
    } else {
      await results.insertOne(doc);
    }

    if (publish && !wasPublished) {
      await announceResult(student.userId, doc);
      summary.published += 1;
    }
    summary.computed += 1;
    if (!doc.published) summary.withheld += 1;
    summary.rows.push({ regId: student.regId, overall, grade: band.grade, passed });
  }

  return summary;
}

function breakdown(
  graded: Array<{ assessmentId: ObjectId; percent?: number | null }>,
  marked: Array<Pick<SubmissionDoc, "assignmentId" | "mark">>,
  attended: Array<{ status: string }>,
  paperKind: Map<string, AssessmentDoc["kind"]>,
  assignmentMarks: Map<string, number>,
): ResultBreakdown {
  const percentByKind = new Map<AssessmentDoc["kind"], number>();
  for (const attempt of graded) {
    const kind = paperKind.get(String(attempt.assessmentId));
    if (kind && attempt.percent != null) percentByKind.set(kind, attempt.percent);
  }

  const scored = marked
    .map((row) => {
      const max = assignmentMarks.get(String(row.assignmentId)) ?? 0;
      if (max <= 0 || row.mark == null) return null;
      return (row.mark / max) * 100;
    })
    .filter((value): value is number => value !== null);

  const present = attended.filter((row) => row.status === "present").length;
  const late = attended.filter((row) => row.status === "late").length;
  const recorded = present + late + attended.filter((row) => row.status === "absent").length;

  return {
    firstAssessment: percentByKind.get("quarter_1") ?? null,
    secondAssessment: percentByKind.get("quarter_2") ?? null,
    finalExam: percentByKind.get("final") ?? null,
    assignmentAverage: scored.length
      ? Math.round((scored.reduce((sum, value) => sum + value, 0) / scored.length) * 10) / 10
      : null,
    attendancePercent: recorded ? Math.round(((present + late * 0.5) / recorded) * 100) : null,
  };
}

/** A row that was already released keeps its original release moment. */
function docPublishedAt(existing: ResultDoc | null, publish: boolean, now: Date) {
  if (existing?.publishedAt) return existing.publishedAt;
  return publish ? now : null;
}

async function announceResult(userId: string, doc: ResultDoc) {
  await notify({
    userId,
    type: "result_published",
    title: `Your result is out: ${doc.grade} (${doc.overall}%)`,
    body: doc.passed
      ? "Your record is in the portal, and your certificate follows once it is issued."
      : "Your record is in the portal. Speak to your facilitator about a resit.",
    href: "/portal/results",
    dedupeKey: `result-published:${doc.cohortId.toHexString()}:${userId}`,
  });
}

export type PublicationGate = { reached: boolean; at: Date | null; label: string };

/**
 * The office sets one date per cohort. Until it passes a computed result exists in
 * the database but no student can read it — this is the check that stops "we ran
 * the job early" from leaking marks.
 */
export async function resultsPublicationGate(
  cohortId: ObjectId,
  now = new Date(),
): Promise<PublicationGate> {
  const { settings, assessments } = await collections();
  const doc = await settings.findOne({ key: `results:${cohortId.toHexString()}` });
  const explicit = (doc?.value as { publishAt?: string } | undefined)?.publishAt;
  if (explicit) {
    const at = new Date(explicit);
    if (!Number.isNaN(at.getTime())) {
      return { reached: now >= at, at, label: at.toDateString() };
    }
  }
  // Otherwise the cohort publishes when its latest paper's own release date arrives.
  const last = await assessments
    .find({ cohortId })
    .sort({ publishResultsAt: -1 })
    .limit(1)
    .next();
  if (!last) return { reached: false, at: null, label: "No assessment scheduled" };
  return {
    reached: now >= last.publishResultsAt,
    at: last.publishResultsAt,
    label: last.publishResultsAt.toDateString(),
  };
}

export async function setPublicationDate(cohortId: ObjectId, publishAt: Date | null) {
  const key = `results:${cohortId.toHexString()}`;
  const { settings } = await collections();
  await settings.updateOne(
    { key },
    {
      $set: {
        key,
        value: publishAt ? { publishAt: publishAt.toISOString() } : {},
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
}

export type CohortResultRow = {
  regId: string;
  userId: string;
  view: StudentResultView;
  published: boolean;
};

export async function cohortResults(cohortId: ObjectId): Promise<CohortResultRow[]> {
  const { results } = await collections();
  const rows = await results.find({ cohortId }).sort({ overall: -1 }).limit(500).toArray();
  return rows.map((row) => ({
    regId: row.regId,
    userId: row.userId,
    view: toView(row),
    published: row.published,
  }));
}

/** Aggregate shape for the admin grade distribution chart. */
export function distribution(rows: Array<{ overall: number }>) {
  const buckets = [0, 50, 60, 70, 80, 90];
  return buckets.map((from, index) => {
    const to = buckets[index + 1] ?? 101;
    return {
      band: `${from}–${Math.min(to, 100)}`,
      count: rows.filter((row) => row.overall >= from && row.overall < to).length,
    };
  });
}
