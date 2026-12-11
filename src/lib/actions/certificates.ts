"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { collections } from "@/lib/db/collections";
import { STAFF_ROLES } from "@/lib/db/types";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { deleteObject, isValidKey, newKey, publicObjectUrl, putObject, storageDriver } from "@/lib/storage";
import { checkUploadSignature } from "@/lib/storage/files";
import {
  CERTIFICATE_DESIGN_KEY,
  certificateDesign,
  designKeys,
  writeCertificateDesign,
  type CertificateDesign,
} from "@/lib/services/certificate-design";
import {
  issueCohortCertificates,
  revokeCertificate,
  updateCertificateRecord,
} from "@/lib/services/certificates";
import {
  certificateDesignSchema,
  certificateEditSchema,
  certificateImageSchema,
  issueCertificatesSchema,
  revokeCertificateSchema,
} from "@/lib/validation/academic";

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

/* ── the certificate face (design) ─────────────────────────────────────────
 *
 * The logo and the signatures are written to the **public** bucket under
 * `brand/`, because the verification page they appear on is public: an
 * employer holding a certificate link must see the seal, not a broken image.
 * They still go through the same byte-level checks as a passport photo, and
 * they are tracked in `uploads` so an image the office uploads and then
 * abandons is swept rather than left readable forever.
 */

const MAX_BRAND_BYTES = 1_500_000;

export const uploadCertificateBrandAction = actionClient
  .inputSchema(certificateImageSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can change the certificate design.");

    const rate = await limit(`certificate:brand:${who.session.user.id}`, 20, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many uploads at once. Wait a minute and try again.");

    const base64 = parsedInput.dataUrl.slice(parsedInput.dataUrl.indexOf(",") + 1);
    const buffer = Buffer.from(base64, "base64");
    if (buffer.byteLength < 12 || buffer.byteLength > MAX_BRAND_BYTES) {
      return fail("invalid_file", "That image is empty or larger than 1.5 MB. Choose a smaller file.");
    }
    const problem = checkUploadSignature("avatar", parsedInput.mime, buffer);
    if (problem) return fail("invalid_file", problem);

    const ext = parsedInput.mime === "image/png" ? "png" : parsedInput.mime === "image/webp" ? "webp" : "jpg";
    const key = newKey(`brand/${parsedInput.kind}`, `image.${ext}`);

    try {
      await putObject(key, buffer, parsedInput.mime);
    } catch (error) {
      console.error("[certificate] brand image write failed", error);
      return fail("storage", "The image could not be stored. Try again in a moment.");
    }

    const { uploads } = await collections();
    await uploads.insertOne({
      key,
      // A certificate image is public by design, not a document awaiting a submit.
      // It is still tracked, with `pending` until a design save references it, so
      // the cleanup tick reclaims an upload the office abandons.
      ownerType: "certificate",
      ownerId: CERTIFICATE_DESIGN_KEY,
      uploadedBy: `user:${who.session.user.id}`,
      filename: parsedInput.filename,
      mime: parsedInput.mime,
      bytes: buffer.byteLength,
      sha256: "",
      status: "pending",
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
    });

    return succeeded({
      key,
      url: publicObjectUrl(key),
      bytes: buffer.byteLength,
      driver: storageDriver(),
    });
  });

export const saveCertificateDesignAction = actionClient
  .inputSchema(certificateDesignSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can change the certificate design.");

    const rate = await limit(`certificate:design:${who.session.user.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "The design was just saved. Wait a minute before saving again.");

    // A key is never accepted from the client on trust: the form only ever holds
    // keys this server minted, so anything else is a forged or stale reference.
    const keys = [
      ...(parsedInput.logoKey ? [parsedInput.logoKey] : []),
      ...parsedInput.signatories.flatMap((row) => (row.signatureKey ? [row.signatureKey] : [])),
    ];
    const badKey = keys.find((key) => !isValidKey(key) || !key.startsWith("brand/"));
    if (badKey) return fail("invalid_file", "One of the images is not a certificate upload. Upload it again.");

    const next: CertificateDesign = {
      title: parsedInput.title,
      certifies: parsedInput.certifies,
      logoKey: parsedInput.logoKey,
      signatories: parsedInput.signatories.map((row) => ({
        name: row.name,
        title: row.title,
        signatureKey: row.signatureKey,
      })),
    };

    try {
      const before = await certificateDesign();
      await writeCertificateDesign(next);

      // An image that was replaced is reclaimed rather than left readable under
      // `brand/` forever. Best-effort: a failed delete must not undo the save,
      // and the upload row staying `pending` means the cleanup tick retries it.
      const kept = new Set(designKeys(next));
      const removed = designKeys(before).filter((key) => !kept.has(key));
      const { uploads } = await collections();
      if (keys.length) {
        await uploads.updateMany(
          { key: { $in: keys } },
          { $set: { status: "confirmed", expiresAt: new Date(Date.now() + 365 * 86_400_000) } },
        );
      }
      for (const key of removed) {
        try {
          await deleteObject(key);
          await uploads.deleteOne({ key });
        } catch (error) {
          console.error("[certificate] could not reclaim a replaced image", key, error);
        }
      }

      await audit({
        actor: who.actor,
        action: "certificate.design",
        entity: "settings",
        entityId: CERTIFICATE_DESIGN_KEY,
        before,
        after: next,
      });
      revalidatePath("/admin/certificates");
      revalidatePath("/admin/certificates/design");
      return succeeded(next);
    } catch (error) {
      console.error("[certificate] design save failed", error);
      return fail("storage", "The design could not be saved. Nothing was changed.");
    }
  });

/* ── correcting one issued certificate ─────────────────────────────────── */

export const updateCertificateAction = actionClient
  .inputSchema(certificateEditSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can correct a certificate.");

    const rate = await limit(`certificate:edit:${who.session.user.id}`, 20, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many edits in a row. Wait a minute and try again.");

    // The form sends a Lagos calendar day; a UTC midnight would print one day
    // earlier on the certificate than the office chose.
    const issuedAt = new Date(`${parsedInput.issuedAt}T00:00:00+01:00`);
    if (Number.isNaN(issuedAt.getTime())) return fail("invalid_date", "That issue date could not be read.");

    const result = await updateCertificateRecord({
      id: parsedInput.id,
      holderName: parsedInput.holderName,
      programme: parsedInput.programme,
      award: parsedInput.award || null,
      issuedAt,
      actor: who.actor,
    });
    if (!result.ok) {
      return result.reason === "revoked"
        ? fail("revoked", "A withdrawn serial is a closed record. It cannot be edited — issue a new certificate instead.")
        : fail("not_found", "That certificate no longer exists.");
    }

    revalidatePath("/admin/certificates");
    revalidatePath(`/admin/certificates/${parsedInput.id}`);
    return succeeded({ serial: result.after.serial });
  });
