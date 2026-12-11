import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { audit, type Actor } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { nextCertificateSerial, randomToken } from "@/lib/refs";
import type { CertificateDoc } from "@/lib/db/types";

/** One list of award classes, shared with the edit form's schema. */
export { CERTIFICATE_AWARDS as AWARDS } from "@/lib/validation/academic";

export type VerifyResult =
  | {
      valid: true;
      holderName: string;
      programme: string;
      serial: string;
      award: string | null;
      issuedAt: Date;
      cohortName: string;
    }
  | { valid: false; reason: "unknown" | "revoked" | "blank" };

/**
 * The public lookup. It answers only whether the document is genuine and what it
 * says on its face — never the marks behind it, which would turn a verification
 * page into a way to read someone's record.
 */
export async function verifyCertificate(input: { token?: string; serial?: string }): Promise<VerifyResult> {
  const value = (input.token ?? input.serial ?? "").trim();
  if (value.length < 4) return { valid: false, reason: "blank" };

  const { certificates, cohorts } = await collections();
  const query = ObjectId.isValid(value)
    ? null
    : value.includes("/")
      ? { serial: value.toUpperCase() }
      : { verifyToken: value };
  if (!query) return { valid: false, reason: "unknown" };

  const doc = await certificates.findOne(query);
  if (!doc) return { valid: false, reason: "unknown" };
  if (doc.status === "revoked") return { valid: false, reason: "revoked" };

  const cohort = await cohorts.findOne({ _id: doc.cohortId });
  return {
    valid: true,
    holderName: doc.holderName,
    programme: doc.programme,
    serial: doc.serial,
    award: doc.award ?? null,
    issuedAt: doc.issuedAt,
    cohortName: cohort?.name ?? "",
  };
}

/** Same answer, for the owner's portal card, with the URL they would share. */
export async function certificateForStudent(userId: string): Promise<CertificateDoc | null> {
  const { certificates } = await collections();
  return certificates.findOne({ userId, status: "issued" });
}

export type IssueSummary = {
  issued: number;
  skipped: number;
  serials: string[];
};

/**
 * Mints a certificate for every released, eligible student who does not have one.
 * The unique {cohortId, userId} index is what stops a double press of the button
 * from producing two serials for the same graduate.
 */
export async function issueCohortCertificates(input: {
  cohortId: ObjectId;
  actor: Actor;
  programme?: string;
  now?: Date;
}): Promise<IssueSummary> {
  const now = input.now ?? new Date();
  const { results, certificates, cohorts, students } = await collections();
  const cohort = await cohorts.findOne({ _id: input.cohortId });
  if (!cohort) return { issued: 0, skipped: 0, serials: [] };

  const eligible = await results
    .find({ cohortId: input.cohortId, published: true, certificateEligible: true })
    .toArray();

  const summary: IssueSummary = { issued: 0, skipped: 0, serials: [] };
  for (const result of eligible) {
    const already = await certificates.findOne({
      cohortId: input.cohortId,
      userId: result.userId,
    });
    if (already) {
      summary.skipped += 1;
      continue;
    }

    const student = await students.findOne({ userId: result.userId });
    const serial = await nextCertificateSerial(cohort.certSerialFormat ?? "SOB/CERT/{year}/{seq:4}", {
      cohort: cohort.name,
      year: String(cohort.year),
    });
    const doc: CertificateDoc = {
      cohortId: input.cohortId,
      userId: result.userId,
      regId: result.regId,
      holderName: student?.fullName ?? result.regId,
      programme: input.programme ?? "School of Biodiversity · Nine-Month Certificate Programme",
      serial,
      verifyToken: randomToken(24),
      award: result.grade,
      issuedAt: now,
      issuedBy: input.actor.user.email,
      status: "issued",
    };
    try {
      const { insertedId } = await certificates.insertOne(doc);
      summary.issued += 1;
      summary.serials.push(serial);

      await notify({
        userId: result.userId,
        type: "certificate_issued",
        title: `Your certificate is issued: ${serial}`,
        body: "Download it from your record page, or share the verification link with an employer.",
        href: "/portal/results",
        dedupeKey: `certificate:${serial}`,
      });
      await audit({
        actor: input.actor,
        action: "certificate.issue",
        entity: "certificate",
        entityId: insertedId.toHexString(),
        after: { serial, regId: result.regId, cohort: cohort.name },
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) summary.skipped += 1;
      else throw error;
    }
  }

  return summary;
}

export type CertificateRow = {
  id: string;
  serial: string;
  holderName: string;
  regId: string;
  award: string | null;
  issuedAt: Date;
  status: CertificateDoc["status"];
  verifyHref: string;
};

export async function listCertificates(cohortId?: ObjectId | null): Promise<CertificateRow[]> {
  const { certificates } = await collections();
  const rows = await certificates
    .find(cohortId ? { cohortId } : {})
    .sort({ issuedAt: -1 })
    .limit(300)
    .toArray();
  return rows.map((row) => ({
    id: String(row._id),
    serial: row.serial,
    holderName: row.holderName,
    regId: row.regId,
    award: row.award ?? null,
    issuedAt: row.issuedAt,
    status: row.status,
    verifyHref: `/verify/${row.verifyToken}`,
  }));
}

export async function revokeCertificate(input: {  id: string;
  reason: string;
  actor: Actor;
}) {
  if (!ObjectId.isValid(input.id)) return null;
  const { certificates } = await collections();
  const before = await certificates.findOne({ _id: new ObjectId(input.id) });
  if (!before) return null;

  const now = new Date();
  await certificates.updateOne(
    { _id: before._id },
    { $set: { status: "revoked", revokedAt: now, revokedReason: input.reason } },
  );
  await audit({
    actor: input.actor,
    action: "certificate.revoke",
    entity: "certificate",
    entityId: String(before._id),
    before: { status: before.status },
    after: { status: "revoked", reason: input.reason },
  });
  await notify({
    userId: before.userId,
    type: "certificate_issued",
    title: `Certificate ${before.serial} has been withdrawn`,
    body: "Contact the programme office for the reason and the next step.",
    href: "/portal/results",
    dedupeKey: `certificate-revoked:${before._id!.toHexString()}`,
  });
  return before;
}

export async function certificateById(id: string): Promise<CertificateDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { certificates } = await collections();
  return certificates.findOne({ _id: new ObjectId(id) });
}

