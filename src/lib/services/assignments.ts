import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { idempotent } from "@/lib/idempotency";
import { notify } from "@/lib/notifications";
import { claimUploads, type UploadOwner } from "./applications";
import { attachmentsView, type AttachmentView } from "./attachments";
import type { ApplicationAttachment, AssignmentDoc, SubmissionDoc } from "@/lib/db/types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * A submission is accepted this long after the deadline and recorded as late.
 * A hard cut-off at the minute means one bad connection at 23:59 costs the whole
 * mark, which is the failure mode the brief calls out; an open-ended one makes the
 * deadline meaningless to facilitators.
 */
export const LATE_GRACE_MS = 2 * DAY;
export const DUE_SOON_MS = 3 * DAY;

export type SubmissionView = {
  id: string;
  status: SubmissionDoc["status"];
  submittedAt: Date;
  wordCount: number;
  text: string;
  uploads: AttachmentView[];
  mark: number | null;
  feedback: string | null;
  gradedAt: Date | null;
};

export type AssignmentListItem = {
  id: string;
  title: string;
  brief: string;
  marks: number;
  openAt: Date;
  dueAt: Date;
  maxUploads: number;
  status: AssignmentDoc["status"];
  moduleTitle: string | null;
  modulePosition: number | null;
  state: "unopened" | "open" | "due_soon" | "grace" | "closed" | "submitted" | "graded";
  submission: SubmissionView | null;
};

function stateOf(
  assignment: AssignmentDoc,
  submission: SubmissionDoc | null,
  now: Date,
): AssignmentListItem["state"] {
  if (submission) return submission.status === "graded" || submission.status === "returned" ? "graded" : "submitted";
  if (assignment.status === "closed" || now.getTime() > assignment.dueAt.getTime() + LATE_GRACE_MS) return "closed";
  if (now.getTime() < assignment.openAt.getTime()) return "unopened";
  if (now.getTime() > assignment.dueAt.getTime()) return "grace";
  if (assignment.dueAt.getTime() - now.getTime() <= DUE_SOON_MS) return "due_soon";
  return "open";
}

export async function listAssignments(
  cohortId: ObjectId,
  userId: string,
  now = new Date(),
): Promise<{ rows: AssignmentListItem[]; counts: Record<string, number> }> {
  const { assignments, submissions, modules } = await collections();
  const [published, mine, moduleRows] = await Promise.all([
    assignments
      .find({ cohortId, status: { $in: ["published", "closed"] } })
      .sort({ dueAt: 1 })
      .limit(100)
      .toArray(),
    submissions.find({ cohortId, userId }).toArray(),
    modules.find({}).project<{ _id?: ObjectId; position: number; title: string }>({ _id: 1, position: 1, title: 1 }).toArray(),
  ]);

  const byAssignment = new Map(mine.map((row) => [String(row.assignmentId), row]));
  const moduleById = new Map(moduleRows.map((row) => [String(row._id), row]));

  const rows = await Promise.all(
    published.map(async (assignment) => {
      const submission = assignment._id ? byAssignment.get(String(assignment._id)) : undefined;
      const mod = assignment.moduleId ? moduleById.get(String(assignment.moduleId)) : undefined;
      return {
        id: String(assignment._id),
        title: assignment.title,
        brief: assignment.brief,
        marks: assignment.marks,
        openAt: assignment.openAt,
        dueAt: assignment.dueAt,
        maxUploads: assignment.maxUploads,
        status: assignment.status,
        moduleTitle: mod?.title ?? null,
        modulePosition: mod?.position ?? null,
        state: stateOf(assignment, submission ?? null, now),
        submission: submission ? await toSubmissionView(submission) : null,
      };
    }),
  );

  const counts: Record<string, number> = {
    all: rows.length,
    outstanding: rows.filter((row) => !row.submission && row.state !== "closed" && row.state !== "unopened").length,
    due_soon: rows.filter((row) => row.state === "due_soon").length,
    submitted: rows.filter((row) => row.state === "submitted").length,
    graded: rows.filter((row) => row.state === "graded").length,
    closed: rows.filter((row) => row.state === "closed").length,
  };

  return { rows, counts };
}

export async function toSubmissionView(doc: SubmissionDoc): Promise<SubmissionView> {
  return {
    id: String(doc._id),
    status: doc.status,
    submittedAt: doc.submittedAt,
    wordCount: doc.wordCount,
    text: doc.text,
    uploads: await attachmentsView(doc.uploads),
    mark: doc.mark ?? null,
    feedback: doc.feedback ?? null,
    gradedAt: doc.gradedAt ?? null,
  };
}

