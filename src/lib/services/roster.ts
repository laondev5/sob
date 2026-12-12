import "server-only";
import { ObjectId, type Document } from "mongodb";
import { collections } from "@/lib/db/collections";
import { studentAttendance, type AttendanceSummary } from "./attendance";
import { findCohortById } from "./students";
import { toView as resultToView, type StudentResultView } from "./results";
import type { ApplicationDoc, CohortDoc, ResultDoc, StudentDoc } from "@/lib/db/types";

/**
 * Admin-side reads for the cohort roster and one student's whole record.
 *
 * `/admin/students` is the page an administrator opens when a student writes in,
 * so it has to answer "who is this person and where are they up to" without a
 * query per row. Everything here is batched: one aggregation for the counts, one
 * paged find for the rows, then one lookup per related collection keyed by the
 * userIds already on the page. No N+1.
 */

export type RosterStatus = StudentDoc["status"] | "invited" | "all";

/** Admitted but never activated: a live invitation with no student row behind it. */
export type InvitedRow = {
  id: string;
  email: string;
  name: string;
  regId: string;
  invitedAt: Date;
  expiresAt: Date;
};

export type RosterRow = {
  userId: string;
  regId: string;
  fullName: string;
  email: string;
  status: StudentDoc["status"];
  cohortId: string;
  cohortName: string;
  admittedAt: Date;
  /** Present/late marks against the classes this cohort has actually held. */
  attendancePercent: number | null;
  applicationRef: string | null;
};

export type RosterCounts = {
  active: number;
  graduated: number;
  withdrawn: number;
  suspended: number;
  /** Students whose `regId` is missing or blank — a data fault, not a status. */
  withRegId: number;
  invited: number;
  total: number;
};