export type CertificateEditResult =
  | { ok: true; before: CertificateDoc; after: CertificateDoc }
  | { ok: false; reason: "unknown" | "revoked" };

/**
 * Corrects what is printed on the face of an issued certificate — a misspelt
 * holder, the wrong programme wording, an award restated after a review. The
 * serial and the verification token are deliberately untouchable: they are what
 * a printed copy and an employer's bookmark already point at, so changing them
 * would silently invalidate every copy in the world.
 *
 * A withdrawn serial is refused rather than edited. It is a historical record
 * that resolves to a refusal; rewriting it would launder a withdrawal into a
 * quiet correction.
 */
export async function updateCertificateRecord(input: {
  id: string;
  holderName: string;
  programme: string;
  award: string | null;
  issuedAt: Date;
  actor: Actor;
}): Promise<CertificateEditResult> {
  if (!ObjectId.isValid(input.id)) return { ok: false, reason: "unknown" };
  const { certificates } = await collections();
  const before = await certificates.findOne({ _id: new ObjectId(input.id) });
  if (!before) return { ok: false, reason: "unknown" };
  if (before.status === "revoked") return { ok: false, reason: "revoked" };

  const after: CertificateDoc = {
    ...before,
    holderName: input.holderName,
    programme: input.programme,
    award: input.award,
    issuedAt: input.issuedAt,
  };
  await certificates.updateOne(
    { _id: before._id },
    {
      $set: {
        holderName: after.holderName,
        programme: after.programme,
        award: after.award,
        issuedAt: after.issuedAt,
      },
    },
  );
  await audit({
    actor: input.actor,
    action: "certificate.update",
    entity: "certificate",
    entityId: String(before._id),
    before: {
      holderName: before.holderName,
      programme: before.programme,
      award: before.award ?? null,
      issuedAt: before.issuedAt,
    },
    after: {
      holderName: after.holderName,
      programme: after.programme,
      award: after.award ?? null,
      issuedAt: after.issuedAt,
    },
  });
  return { ok: true, before, after };
}

/** Only the holder-facing fields, so the portal never renders a token it does not need. */export function certificateCard(cert: CertificateDoc) {
  return {
    serial: cert.serial,
    holderName: cert.holderName,
    programme: cert.programme,
    award: cert.award ?? null,
    issuedAt: cert.issuedAt,
    verifyHref: `/verify/${cert.verifyToken}`,
  };
}