export async function findAssignment(
  cohortId: ObjectId,
  id: string,
): Promise<AssignmentDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { assignments } = await collections();
  return assignments.findOne({ _id: new ObjectId(id), cohortId, status: { $ne: "draft" } });
}

export async function studentSubmission(assignmentId: ObjectId, userId: string) {
  const { submissions } = await collections();
  return submissions.findOne({ assignmentId, userId });
}

export type SubmitResult =
  | { kind: "submitted"; status: "submitted" | "late"; submittedAt: Date; replaced: boolean }
  | { kind: "replay" }
  | { kind: "busy" }
  | { kind: "rejected"; reason: "no_assignment" | "not_open" | "too_late" | "too_many_files" | "empty" };

/**
 * One submission row per student per assignment, replaced in place until the
 * deadline passes. Replacing is what makes an abandoned upload recoverable: the
 * student who attached the wrong draft is not forced to email the office.
 */
export async function submitAssignment(input: {
  cohortId: ObjectId;
  userId: string;
  regId: string;
  email: string;
  assignmentId: string;
  text: string;
  uploads: ApplicationAttachment[];
  idempotencyKey: string;
  owner: UploadOwner;
  now?: Date;
}): Promise<SubmitResult> {
  const now = input.now ?? new Date();
  const assignment = await findAssignment(input.cohortId, input.assignmentId);
  if (!assignment || !assignment._id) return { kind: "rejected", reason: "no_assignment" };
  if (now.getTime() < assignment.openAt.getTime()) return { kind: "rejected", reason: "not_open" };
  if (assignment.status === "closed" || now.getTime() > assignment.dueAt.getTime() + LATE_GRACE_MS) {
    return { kind: "rejected", reason: "too_late" };
  }
  if (input.uploads.length > assignment.maxUploads) {
    return { kind: "rejected", reason: "too_many_files" };
  }
  if (input.text.trim().length < 20 && input.uploads.length === 0) {
    return { kind: "rejected", reason: "empty" };
  }

  const { submissions } = await collections();
  const existing = await studentSubmission(assignment._id, input.userId);
  const status: SubmissionDoc["status"] =
    now.getTime() > assignment.dueAt.getTime() ? "late" : "submitted";
  const wordCount = input.text.trim().split(/\s+/).filter(Boolean).length;

  const outcome = await idempotent(
    input.idempotencyKey,
    `assignment:${assignment._id.toHexString()}`,
    input.userId,
    async () => {
      await claimUploads(
        input.uploads.map((row) => row.key),
        input.owner,
        String(assignment._id),
      );
      if (existing) {
        await submissions.updateOne(
          { _id: existing._id },
          {
            $set: {
              text: input.text,
              uploads: input.uploads,
              status,
              wordCount,
              submittedAt: now,
              updatedAt: now,
            },
          },
        );
        return { replaced: true };
      }
      await submissions.insertOne({
        assignmentId: assignment._id!,
        cohortId: input.cohortId,
        userId: input.userId,
        regId: input.regId,
        text: input.text,
        uploads: input.uploads,
        status,
        wordCount,
        idempotencyKey: input.idempotencyKey,
        submittedAt: now,
        mark: null,
        feedback: null,
        updatedAt: now,
      });
      return { replaced: false };
    },
  );

  if (outcome.kind === "busy") return { kind: "busy" };
  if (outcome.kind === "replay") return { kind: "replay" };

  return { kind: "submitted", status, submittedAt: now, replaced: Boolean(outcome.value?.replaced) };
}

/* ── Admin side ─────────────────────────────────────────────────────────── */

export type GradingRow = {
  id: string;
  userId: string;
  regId: string;
  name: string;
  email: string;
  status: SubmissionDoc["status"];
  submittedAt: Date;
  wordCount: number;
  uploads: AttachmentView[];
  mark: number | null;
  feedback: string | null;
};

