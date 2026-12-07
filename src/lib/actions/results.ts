"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { idempotent } from "@/lib/idempotency";
import { STAFF_ROLES } from "@/lib/db/types";
import { collections } from "@/lib/db/collections";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { notify } from "@/lib/notifications";
import {
  PASS_PERCENT,
  computeCohortResults,
  resultsPublicationGate,
  setPublicationDate,
  type ComputeSummary,
} from "@/lib/services/results";
import { objectId } from "@/lib/validation/academic";

/**
 * Releasing marks is the one place where a double press has a real cost: two
 * announcements to two hundred students. So `compute` runs through an
 * idempotency key, `publish date` is an upsert on a unique index, and `announce`
 * leans on the notification's own `{userId, dedupeKey}` uniqueness — a replay
 * cannot produce a second email.
 */

async function staff() {
  const session = await guardRole(...STAFF_ROLES);
  if (!session) return null;
  return {
    session,
    actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
  };
}

function cohortOrFail(cohortId: string) {
  return objectId.safeParse(cohortId).success ? new ObjectId(cohortId) : null;
}

export const computeResultsAction = actionClient
  .inputSchema(z.object({ cohortId: objectId, publish: z.boolean().optional() }))
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can compute results.");

    const cohortId = cohortOrFail(parsedInput.cohortId);
    if (!cohortId) return fail("invalid", "Pick a cohort first.");

    const rate = await limit(`results:compute:${who.session.user.id}`, 6, "10 m");
    if (!rate.ok) return fail("rate_limited", "Results were computed moments ago. Wait before running it again.");

    const key = `results:compute:${cohortId.toHexString()}:${who.session.user.id}`;
    const outcome = await idempotent(key, "results.compute", who.session.user.id, async () => {
      const summary = await computeCohortResults(cohortId, { publish: parsedInput.publish });
      await audit({
        actor: who.actor,
        action: "results.compute",
        entity: "result",
        entityId: cohortId.toHexString(),
        after: {
          cohort: cohortId.toHexString(),
          computed: summary.computed,
          published: summary.published,
          withheld: summary.withheld,
          passMark: PASS_PERCENT,
        },
      });
      return summary;
    });

    if (outcome.kind === "busy") {
      return fail("busy", "A computation is already running for this cohort. Refresh in a moment.");
    }
    const summary = outcome.value as ComputeSummary | undefined;
    if (!summary) return fail("storage", "The computation did not report back. Check the audit log before pressing again.");

    revalidatePath("/admin/results");
    revalidatePath("/admin");
    return succeeded({
      ...summary,
      rows: summary.rows.slice(0, 25),
      replayed: outcome.kind === "replay",
    });
  });

export const setPublicationDateAction = actionClient
  .inputSchema(
    z.object({
      cohortId: objectId,
      /** Empty clears the override and hands the gate back to the last paper's own date. */
      publishAt: z.string().trim().max(40),
    }),
  )
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can set the release date.");

    const cohortId = cohortOrFail(parsedInput.cohortId);
    if (!cohortId) return fail("invalid", "Pick a cohort first.");

    const raw = parsedInput.publishAt.trim();
    let when: Date | null = null;
    if (raw) {
      when = new Date(raw);
      if (Number.isNaN(when.getTime())) {
        return fail("invalid", "That is not a date we can read. Use the picker, or YYYY-MM-DD.");
      }
    }

    const { settings } = await collections();
    const key = `results:${cohortId.toHexString()}`;
    const before = await settings.findOne({ key });
    const priorValue = (before?.value as { publishAt?: string } | undefined)?.publishAt ?? null;

    await setPublicationDate(cohortId, when);
    await audit({
      actor: who.actor,
      action: "results.publish_date",
      entity: "settings",
      entityId: key,
      before: { publishAt: priorValue },
      after: { publishAt: when ? when.toISOString() : null },
    });

    const gate = await resultsPublicationGate(cohortId);
    revalidatePath("/admin/results");
    revalidatePath("/admin/settings");
    return succeeded({ at: when ? when.toISOString() : null, reached: gate.reached, label: gate.label });
  });

/**
 * Announces to a cohort that their records are out. It does not change any mark:
 * the rows must already be `published`, which only happens once the gate has been
 * reached, so announcing early cannot leak anything.
 */
export const announceResultsAction = actionClient
  .inputSchema(z.object({ cohortId: objectId }))
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can announce results.");

    const cohortId = cohortOrFail(parsedInput.cohortId);
    if (!cohortId) return fail("invalid", "Pick a cohort first.");

    const gate = await resultsPublicationGate(cohortId);
    if (!gate.reached) {
      return fail(
        "not_reached",
        `Students cannot see results until ${gate.label}. Set the release date to that day or earlier first.`,
      );
    }

    const rate = await limit(`results:announce:${cohortId.toHexString()}`, 3, "1 h");
    if (!rate.ok) return fail("rate_limited", "An announcement was already sent in the last hour.");

    const { results, cohorts, students } = await collections();
    const released = await results.find({ cohortId, published: true }).limit(500).toArray();
    if (released.length === 0) {
      return fail("nothing", "No result has been released for this cohort yet. Compute results with publishing on first.");
    }

    const cohort = await cohorts.findOne({ _id: cohortId });
    const userIds = [...new Set(released.map((row) => row.userId))];
    const studentRows = await students
      .find({ userId: { $in: userIds } })
      .project<{ userId: string; email: string }>({ _id: 0, userId: 1, email: 1 })
      .toArray();
    const emailByUser = new Map(studentRows.map((row) => [row.userId, row.email]));

    let created = 0;
    for (const row of released) {
      const res = await notify({
        userId: row.userId,
        email: emailByUser.get(row.userId) ?? null,
        type: "result_published",
        title: `Your result is out: ${row.grade} (${row.overall}%)`,
        body: row.passed
          ? `Your record for ${cohort?.name ?? "the programme"} is in the portal.`
          : "Your record is in the portal. Speak to your facilitator about a resit.",
        href: "/portal/results",
        // One per cohort per student, forever: pressing announce twice tomorrow
        // still produces nothing, which is the whole point of a dedupe key.
        dedupeKey: `result-published:${cohortId.toHexString()}:${row.userId}`,
      });
      if (res.created) created += 1;
    }

    await audit({
      actor: who.actor,
      action: "results.announce",
      entity: "result",
      entityId: cohortId.toHexString(),
      after: { cohort: cohortId.toHexString(), notified: created, of: released.length },
      redact: true,
    });

    revalidatePath("/admin/results");
    return succeeded({ notified: created, total: released.length });
  });
