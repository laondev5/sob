"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { STAFF_ROLES } from "@/lib/db/types";
import { collections } from "@/lib/db/collections";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { programmeSetting, type ProgrammeSetting } from "@/lib/services/programme";
import { writeProgrammeSetting } from "@/lib/services/settings";
import { objectId, settingsSchema } from "@/lib/validation/academic";

/**
 * These switches change what a cron job does at 03:00 to two hundred people who are
 * not looking at the screen. So: one whole-document write, validated by the same
 * `settingsSchema` the form uses, audited with before/after, and rate-limited — and
 * the registration window is deliberately *not* editable here, because it lives on
 * the cohort row and a second copy would disagree with `registrationState()`.
 */

async function staff() {
  const session = await guardRole(...STAFF_ROLES);
  if (!session) return null;
  return {
    session,
    actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
  };
}

export const saveSettingsAction = actionClient
  .inputSchema(settingsSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can change programme settings.");

    const rate = await limit(`settings:save:${who.session.user.id}`, 8, "10 m");
    if (!rate.ok) return fail("rate_limited", "Settings were just saved. Wait a minute before saving again.");

    // Timezone strings are free-form in zod; an unparseable zone would make every
    // scheduled reminder compute against nothing, so reject it here rather than at 3am.
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: parsedInput.timezone }).format(new Date());
    } catch {
      return fail("invalid_timezone", `“${parsedInput.timezone}” is not a timezone the server can use. Try UTC or a region such as Europe/London.`);
    }

    const next: ProgrammeSetting = {
      name: parsedInput.name,
      timezone: parsedInput.timezone,
      contactEmail: parsedInput.contactEmail,
      checkInOpenMinutes: parsedInput.checkInOpenMinutes,
      checkInCloseMinutes: parsedInput.checkInCloseMinutes,
    };

    try {
      const before = await programmeSetting();
      await writeProgrammeSetting(next);
      await audit({
        actor: who.actor,
        action: "settings.update",
        entity: "settings",
        entityId: "programme",
        before,
        after: next,
      });
      revalidatePath("/admin/settings");
      revalidatePath("/admin");
      return succeeded(next);
    } catch (error) {
      console.error("[settings] save failed", error);
      return fail("storage", "The settings could not be saved. Nothing was changed.");
    }
  });

/**
 * Clears or sets the per-cohort results override from the settings page. The gate
 * itself belongs to `services/results.ts`; this only manages the settings document
 * so the switch is visible where an admin looks for switches.
 */
export const clearResultsOverrideAction = actionClient
  .inputSchema(z.object({ cohortId: objectId }))
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can change programme settings.");

    const key = `results:${parsedInput.cohortId}`;
    const { settings } = await collections();
    const before = await settings.findOne({ key });
    const priorValue = (before?.value as { publishAt?: string } | undefined)?.publishAt ?? null;
    if (!priorValue) return fail("none", "There is no release-date override for this cohort to clear.");

    await settings.updateOne(
      { key },
      { $set: { key, value: {}, updatedAt: new Date() } },
      { upsert: true },
    );
    await audit({
      actor: who.actor,
      action: "results.publish_date",
      entity: "settings",
      entityId: key,
      before: { publishAt: priorValue },
      after: { publishAt: null },
    });

    revalidatePath("/admin/settings");
    revalidatePath("/admin/results");
    return succeeded({ cleared: true });
  });
