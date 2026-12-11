"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { STAFF_ROLES } from "@/lib/db/types";
import { collections } from "@/lib/db/collections";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import {
  findAssessment,
  questionBank,
  replaceQuestionBank,
  storedQuestion,
} from "@/lib/services/assessments";
import { assessmentQuestionInput, assessmentSchema, objectId } from "@/lib/validation/academic";
import type { AssessmentInput } from "@/lib/validation/admin";

/**
 * Assessments are the answer bank: whoever can write here decides what a paper
 * asks and when it is open. Every action below re-checks the role on the server —
 * hiding the sheet in the UI is not a control — and writes an audit row with the
 * before/after so a changed window or a swapped bank is traceable to a person.
 */

async function staff() {
  const session = await guardRole(...STAFF_ROLES);
  if (!session) return null;
  return {
    session,
    actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
  };
}

const kindByStatus = {
  draft: "draft",
  scheduled: "scheduled",
  open: "open",
  closed: "closed",
  archived: "archived",
} as const;

export const saveAssessmentAction = actionClient
  .inputSchema(assessmentSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can change a paper.");

    const rate = await limit(`assessment:save:${who.session.user.id}`, 40, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many saves at once. Give it a minute.");

    // `assessmentSchema` refines the ordering, so its inferred type is the *output*
    // shape. The service takes the same fields; we rebuild explicitly rather than
    // casting a zod output back into an input.
    const input = parsedInput as typeof parsedInput & { questions?: unknown[] };
    const { assessments } = await collections();
    const now = new Date();

    try {
      if (input.id) {
        if (!objectId.safeParse(input.id).success) return fail("invalid", "That paper id is not valid.");
        const existing = await findAssessment(input.id);
        if (!existing) return fail("not_found", "That paper no longer exists.");
        const patch = {
          title: input.title,
          kind: input.kind,
          instructions: input.instructions,
          openAt: input.openAt,
          closeAt: input.closeAt,
          durationMinutes: input.durationMinutes,
          passMark: input.passMark,
          publishResultsAt: input.publishResultsAt,
          shuffle: input.shuffle,
          status: (kindByStatus as Record<string, typeof existing.status>)[input.status] ?? existing.status,
          updatedAt: now,
        };
        await assessments.updateOne({ _id: existing._id }, { $set: patch });
        await audit({
          actor: who.actor,
          action: "assessment.update",
          entity: "assessment",
          entityId: String(existing._id),
          before: {
            title: existing.title,
            status: existing.status,
            openAt: existing.openAt.toISOString(),
            closeAt: existing.closeAt.toISOString(),
            durationMinutes: existing.durationMinutes,
            publishResultsAt: existing.publishResultsAt.toISOString(),
          },
          after: {
            title: patch.title,
            status: patch.status,
            openAt: patch.openAt.toISOString(),
            closeAt: patch.closeAt.toISOString(),
            durationMinutes: patch.durationMinutes,
            publishResultsAt: patch.publishResultsAt.toISOString(),
          },
        });
        revalidatePath("/admin/assessments");
        revalidatePath(`/admin/assessments/${input.id}`);
        return succeeded({ id: String(existing._id), created: false });
      }

      const doc = {
        cohortId: new ObjectId(input.cohortId),
        title: input.title,
        kind: input.kind,
        instructions: input.instructions,
        openAt: input.openAt,
        closeAt: input.closeAt,
        durationMinutes: input.durationMinutes,
        passMark: input.passMark,
        publishResultsAt: input.publishResultsAt,
        shuffle: input.shuffle,
        status: input.status,
        createdBy: who.session.user.email,
        createdAt: now,
        updatedAt: now,
      };
      const { insertedId } = await assessments.insertOne(doc);

      // An optional first batch of questions arrives with the paper so a facilitator
      // is never handed an empty, publishable assessment by accident.
      if (Array.isArray(input.questions) && input.questions.length > 0) {
        const rows = z.array(assessmentQuestionInput).max(200).parse(input.questions);
        await replaceQuestionBank(insertedId, rows.map(storedQuestion));
      }

      await audit({
        actor: who.actor,
        action: "assessment.create",
        entity: "assessment",
        entityId: insertedId.toHexString(),
        after: {
          title: doc.title,
          kind: doc.kind,
          status: doc.status,
          openAt: doc.openAt.toISOString(),
          closeAt: doc.closeAt.toISOString(),
          questions: Array.isArray(input.questions) ? input.questions.length : 0,
        },
      });
      revalidatePath("/admin/assessments");
      return succeeded({ id: insertedId.toHexString(), created: true });
    } catch (error) {
      console.error("[assessment] save failed", error);
      return fail("storage", "The paper could not be saved. Your entries are still in the form.");
    }
  });

export const replaceBankAction = actionClient
  .inputSchema(
    z.object({
      assessmentId: objectId,
      rows: z.array(assessmentQuestionInput).min(0).max(200),
    }),
  )
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can change a paper.");

    const rate = await limit(`assessment:bank:${who.session.user.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many bank saves in ten minutes. Wait a moment.");

    const assessment = await findAssessment(parsedInput.assessmentId);
    if (!assessment?._id) return fail("not_found", "That paper no longer exists.");
    if (parsedInput.rows.length === 0) {
      return fail("empty", "A paper needs at least one question before it can be saved empty.");
    }

    const before = await questionBank(parsedInput.assessmentId);
    try {
      const count = await replaceQuestionBank(assessment._id, parsedInput.rows.map(storedQuestion));
      await audit({
        actor: who.actor,
        action: "assessment.bank_replace",
        entity: "assessment",
        entityId: assessment._id.toHexString(),
        before: { questions: before.length, marks: before.reduce((sum, row) => sum + row.marks, 0) },
        after: {
          questions: count,
          marks: parsedInput.rows.reduce((sum, row) => sum + row.marks, 0),
        },
        // The prompts and keys are the exam itself; the audit row records the shape
        // of the change, not its contents.
        redact: true,
      });
      revalidatePath(`/admin/assessments/${parsedInput.assessmentId}`);
      revalidatePath("/admin/assessments");
      return succeeded({ count });
    } catch (error) {
      console.error("[assessment] bank replace failed", error);
      return fail("storage", "The question bank could not be written. Nothing was deleted.");
    }
  });

export type AssessmentFormValues = AssessmentInput;
