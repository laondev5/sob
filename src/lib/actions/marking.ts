"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { STAFF_ROLES } from "@/lib/db/types";
import { collections } from "@/lib/db/collections";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { gradeSubmission } from "@/lib/services/assignments";
import { gradeSchema } from "@/lib/validation/academic";

/**
 * Marking is the write that reaches a student's record and their inbox, so it
 * checks three things the client cannot be trusted with: that the marker is staff,
 * that the mark fits the assignment total (the service caps it, we say so in words),
 * and that the change is audited. `gradeSubmission` already queues the notification
 * through the dedupe index — one grading, one notice.
 */
export const gradeSubmissionAction = actionClient
  .inputSchema(gradeSchema)
  .action(async ({ parsedInput }) => {
    const session = await guardRole(...STAFF_ROLES);
    if (!session) return fail("forbidden", "Only the programme team can mark a submission.");

    const rate = await limit(`mark:${session.user.id}`, 120, "5 m");
    if (!rate.ok) return fail("rate_limited", "You are marking very fast. Give it a minute.");

    const { submissions, assignments } = await collections();
    const submission = await submissions.findOne({ _id: new ObjectId(parsedInput.submissionId) });
    if (!submission) return fail("not_found", "That submission no longer exists.");
    const assignment = await assignments.findOne({ _id: submission.assignmentId });
    if (!assignment) return fail("not_found", "The assignment for this submission is missing.");
    if (parsedInput.mark > assignment.marks) {
      return fail(
        "out_of_range",
        `${assignment.title} is worth ${assignment.marks} marks. Enter ${assignment.marks} or fewer.`,
      );
    }

    const actorEmail = session.user.email;
    const result = await gradeSubmission({
      submissionId: parsedInput.submissionId,
      mark: parsedInput.mark,
      feedback: parsedInput.feedback,
      actor: actorEmail,
    });

    if (result.kind === "rejected") {
      const message = {
        no_submission: "That submission no longer exists.",
        mark_out_of_range: `That mark is outside what this assignment is worth (${assignment.marks} marks).`,
        not_yours: "This submission does not belong to an assignment you can mark.",
      }[result.reason];
      return fail(result.reason, message);
    }

    await audit({
      actor: { user: { id: session.user.id, email: actorEmail, role: roleOf(session) } },
      action: "submission.grade",
      entity: "submission",
      entityId: parsedInput.submissionId,
      before: { mark: submission.mark ?? null, status: submission.status },
      after: { mark: result.mark, percent: result.percent, status: "graded" },
      // The submission text is the student's own work; the log records the mark, not the essay.
      redact: true,
    });

    revalidatePath("/admin/assignments");
    revalidatePath("/portal/assignments");
    return succeeded({ mark: result.mark, percent: result.percent, of: assignment.marks });
  });