export type RosterResult = {
  rows: RosterRow[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  counts: RosterCounts;
  invited: InvitedRow[];
};

const STATUSES: readonly string[] = ["active", "graduated", "withdrawn", "suspended"];

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The roster page. `status: "invited"` returns no student rows on purpose —
 * an invitation has no userId yet, so those people render in their own panel
 * rather than pretending to be enrolled students.
 */
export async function listRoster(input: {
  cohortId: ObjectId | null;
  q?: string;
  status?: RosterStatus;
  page?: number;
  pageSize?: number;
}): Promise<RosterResult> {
  const { students, cohorts, invitations, applications, attendance } = await collections();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, input.pageSize ?? 20));
  const status = input.status ?? "all";
  const q = input.q?.trim() ?? "";

  const filter: Document = {};
  if (input.cohortId) filter.cohortId = input.cohortId;
  if (status !== "all" && status !== "invited") filter.status = status;
  if (q) filter.$or = [{ fullName: new RegExp(escapeRegex(q), "i") }, { email: new RegExp(escapeRegex(q), "i") }, { regId: new RegExp(escapeRegex(q), "i") }];

  // One pass over the (cohort, status) index gives every tile its real number,
  // including the numbers for the filters the reader did not pick.
  const countPipeline: Document[] = [
    Object.keys(filter).length ? { $match: filter } : { $match: {} },
    {
      $group: {
        _id: "$status",
        n: { $sum: 1 },
        withRegId: {
          $sum: {
            $cond: [
              { $gt: [{ $strLenCP: { $ifNull: ["$regId", ""] } }, 2] },
              1,
              0,
            ],
          },
        },
      },
    },
  ];

  const openInvitations: Document = input.cohortId
    ? { cohortId: input.cohortId, acceptedAt: null }
    : { acceptedAt: null };

  const [paged, countRows, total, invitationRows, cohortList] = await Promise.all([
    status === "invited"
      ? Promise.resolve([] as StudentDoc[])
      : students.find(filter).sort({ admittedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    students.aggregate(countPipeline).toArray(),
    status === "invited" ? Promise.resolve(0) : students.countDocuments(filter),
    invitations.find(openInvitations).sort({ createdAt: -1 }).limit(50).toArray(),
    cohorts.find({}, { projection: { name: 1, year: 1 } }).sort({ year: -1 }).limit(30).toArray(),
  ]);

  const counts: RosterCounts = {
    active: 0,
    graduated: 0,
    withdrawn: 0,
    suspended: 0,
    withRegId: 0,
    invited: invitationRows.length,
    total: 0,
  };
  for (const row of countRows) {
    const key = String(row._id ?? "");
    const n = Number(row.n ?? 0);
    counts.total += n;
    if (STATUSES.includes(key)) counts[key as StudentDoc["status"]] = n;
    counts.withRegId += Number(row.withRegId ?? 0);
  }

  const cohortNames = new Map(cohortList.map((row) => [String(row._id), row.name]));
  const userIds = paged.map((row) => row.userId);

  /* Two more batched reads finish the row: who has an application on file, and how
     much of the timetable is marked in their favour. `heldRows` counts attendance
     rows per student — a class nobody was marked for still happened, but there is
     no honest denominator until the cron job settles it, so a student with no rows
     at all gets `null` rather than a fabricated 0%. */
  const [appRows, creditRows, heldRows] = await Promise.all([
    userIds.length
      ? applications
          .find(
            { studentUserId: { $in: userIds }, ...(input.cohortId ? { cohortId: input.cohortId } : {}) },
            { projection: { ref: 1, studentUserId: 1 } },
          )
          .toArray()
      : Promise.resolve([] as Pick<ApplicationDoc, "ref" | "studentUserId">[]),
    userIds.length
      ? attendance
          .find(
            { userId: { $in: userIds }, status: { $in: ["present", "late"] } },
            { projection: { userId: 1 } },
          )
          .toArray()
      : Promise.resolve([] as { userId: string }[]),
    userIds.length
      ? attendance
          .aggregate([{ $match: { userId: { $in: userIds } } }, { $group: { _id: "$userId", n: { $sum: 1 } } }])
          .toArray()
      : Promise.resolve([] as { _id: string; n: number }[]),
  ]);

  const heldByUser = new Map(heldRows.map((row) => [String(row._id), Number(row.n ?? 0)]));

  const credited = new Map<string, number>();
  for (const row of creditRows) {
    credited.set(row.userId, (credited.get(row.userId) ?? 0) + 1);
  }

  const refs = new Map<string, string>();
  for (const row of appRows) {
    if (row.studentUserId) refs.set(row.studentUserId, row.ref);
  }

  const rows: RosterRow[] = paged.map((student) => {
    const cohortKey = student.cohortId ? String(student.cohortId) : "";
    const attended = credited.get(student.userId) ?? 0;
    const held = heldByUser.get(student.userId) ?? 0;
    return {
      userId: student.userId,
      regId: student.regId || "",
      fullName: student.fullName,
      email: student.email,
      status: student.status,
      cohortId: cohortKey,
      cohortName: cohortNames.get(cohortKey) ?? "Unassigned cohort",
      admittedAt: student.admittedAt,
      attendancePercent: held === 0 ? null : Math.min(100, Math.round((attended / held) * 100)),
      applicationRef: refs.get(student.userId) ?? null,
    };
  });

  const invited: InvitedRow[] = invitationRows.map((row) => ({
    id: String(row._id),
    email: row.email,
    name: row.name,
    regId: row.regId,
    invitedAt: row.createdAt,
    expiresAt: row.expiresAt,
  }));

  return {
    rows,
    total,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    counts,
    invited,
  };
}

/* ── One student, everything about them ─────────────────────────────────── */

export type StudentSubmissionRow = {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  status: "submitted" | "late" | "graded" | "returned";
  submittedAt: Date;
  wordCount: number;
  mark: number | null;
  feedback: string | null;
};

export type StudentAttemptRow = {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  kind: string;
  status: "in_progress" | "submitted" | "graded";
  startedAt: Date;
  submittedAt: Date | null;
  percent: number | null;
  marks: number | null;
  maxMarks: number | null;
};

export type StudentCertificateRow = {
  id: string;
  serial: string;
  verifyHref: string;
  issuedAt: Date;
  status: "issued" | "revoked";
  award: string | null;
};

export type StudentDocumentRow = {
  key: string;
  filename: string;
  mime: string;
  bytes: number;
  uploadedAt: Date;
};

export type StudentRecord = {
  student: StudentDoc;
  userId: string;
  cohort: CohortDoc | null;
  attendance: AttendanceSummary;
  submissions: StudentSubmissionRow[];
  attempts: StudentAttemptRow[];
  result: StudentResultView | null;
  certificate: StudentCertificateRow | null;
  application: {
    id: string;
    ref: string;
    status: string;
    submittedAt: Date;
    decidedAt: Date | null;
    /** The passport and O'Level certificate the admission was decided on. */
    olevel: StudentDocumentRow;
    photo: StudentDocumentRow;
  } | null;
  /** An outstanding activation link, when the account exists but was never finished. */
  invitation: { id: string; email: string; regId: string; expiresAt: Date; acceptedAt: Date | null } | null;
};

/**
 * The whole file for one student, grouped the way an administrator reads it.
 * `userId` is a Better Auth id — an opaque string, deliberately not treated as an
 * ObjectId anywhere in this module — and every lookup rides a unique `{ userId }`
 * index, so a guessed id cannot walk into another cohort's records.
 */
export async function studentRecord(userId: string): Promise<StudentRecord | null> {
  const trimmed = userId?.trim() ?? "";
  if (trimmed.length < 4 || trimmed.length > 40) return null;

  const {
    students,
    applications,
    submissions,
    assignments,
    attempts,
    assessments,
    results,
    certificates,
    invitations,
  } = await collections();

  const student = await students.findOne({ userId: trimmed });
  if (!student) return null;

  const [cohort, app, submissionRows, attemptRows, resultRow, certificate, invitation] = await Promise.all([
    findCohortById(student.cohortId ?? null),
    applications.findOne(
      { studentUserId: trimmed },
      { projection: { ref: 1, status: 1, submittedAt: 1, decidedAt: 1, olevel: 1, photo: 1 } },
    ),
    submissions.find({ userId: trimmed }).sort({ submittedAt: -1 }).limit(30).toArray(),
    attempts.find({ userId: trimmed }).sort({ startedAt: -1 }).limit(20).toArray(),
    results.findOne({ userId: trimmed }),
    certificates.findOne({ userId: trimmed }),
    invitations.findOne({ email: student.email }, { sort: { createdAt: -1 } }),
  ]);

  // Titles for the two grids, resolved in one batch each rather than per row.
  const assignmentIds = uniqueOids(submissionRows.map((row) => row.assignmentId));
  const assessmentIds = uniqueOids(attemptRows.map((row) => row.assessmentId));
  const [assignmentTitles, paperTitles] = await Promise.all([
    assignmentIds.length
      ? assignments.find({ _id: { $in: assignmentIds } }, { projection: { title: 1 } }).toArray()
      : Promise.resolve([] as { _id?: ObjectId; title: string }[]),
    assessmentIds.length
      ? assessments
          .find({ _id: { $in: assessmentIds } }, { projection: { title: 1, kind: 1 } })
          .toArray()
      : Promise.resolve([] as { _id?: ObjectId; title: string; kind: string }[]),
  ]);

  const assignmentNames = new Map(assignmentTitles.map((row) => [String(row._id), row.title]));
  const papers = new Map(paperTitles.map((row) => [String(row._id), row]));

  // A student kept when their cohort was deleted has no timetable to read marks
  // against, so the summary is empty rather than a query for `cohortId: null`.
  const attendance = student.cohortId
    ? await studentAttendance(student.cohortId, trimmed)
    : { rows: [], present: 0, late: 0, absent: 0, excused: 0, held: 0, percent: 0 };

  return {
    student,
    userId: trimmed,
    cohort,
    attendance,
    submissions: submissionRows.map((row) => ({
      id: String(row._id),
      assignmentId: String(row.assignmentId),
      assignmentTitle: assignmentNames.get(String(row.assignmentId)) ?? "Untitled assignment",
      status: row.status,
      submittedAt: row.submittedAt,
      wordCount: row.wordCount,
      mark: row.mark ?? null,
      feedback: row.feedback ?? null,
    })),
    attempts: attemptRows.map((row) => {
      const paper = papers.get(String(row.assessmentId));
      return {
        id: String(row._id),
        assessmentId: String(row.assessmentId),
        assessmentTitle: paper?.title ?? "Untitled paper",
        kind: paper?.kind ?? "assessment",
        status: row.status,
        startedAt: row.startedAt,
        submittedAt: row.submittedAt ?? null,
        percent: row.percent ?? null,
        marks: row.marks ?? null,
        maxMarks: row.maxMarks ?? null,
      };
    }),
    result: resultRow ? resultToView(resultRow as ResultDoc) : null,
    certificate: certificate
      ? {
          id: String(certificate._id),
          serial: certificate.serial,
          verifyHref: `/verify/${certificate.verifyToken}`,
          issuedAt: certificate.issuedAt,
          status: certificate.status,
          award: certificate.award ?? null,
        }
      : null,
    application: app
      ? {
          id: String(app._id),
          ref: app.ref,
          status: app.status,
          submittedAt: app.submittedAt,
          decidedAt: app.decidedAt ?? null,
          olevel: app.olevel,
          photo: app.photo,
        }
      : null,
    invitation: invitation
      ? {
          id: String(invitation._id),
          email: invitation.email,
          regId: invitation.regId,
          expiresAt: invitation.expiresAt,
          acceptedAt: invitation.acceptedAt ?? null,
        }
      : null,
  };
}

function uniqueOids(values: Array<ObjectId | string | null | undefined>): ObjectId[] {
  const seen = new Set<string>();
  const out: ObjectId[] = [];
  for (const value of values) {
    const key = String(value ?? "");
    if (!key || seen.has(key) || !ObjectId.isValid(key)) continue;
    seen.add(key);
    out.push(new ObjectId(key));
  }
  return out;
}

/** Used by the timetable drawer to label a student it only knows by userId. */
export async function rosterNames(userIds: string[]): Promise<Map<string, { name: string; regId: string }>> {
  if (userIds.length === 0) return new Map();
  const { students } = await collections();
  const rows = await students
    .find({ userId: { $in: userIds } }, { projection: { userId: 1, fullName: 1, regId: 1 } })
    .toArray();
  return new Map(rows.map((row) => [row.userId, { name: row.fullName, regId: row.regId }]));
}

/** Every cohort with at least one student, for the selector on both admin pages. */
export async function rosterCohorts(): Promise<Array<{ id: string; name: string; year: number; status: CohortDoc["status"] }>> {
  const { cohorts } = await collections();
  const rows = await cohorts
    .find({ archivedAt: null }, { projection: { name: 1, year: 1, status: 1 } })
    .sort({ year: -1 })
    .limit(30)
    .toArray();
  return rows.map((row) => ({
    id: String(row._id),
    name: row.name,
    year: row.year,
    status: row.status,
  }));
}
