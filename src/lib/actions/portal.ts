"use server";

import { revalidatePath } from "next/cache";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { getSession, isStaff, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { checkIn } from "@/lib/services/attendance";
import {
  checkInSchema,
  saveExamSchema,
  startExamSchema,
  submitAssignmentSchema,
  submitExamSchema,
} from "@/lib/validation/academic";
import { openPaper, saveAttemptAnswers, submitAttempt } from "@/lib/services/assessments";
import { submitAssignment } from "@/lib/services/assignments";
import { studentScope } from "@/lib/services/students";

/**
 * Every write on this page is a student acting on their own record, so the subject
 * is read from the session and the cohort from the student row. Nothing in the
 * payload chooses which cohort or which student is written to.
 */
async function subject() {
  const session = await getSession();
  if (!session) return null;
  if (isStaff(roleOf(session))) return null;
  const scope = await studentScope(session.user.id);
  if (!scope) return null;
  return { session, scope };
}

export const checkInAction = actionClient
  .inputSchema(checkInSchema)
  .action(async ({ parsedInput }) => {
    const me = await subject();
    if (!me) return fail("unauthorized", "Your session expired — please sign in again.");

    const rate = await limit(`checkin:${me.session.user.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many attempts. Wait a moment and try again.");

    const result = await checkIn({
      cohortId: me.scope.cohortId,
      userId: me.session.user.id,
      regId: me.scope.student.regId,
      sessionId: parsedInput.sessionId,
    });

    if (result.kind === "rejected") {
      const message = {
        no_session: "That class is not on your timetable.",
        cancelled: "That class was cancelled, so there is nothing to check in to.",
        not_open: "Check-in has not opened for this class yet.",
        too_late: "Check-in closed for this class. Message your facilitator to be marked.",
      }[result.reason];
      return fail(result.reason, message);
    }
    if (result.kind === "already") {
      return fail("already", `You are already marked ${result.status} for this class.`);
    }

    revalidatePath("/portal/attendance");
    revalidatePath("/portal/calendar");
    revalidatePath("/portal");
    return succeeded({ status: result.status });
  });

export const submitAssignmentAction = actionClient
  .inputSchema(submitAssignmentSchema)
  .action(async ({ parsedInput }) => {
    const me = await subject();
    if (!me) return fail("unauthorized", "Your session expired — please sign in again.");

    const rate = await limit(`submit:${me.session.user.id}`, 20, "1 h");
    if (!rate.ok) return fail("rate_limited", "Too many submissions in an hour. Please wait.");

    const result = await submitAssignment({
      cohortId: me.scope.cohortId,
      userId: me.session.user.id,
      regId: me.scope.student.regId,
      email: me.scope.student.email,
      assignmentId: parsedInput.assignmentId,
      text: parsedInput.text,
      uploads: parsedInput.uploads,
      idempotencyKey: parsedInput.idempotencyKey,
      owner: { type: "user", id: me.session.user.id },
    });

    if (result.kind === "rejected") {
      const message = {
        no_assignment: "That assignment is not on your cohort.",
        not_open: "Submissions for this assignment have not opened yet.",
        too_late: "The deadline for this assignment has passed.",
        too_many_files: "That is more files than this assignment allows.",
        empty: "Write your answer or attach a file before submitting.",
      }[result.reason];
      return fail(result.reason, message);
    }
    if (result.kind === "busy") {
      return fail("busy", "Your previous submission is still being saved. Wait a moment.");
    }

    if (result.kind === "replay") {
      return succeeded({ status: "submitted", replaced: false, replay: true });
    }

    revalidatePath("/portal/assignments");
    revalidatePath(`/portal/assignments/${parsedInput.assignmentId}`);
    return succeeded({ status: result.status, replaced: result.replaced, replay: false });
  });

/**
 * Autosave during an exam. Deliberately silent on success — a toast on every
 * keystroke would be worse than no feedback at all — and it never returns the
 * paper, only how much of it is filled in.
 */
export const saveExamAnswersAction = actionClient
  .inputSchema(saveExamSchema)
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    if (!session || isStaff(roleOf(session))) return fail("unauthorized", "Sign in again to continue.");

    const rate = await limit(`exam-save:${session.user.id}`, 400, "10 m");
    if (!rate.ok) return fail("rate_limited", "Autosave is pausing briefly. Your answers are still in this tab.");

    const result = await saveAttemptAnswers({
      attemptId: parsedInput.attemptId,
      userId: session.user.id,
      answers: parsedInput.answers,
    });
    if (result.kind === "rejected") {
      const message = {
        no_attempt: "We could not find your attempt.",
        submitted: "You have already handed this paper in.",
        expired: "Time for this paper has run out.",
        foreign_question: "That question is not part of your paper.",
      }[result.reason];
      return fail(result.reason, message);
    }
    return succeeded({ answered: result.answered });
  });

/**
 * Starting a paper is the one write that begins a clock, so it is a deliberate
 * click rather than a side effect of loading the page: a student who opens the
 * brief by accident, or whose phone refreshes it, loses no exam time.
 */
export const startExamAction = actionClient
  .inputSchema(startExamSchema)
  .action(async ({ parsedInput }) => {
    const me = await subject();
    if (!me) return fail("unauthorized", "Your session expired — please sign in again.");

    const rate = await limit(`exam-start:${me.session.user.id}`, 8, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many attempts in a row. Wait a moment and try again.");

    const result = await openPaper({
      cohortId: me.scope.cohortId,
      userId: me.session.user.id,
      regId: me.scope.student.regId,
      assessmentId: parsedInput.assessmentId,
    });
    if (result.kind === "rejected") {
      const message = {
        no_assessment: "That paper is not on your cohort.",
        unpublished: "This paper has not been released yet.",
        closed: "The window for this paper has closed, so it can no longer be attempted.",
        not_open: "This paper has not opened yet. It becomes available at the time shown on it.",
        busy: "Your paper is still being prepared. Refresh in a moment.",
      }[result.reason] ?? "The paper could not start. Check your connection and try again.";
      return fail(result.reason, message);
    }

    revalidatePath("/portal/assessments");
    revalidatePath(`/portal/assessments/${parsedInput.assessmentId}`);
    return succeeded({
      attemptId: String(result.view.attempt._id),
      expiresAt: result.view.expiresAt.toISOString(),
      remainingMs: result.view.remainingMs,
      resumed: result.view.attempt.answers.length > 0,
    });
  });

export const submitExamAction = actionClient
  .inputSchema(submitExamSchema)
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    if (!session || isStaff(roleOf(session))) return fail("unauthorized", "Sign in again to continue.");

    const rate = await limit(`exam-submit:${session.user.id}`, 6, "5 m");
    if (!rate.ok) return fail("rate_limited", "That paper has already been handed in.");

    const result = await submitAttempt({
      attemptId: parsedInput.attemptId,
      userId: session.user.id,
      answers: parsedInput.answers,
      auto: parsedInput.auto,
    });
    if (result.kind === "rejected") {
      const message = {
        no_attempt: "We could not find your attempt.",
        blank: "Answer at least one question before you submit.",
      }[result.reason];
      return fail(result.reason, message);
    }

    revalidatePath("/portal/assessments");
    return succeeded({
      marks: result.marks,
      maxMarks: result.maxMarks,
      percent: result.percent,
      replay: result.kind === "replay",
    });
  });
