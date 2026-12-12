import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { randomToken, applicationRef, nextSequence } from "@/lib/refs";
import { mintStudentRegId } from "@/lib/services/students";
import type { ApplicationDoc, ApplicationStatus, CohortDoc, UploadDoc } from "@/lib/db/types";
import type { FileKind } from "@/lib/storage/files";
import { sendEmail } from "@/lib/email/send";
import { AdmissionEmail, ApplicationReceivedEmail, DecisionEmail } from "@/emails/admissions";
import { audit } from "@/lib/audit";
import type { Actor } from "@/lib/audit";
import { programmeSetting } from "@/lib/services/programme";
import { formatWat } from "@/lib/utils";
import type { ApplicationInput } from "@/lib/validation/application";

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const DAY = 86_400_000;
const HOUR = 3_600_000;

export type SubmitResult =
  | { ok: true; ref: string; submittedAt: Date }
  | { ok: false; code: "closed" | "duplicate" | "uploads" | "storage"; message: string };

/* ── Registration window ────────────────────────────────────────────────── */

export type RegistrationState = {
  open: boolean;
  cohort: CohortDoc | null;
  closesAt: Date | null;
  opensAt: Date | null;
  reason: "open" | "not_started" | "closed" | "no_cohort";
};

/**
 * The countdown on the public page and the gate on the submit action both read
 * this, so a client cannot post an application after the deadline by replaying a
 * form it loaded while the window was still open.
 */
export async function registrationState(now = new Date()): Promise<RegistrationState> {
  const { cohorts } = await collections();
  const cohort = await cohorts
    .find({ status: { $in: ["open", "active", "draft"] }, archivedAt: null })
    .sort({ year: -1 })
    .limit(1)
    .next();
  if (!cohort) {
    return { open: false, cohort: null, closesAt: null, opensAt: null, reason: "no_cohort" };
  }
  if (cohort.status === "draft") {
    return {
      open: false,
      cohort,
      closesAt: cohort.regCloseAt,
      opensAt: cohort.regOpenAt,
      reason: "not_started",
    };
  }
  const open = cohort.regOpenAt <= now && now <= cohort.regCloseAt;
  return {
    open,
    cohort,
    closesAt: cohort.regCloseAt,
    opensAt: cohort.regOpenAt,
    reason: open ? "open" : "closed",
  };
}

/* ── Uploads ────────────────────────────────────────────────────────────── */

export type UploadOwner = { type: "anon"; token: string } | { type: "user"; id: string };

/** File purpose (what the rules allow) is narrower than record type (what owns the blob). */
const OWNER_TYPE: Record<FileKind, UploadDoc["ownerType"]> = {
  olevel: "application",
  passport: "application",
  avatar: "avatar",
  submission: "submission",
  material: "material",
};

function ownerKey(owner: UploadOwner) {
  return owner.type === "anon" ? `anon:${owner.token}` : `user:${owner.id}`;
}

/**
 * Books a slot in the private bucket and remembers it as `pending`. Until a
 * record claims the key it is invisible to every reader, and the sweep job
 * deletes anything a browser abandoned mid-upload.
 */
export async function reserveUpload(input: {
  kind: FileKind;
  filename: string;
  mime: string;
  bytes: number;
  owner: UploadOwner;
}) {
  const { uploads } = await collections();
  const { newKey, presignUpload } = await import("@/lib/storage");
  const key = newKey(`${input.kind}-${input.owner.type}`, input.filename);
  const presigned = await presignUpload({ key, mime: input.mime, bytes: input.bytes });
  await uploads.insertOne({
    key,
    ownerType: OWNER_TYPE[input.kind],
    ownerId: null,
    uploadedBy: ownerKey(input.owner),
    filename: input.filename,
    mime: input.mime,
    bytes: input.bytes,
    sha256: "",
    status: "pending",
    expiresAt: new Date(Date.now() + 24 * HOUR),
    createdAt: new Date(),
  });
  return presigned;
}

/** Marks reserved keys as owned by a record, so they survive the orphan sweep. */
export async function claimUploads(keys: string[], owner: UploadOwner, ownerId: string) {
  const { uploads } = await collections();
  const result = await uploads.updateMany(
    { key: { $in: keys }, uploadedBy: ownerKey(owner), status: "pending" },
    { $set: { status: "confirmed", ownerId } },
  );
  return result.modifiedCount;
}

export type UploadPreview =
  | { ok: true; url: string; filename: string; mime: string; expiresAt: number }
  | { ok: false; message: string };

/**
 * A short inline link to one of the caller's own uploads, for the preview before
 * submission. Ownership is read from the uploads row, not from the form: a key
 * typed into the request cannot reach somebody else's certificate.
 */
