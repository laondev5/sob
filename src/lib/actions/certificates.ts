"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { STAFF_ROLES } from "@/lib/db/types";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { issueCohortCertificates, revokeCertificate } from "@/lib/services/certificates";
import { issueCertificatesSchema, revokeCertificateSchema } from "@/lib/validation/academic";

/**
 * A certificate is the one record a graduate will still be relying on in ten
 * years, so both actions here are deliberately narrow: mint for a whole cohort,
 * or withdraw one with a written reason. `issueCohortCertificates` is idempotent
 * through the unique `{cohortId, userId}` index — a second press reports skips
 * rather than minting a second serial — and `revokeCertificate` writes its own
 * audit row and notifies the holder, which is why neither duplicates that work.
 */

async function staff() {
  const session = await guardRole(...STAFF_ROLES);
  if (!session) return null;
  return {
    session,
    actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
  };
}

export const issueCertificatesAction = actionClient
  .inputSchema(issueCertificatesSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can issue certificates.");

    const rate = await limit(`certificate:issue:${who.session.user.id}`, 4, "10 m");
    if (!rate.ok) return fail("rate_limited", "Certificates were just issued. Wait before running it again.");

    try {
      const summary = await issueCohortCertificates({
        // The schema has already checked this is a 24-char hex id.
        cohortId: new ObjectId(parsedInput.cohortId),
        actor: who.actor,
      });
      if (summary.issued === 0 && summary.skipped === 0) {
        return fail(
          "nothing",
          "Nobody is eligible yet. A student needs a released result that passed with the final exam sat.",
        );
      }
      revalidatePath("/admin/certificates");
      revalidatePath("/admin/results");
      return succeeded({ ...summary });
    } catch (error) {
      console.error("[certificate] issue failed", error);
      return fail("storage", "The certificates could not be issued. Check the list before pressing again — some may have been minted.");
    }
  });

export const revokeCertificateAction = actionClient
  .inputSchema(revokeCertificateSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can withdraw a certificate.");

    const before = await revokeCertificate({
      id: parsedInput.id,
      reason: parsedInput.reason,
      actor: who.actor,
    });
    if (!before) return fail("not_found", "That certificate no longer exists.");
    if (before.status === "revoked") {
      return fail("already", `Serial ${before.serial} was already withdrawn.`);
    }

    revalidatePath("/admin/certificates");
    revalidatePath("/portal/results");
    return succeeded({ serial: before.serial });
  });