export async function assignmentRoster(assignmentId: string): Promise<{
  assignment: AssignmentDoc | null;
  rows: GradingRow[];
  submitted: number;
  graded: number;
} | null> {
  if (!ObjectId.isValid(assignmentId)) return null;
  const oid = new ObjectId(assignmentId);
  const { assignments, submissions, enrollments } = await collections();
  const assignment = await assignments.findOne({ _id: oid });
  if (!assignment) return null;

  const [enrolled, rows] = await Promise.all([
    enrollments.find({ cohortId: assignment.cohortId, status: "active" }).toArray(),
    submissions.find({ assignmentId: oid }).toArray(),
  ]);
  const nameByUser = new Map(enrolled.map((row) => [row.userId, row]));

  const graded = rows.filter((row) => row.status === "graded").length;
  return {
    assignment,
    submitted: rows.length,
    graded,
    rows: await Promise.all(
      rows
        .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime())
        .map(async (row) => ({
          id: String(row._id),
          userId: row.userId,
          regId: row.regId,
          name: nameByUser.get(row.userId)?.name ?? row.regId,
          email: nameByUser.get(row.userId)?.email ?? "",
          status: row.status,
          submittedAt: row.submittedAt,
          wordCount: row.wordCount,
          uploads: await attachmentsView(row.uploads),
          mark: row.mark ?? null,
          feedback: row.feedback ?? null,
        })),
    ),
  };
}

export type GradeResult =
  | { kind: "graded"; mark: number; percent: number }
  | { kind: "rejected"; reason: "no_submission" | "mark_out_of_range" | "not_yours" };

export async function gradeSubmission(input: {
  submissionId: string;
  mark: number;
  feedback: string;
  actor: string;
  now?: Date;
}): Promise<GradeResult> {
  if (!ObjectId.isValid(input.submissionId)) return { kind: "rejected", reason: "no_submission" };
  const now = input.now ?? new Date();
  const { submissions, assignments } = await collections();
  const submission = await submissions.findOne({ _id: new ObjectId(input.submissionId) });
  if (!submission) return { kind: "rejected", reason: "no_submission" };

  const assignment = await assignments.findOne({ _id: submission.assignmentId });
  if (!assignment) return { kind: "rejected", reason: "not_yours" };
  if (!Number.isFinite(input.mark) || input.mark < 0 || input.mark > assignment.marks) {
    return { kind: "rejected", reason: "mark_out_of_range" };
  }

  const percent = Math.round((input.mark / assignment.marks) * 100);
  /* Content-derived, not clock-derived: pressing save twice on the same mark has
     to produce one notification, so the key has to survive the second press. An
     actual amendment — different mark or different words — still notifies. */
  const outcome = createHash("sha1")
    .update(`${input.mark}|${input.feedback.trim().toLowerCase()}`)
    .digest("base64url")
    .slice(0, 10);
  await submissions.updateOne(
    { _id: submission._id },
    {
      $set: {
        mark: input.mark,
        feedback: input.feedback,
        status: "graded",
        gradedBy: input.actor,
        gradedAt: now,
        updatedAt: now,
      },
    },
  );

  await notify({
    userId: submission.userId,
    // No address: the outbox reads it from the user document when the row omits one.
    type: "assignment_graded",
    title: `${assignment.title} marked: ${input.mark}/${assignment.marks}`,
    body: input.feedback ? input.feedback.slice(0, 200) : "Your facilitator has returned feedback.",
    href: `/portal/assignments/${submission.assignmentId}`,
    dedupeKey: `assignment-graded:${submission._id!.toHexString()}:${outcome}`,
  });

  return { kind: "graded", mark: input.mark, percent };
}

export type OutstandingRow = {
  assignmentId: string;
  title: string;
  dueAt: Date;
  cohortName: string;
  submitted: number;
  expected: number;
};

/** Facilitator-facing: what still needs marking, across the cohort. */
export async function outstandingMarking(
  cohortId: ObjectId,
  now = new Date(),
): Promise<OutstandingRow[]> {
  const { assignments, submissions, cohorts, enrollments } = await collections();
  const [closed, cohort, expected] = await Promise.all([
    assignments
      .find({ cohortId, status: { $in: ["published", "closed"] }, dueAt: { $lte: now } })
      .sort({ dueAt: -1 })
      .limit(20)
      .toArray(),
    cohorts.findOne({ _id: cohortId }),
    enrollments.countDocuments({ cohortId, status: "active" }),
  ]);

  const rows = await Promise.all(
    closed.map(async (assignment) => {
      const [submitted, graded] = await Promise.all([
        submissions.countDocuments({ assignmentId: assignment._id }),
        submissions.countDocuments({ assignmentId: assignment._id, status: "graded" }),
      ]);
      return {
        assignmentId: String(assignment._id),
        title: assignment.title,
        dueAt: assignment.dueAt,
        cohortName: cohort?.name ?? "",
        submitted: submitted - graded,
        expected,
      };
    }),
  );
  return rows.filter((row) => row.submitted > 0);
}