export async function previewUpload(key: string, owner: UploadOwner): Promise<UploadPreview> {
  const { uploads } = await collections();
  const row = await uploads.findOne({
    key,
    uploadedBy: ownerKey(owner),
    status: { $in: ["pending", "confirmed"] },
  });
  if (!row) return { ok: false, message: "That file is not attached to this application." };
  if (row.status === "pending" && row.expiresAt.getTime() < Date.now()) {
    return { ok: false, message: "That upload expired before it was submitted. Attach it again." };
  }
  const { signedDownloadUrl } = await import("@/lib/storage");
  const url = await signedDownloadUrl(row.key, row.filename, 120, "inline");
  return { ok: true, url, filename: row.filename, mime: row.mime, expiresAt: Date.now() + 120_000 };
}

/* ── Submit ─────────────────────────────────────────────────────────────── */

export async function submitApplication(
  input: ApplicationInput & { idempotencyKey: string },
  owner: UploadOwner,
): Promise<SubmitResult> {
  const state = await registrationState();
  if (!state.open || !state.cohort) {
    return {
      ok: false,
      code: "closed",
      message:
        state.reason === "not_started"
          ? "Applications for this cohort have not opened yet."
          : "The registration window has closed for this cohort.",
    };
  }
  const cohort = state.cohort;
  const { applications, idempotency, uploads } = await collections();

  const prior = await idempotency.findOne({ _id: `apply:${input.idempotencyKey}` });
  if (prior?.state === "completed") {
    return (prior.result ?? { ok: false, code: "storage", message: "Replay lost" }) as SubmitResult;
  }

  // The unique index is the real guarantee; this read only produces a kinder message.
  const existing = await applications.findOne({ email: input.email, cohortId: cohort._id! });
  if (existing) {
    return {
      ok: false,
      code: "duplicate",
      message: `We already have an application from ${input.email} for this cohort. Track it with your reference ${existing.ref}.`,
    };
  }

  const keys = [input.olevel.key, input.photo.key];
  const docs = await uploads
    .find({ key: { $in: keys }, uploadedBy: ownerKey(owner) })
    .toArray();
  if (docs.length !== keys.length) {
    return {
      ok: false,
      code: "uploads",
      message: "One of your files did not finish uploading. Please attach them again.",
    };
  }
  for (const doc of docs) {
    if (doc.expiresAt.getTime() < Date.now()) {
      return { ok: false, code: "uploads", message: "Your upload expired before submitting. Please re-attach it." };
    }
  }

  const seq = await nextSequence(`application:${cohort._id!.toHexString()}`);
  const ref = applicationRef(cohort.name, seq);
  const now = new Date();

  const doc: ApplicationDoc = {
    ref,
    cohortId: cohort._id!,
    fullName: input.fullName,
    email: input.email.toLowerCase(),
    phone: input.phone,
    whatsapp: input.whatsapp || null,
    country: input.country,
    city: input.city,
    dob: input.dob,
    qualification: input.qualification,
    reason: input.reason,
    olevel: pickAttachment(input.olevel, docs),
    photo: pickAttachment(input.photo, docs),
    consent: true,
    status: "submitted",
    submittedAt: now,
    updatedAt: now,
  };

  try {
    await applications.insertOne(doc);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return {
        ok: false,
        code: "duplicate",
        message: `We already have an application from ${input.email} for this cohort.`,
      };
    }
    throw error;
  }

  const applicationId = doc._id!.toHexString();
  await claimUploads(keys, owner, applicationId);

  const settings = await programmeSetting();
  await sendEmail({
    to: doc.email,
    subject: `Application received — ${ref}`,
    template: "application_received",
    react: ApplicationReceivedEmail({
      recipientName: doc.fullName,
      ref,
      reviewNote: `Our panel reviews applications as they arrive and you will hear from us within fourteen days. ${settings.contactEmail} is the address to reach if something looks wrong on this email.`,
      trackUrl: `${appUrl()}/track?ref=${encodeURIComponent(ref)}`,
    }),
  });

  const result: SubmitResult = { ok: true, ref, submittedAt: now };
  await idempotency.updateOne(
    { _id: `apply:${input.idempotencyKey}` },
    { $set: { state: "completed", result } },
    { upsert: true },
  );
  return result;
}

function pickAttachment(
  attached: ApplicationInput["olevel"],
  docs: UploadDoc[],
): ApplicationDoc["olevel"] {
  const doc = docs.find((d) => d.key === attached.key);
  return {
    key: attached.key,
    filename: doc?.filename ?? attached.filename,
    mime: doc?.mime ?? attached.mime,
    bytes: doc?.bytes ?? attached.bytes,
    uploadedAt: doc?.createdAt ?? new Date(),
  };
}

