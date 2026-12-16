"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { STAFF_ROLES } from "@/lib/db/types";
import { getSession, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { checkFile, FILE_RULES } from "@/lib/storage/files";
import {
  decideApplication,
  previewUpload,
  registrationState,
  reserveUpload,
  submitApplication,
  trackApplication,
  type Decision,
  type UploadOwner,
} from "@/lib/services/applications";
import { submitApplicationSchema, trackSchema, uploadRequestSchema } from "@/lib/validation/application";

function ipSeed() {
  return headers()
    .then((h) => h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local")
    .catch(() => "local");
}

/**
 * Anonymous applicants are bound to a random token the wizard keeps in
 * localStorage. It is not an identity and grants nothing on its own — it only
 * means one browser cannot claim another browser's uploaded certificate.
 */
const anonToken = z.string().min(8).max(40);

export const requestUploadAction = actionClient
  .inputSchema(uploadRequestSchema.extend({ applicantToken: anonToken }))
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    const owner: UploadOwner = session
      ? { type: "user", id: session.user.id }
      : { type: "anon", token: parsedInput.applicantToken };

    const key = session ? `upload:${session.user.id}` : `upload:ip:${await ipSeed()}`;
    const rate = await limit(key, 30, "10 m");
    if (!rate.ok) {
      return fail("rate_limited", "Too many uploads at once. Wait a minute, then try again.");
    }

    // Checked again here because the client's copy of the rule is a convenience,
    // not a control.
    const problem = checkFile(parsedInput.kind, { type: parsedInput.mime, size: parsedInput.bytes });
    if (problem) return fail("invalid_file", problem);

    try {
      const target = await reserveUpload({
        kind: parsedInput.kind,
        filename: parsedInput.filename,
        mime: parsedInput.mime,
        bytes: parsedInput.bytes,
        owner,
      });
      return succeeded(target);
    } catch (error) {
      console.error("[upload] reserve failed", error);
      return fail("storage", "We could not open an upload slot right now. Please try again.");
    }
  });

export const previewUploadAction = actionClient
  .inputSchema(z.object({ key: z.string().min(20).max(200), applicantToken: anonToken }))
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    const owner: UploadOwner = session
      ? { type: "user", id: session.user.id }
      : { type: "anon", token: parsedInput.applicantToken };

    const rate = await limit(session ? `preview:${session.user.id}` : `preview:ip:${await ipSeed()}`, 60, "10 m");
    if (!rate.ok) {
      return fail("rate_limited", "Too many previews at once. Wait a minute, then try again.");
    }

    try {
      const result = await previewUpload(parsedInput.key, owner);
      if (!result.ok) return fail("not_found", result.message);
      return succeeded(result);
    } catch (error) {
      console.error("[upload] preview failed", error);
      return fail("storage", "We could not open that document. Try again in a moment.");
    }
  });

export const submitApplicationAction = actionClient
  .inputSchema(submitApplicationSchema.extend({ applicantToken: anonToken }))
  .action(async ({ parsedInput }) => {
    const rate = await limit(`apply:ip:${await ipSeed()}`, 5, "1 h");
    if (!rate.ok) {
      return fail("rate_limited", "Too many attempts from this connection. Please wait an hour.");
    }

    const state = await registrationState();
    if (!state.open) return fail("closed", "The registration window is not open right now.");

    const session = await getSession();
    const owner: UploadOwner = session
      ? { type: "user", id: session.user.id }
      : { type: "anon", token: parsedInput.applicantToken };

    const { applicantToken, ...application } = parsedInput;
    try {
      const result = await submitApplication(application, owner);
      if (!result.ok) return fail(result.code, result.message);
      return succeeded({ ref: result.ref, submittedAt: result.submittedAt.toISOString() });
    } catch (error) {
      console.error("[application] submit failed", error);
      return fail("storage", "Your application could not be saved. Your answers are still in this form.");
    }
  });

export const trackApplicationAction = actionClient
  .inputSchema(trackSchema)
  .action(async ({ parsedInput }) => {
    const rate = await limit(`track:ip:${await ipSeed()}`, 12, "5 m");
    if (!rate.ok) {
      return fail("rate_limited", "Too many lookups. Wait a few minutes before trying again.");
    }
    const found = await trackApplication(parsedInput.ref, parsedInput.email);
    if (!found) {
      // One message for "no such reference" and "wrong email" — the lookup must not
      // confirm that an address has an application on file.
      return fail(
        "not_found",
        "We could not match that reference and email address. Check both, exactly as they appear in your receipt.",
      );
    }
    return succeeded({ ...found, submittedAt: found.submittedAt.toISOString(), reviewedAt: found.reviewedAt?.toISOString() ?? null });
  });

const decisionSchema = z.object({
  applicationId: z.string().min(8).max(40),
  decision: z.enum(["admitted", "rejected", "waitlisted", "shortlisted", "under_review"]),
  note: z.string().trim().max(1200).optional(),
  notify: z.boolean().optional(),
});

export const decideApplicationAction = actionClient
  .inputSchema(decisionSchema)
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    if (!session) return fail("unauthorized", "Your session expired — please sign in again.");
    if (!STAFF_ROLES.includes(roleOf(session))) {
      return fail("forbidden", "Only the programme team can record an admission decision.");
    }

    const actor = { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } };
    const result = await decideApplication(actor, {
      applicationId: parsedInput.applicationId,
      decision: parsedInput.decision as Decision,
      note: parsedInput.note,
      sendEmail: parsedInput.notify,
    });
    if (!result.ok) return fail(result.code, result.message);

    revalidatePath("/admin/applications");
    revalidatePath("/admin");
    return succeeded({ decision: parsedInput.decision, regId: result.regId ?? null });
  });

export const uploadLimitsAction = actionClient.action(async () => {
  const entries = Object.entries(FILE_RULES).map(([kind, rule]) => ({
    kind,
    maxBytes: rule.maxBytes,
    mimes: rule.mimes,
  }));
  return succeeded(entries);
});