/* ── Reading ────────────────────────────────────────────────────────────── */

export type ApplicationView = {
  id: string;
  ref: string;
  fullName: string;
  email: string;
  status: ApplicationStatus;
  submittedAt: Date;
  qualification: string;
  country: string;
  city: string;
  reviewedAt: Date | null;
  decisionNote: string | null;
};

function toView(doc: ApplicationDoc): ApplicationView {
  return {
    id: doc._id!.toHexString(),
    ref: doc.ref,
    fullName: doc.fullName,
    email: doc.email,
    status: doc.status,
    submittedAt: doc.submittedAt,
    qualification: doc.qualification,
    country: doc.country,
    city: doc.city,
    reviewedAt: doc.reviewedAt ?? null,
    decisionNote: doc.decisionNote ?? null,
  };
}

/**
 * The reference as a case-insensitive regex. The receipt prints the cohort's own
 * casing — legacy refs carry a space ("Cohort 2027/A003"), current ones do not
 * ("Cohort2027/A004") — and the applicant may type either shape. Whitespace is
 * therefore optional between every character, on the stored side too, and the
 * user's characters are escaped so `/` or `(` cannot act as syntax.
 */
export function refLookupPattern(ref: string) {
  return ref
    .trim()
    .replace(/\s+/g, "")
    .split("")
    .map(escapeRegex)
    .join("\\s*");
}

/**
 * Tracking needs both the reference and the address, and the comparison is exact.
 * A reference alone would let anyone walk the sequence and read other people's
 * admission status.
 */
export async function trackApplication(ref: string, email: string) {
  const { applications } = await collections();
  const doc = await applications.findOne({
    ref: { $regex: `^${refLookupPattern(ref)}$`, $options: "i" },
    email: email.trim().toLowerCase(),
  });
  if (!doc) return null;
  return {
    ref: doc.ref,
    fullName: doc.fullName,
    status: doc.status,
    submittedAt: doc.submittedAt,
    reviewedAt: doc.reviewedAt ?? null,
    /** Deliberately not the panel's internal notes — only what the applicant was told. */
    decisionNote: doc.decisionNote ?? null,
  };
}

export type ListFilter = {
  status?: ApplicationStatus | "all";
  cohortId?: string;
  q?: string;
  page?: number;
  perPage?: number;
};

export async function listApplications(filter: ListFilter) {
  const { applications } = await collections();
  const page = Math.max(1, filter.page ?? 1);
  const perPage = Math.min(50, Math.max(5, filter.perPage ?? 20));
  const query: Record<string, unknown> = {};
  if (filter.status && filter.status !== "all") query.status = filter.status;
  if (filter.cohortId && ObjectId.isValid(filter.cohortId)) {
    query.cohortId = new ObjectId(filter.cohortId);
  }
  if (filter.q?.trim()) {
    // Anchored on the fields that have an index-friendly prefix; a leading `.*`
    // regex would table-scan the whole collection on every keystroke.
    const rx = new RegExp(escapeRegex(filter.q.trim()), "i");
    query.$or = [{ ref: rx }, { fullName: rx }, { email: rx }, { city: rx }];
  }
  const [rows, total] = await Promise.all([
    applications
      .find(query)
      .sort({ submittedAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray(),
    applications.countDocuments(query),
  ]);
  return { rows: rows.map(toView), total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function applicationCounts(cohortId?: ObjectId) {
  const { applications } = await collections();
  const match = cohortId ? { cohortId } : {};
  const rows = await applications
    .aggregate([{ $match: match }, { $group: { _id: "$status", n: { $sum: 1 } } }])
    .toArray();
  const counts: Record<string, number> = { all: 0 };
  for (const row of rows) {
    counts[row._id as string] = row.n as number;
    counts.all += row.n as number;
  }
  return counts as Record<ApplicationStatus | "all", number> & { all: number };
}

export async function findApplication(id: string): Promise<ApplicationDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { applications } = await collections();
  return applications.findOne({ _id: new ObjectId(id) });
}

/* ── Decisions ──────────────────────────────────────────────────────────── */

export type Decision = "admitted" | "rejected" | "waitlisted" | "shortlisted" | "under_review";

export type DecideResult =
  | { ok: true; regId?: string }
  | { ok: false; code: string; message: string };

/**
 * Admitting a student is the one decision with side effects: it mints the
 * registration number, opens a single-use activation invitation and emails it.
 * Everything is written before the email is queued, and the email wrapper never
 * throws, so a provider outage cannot leave the admission half-applied.
 */
export async function decideApplication(
  actor: Actor,
  input: { applicationId: string; decision: Decision; note?: string; sendEmail?: boolean },
): Promise<DecideResult> {
  const application = await findApplication(input.applicationId);
  if (!application) return { ok: false, code: "not_found", message: "That application no longer exists." };

  const before: Partial<ApplicationDoc> = { status: application.status, decisionNote: application.decisionNote };
  const { applications, invitations, cohorts } = await collections();
  const now = new Date();
  const note = input.note?.trim() || null;
  const patch: Partial<ApplicationDoc> = {
    status: applicationToStatus(input.decision),
    decisionNote: note,
    updatedAt: now,
  };

  let regId: string | undefined;

  if (input.decision === "admitted") {
    if (application.studentUserId) {
      return { ok: false, code: "already", message: `${application.fullName} has already been admitted.` };
    }
    const cohort = await cohorts.findOne({ _id: application.cohortId });
    if (!cohort) return { ok: false, code: "cohort", message: "The cohort for this application is missing." };

    regId = await mintStudentRegId(cohort);
    patch.regId = regId;

    // Invalidate any earlier, unused invitation for the same address.
    await invitations.deleteMany({ email: application.email, acceptedAt: null });
    await invitations.insertOne({
      token: randomToken(24),
      email: application.email,
      name: application.fullName,
      cohortId: application.cohortId,
      regId,
      applicationId: application._id!,
      invitedBy: actor.user.id,
      expiresAt: new Date(now.getTime() + 14 * DAY),
      acceptedAt: null,
      createdAt: now,
    });
  }

  patch.decidedBy = actor.user.id;
  patch.decidedAt = now;

  await applications.updateOne({ _id: application._id! }, { $set: patch });
  await audit({
    actor,
    action: `application.${input.decision}`,
    entity: "application",
    entityId: application._id!.toHexString(),
    before,
    after: { status: patch.status, regId, note },
    // The application document is an identity package — name, address, date of
    // birth, certificate. The audit row records that a decision happened, not what
    // was in the file.
    redact: true,
  });

  if (input.sendEmail !== false) {
    await sendDecisionEmail(application, input.decision, regId, note);
  }
  return { ok: true, regId };
}

function applicationToStatus(decision: Decision): ApplicationStatus {
  return decision === "shortlisted" ? "shortlisted" : decision === "under_review" ? "under_review" : decision;
}

async function sendDecisionEmail(
  application: ApplicationDoc,
  decision: Decision,
  regId?: string,
  note?: string | null,
) {
  const trackUrl = `${appUrl()}/track?ref=${encodeURIComponent(application.ref)}&email=${encodeURIComponent(application.email)}`;
  const { cohorts, invitations } = await collections();

  if (decision === "admitted" && regId) {
    const cohort = await cohorts.findOne({ _id: application.cohortId });
    const invite = await invitations.findOne({ email: application.email, acceptedAt: null });
    await sendEmail({
      to: application.email,
      subject: `Admitted — ${application.fullName.split(" ")[0]}, your School of Biodiversity place`,
      template: "admission",
      react: AdmissionEmail({
        recipientName: application.fullName,
        regId,
        activateUrl: `${appUrl()}/activate?token=${invite?.token ?? ""}`,
        cohortName: cohort?.name ?? "the 2027 cohort",
        // The programme dates are set and read in Africa/Lagos; `toDateString()`
        // renders in the server's zone (UTC in production), which turned a
        // Lagos midnight start into "Sunday, 31 January" instead of Monday, 1 February.
        startsOn: cohort
          ? formatWat(cohort.startsAt, {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })
          : "the date in your offer",
      }),
    });
    return;
  }

  const copy =
    decision === "rejected"
      ? {
          title: "Your application to the School of Biodiversity",
          intro:
            "Thank you for taking the time to apply. After careful review the panel is unable to offer you a place in this cohort.",
        }
      : decision === "waitlisted"
        ? {
            title: "You are on our waitlist",
            intro:
              "The panel has reviewed your application and placed you on the waitlist for this cohort. Places open as admitted students decline, and we write to you in order.",
          }
        : {
            title: "Your application has moved forward",
            intro: "Your application has moved to the next stage of review. No action is needed from you.",
          };

  await sendEmail({
    to: application.email,
    subject: copy.title,
    template: `decision:${decision}`,
    react: DecisionEmail({
      recipientName: application.fullName,
      title: copy.title,
      intro: copy.intro,
      body: note ?? "",
      trackUrl,
    }),
  });
}
