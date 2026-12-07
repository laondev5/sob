import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { signedDownloadUrl, storageDriver } from "@/lib/storage";
import { certificateCard, certificateForStudent } from "@/lib/services/certificates";
import { studentScope } from "@/lib/services/students";
import type { ApplicationDoc, StudentDoc, UploadDoc, UserDoc } from "@/lib/db/types";

/** A signed link is only good for five minutes; the row says so in the same words. */
export const DOWNLOAD_TTL_SEC = 300;

/* ── Application that admitted this student ─────────────────────────────── */

const DECISION_LABEL = {
  submitted: "Received",
  under_review: "Under review",
  shortlisted: "Shortlisted",
  admitted: "Admitted",
  rejected: "Not selected",
  waitlisted: "Waitlisted",
} as const;

export type ProfileApplication = {
  ref: string;
  status: keyof typeof DECISION_LABEL;
  decisionLabel: string;
  submittedAt: Date;
  decidedAt: Date | null;
  /** What the student told us when they applied. Shown back to them, never to anyone else. */
  fullName: string;
  phone: string;
  whatsapp: string | null;
  city: string;
  country: string;
  dob: Date;
  qualification: string;
};

/**
 * `applications.studentUserId` is stamped at activation (see
 * `completeActivation`), which is the only reliable pointer from a student back
 * to the file they were admitted from — the registration number lives on three
 * different documents and matches none of them exactly. The cohort is the
 * fallback for an account admitted before that link existed.
 */
async function admittedApplication(
  userId: string,
  cohortId: ObjectId,
): Promise<{ doc: ApplicationDoc | null; via: "user" | "cohort" | "none" }> {
  const { applications } = await collections();
  const direct = await applications.findOne({ studentUserId: userId });
  if (direct) return { doc: direct, via: "user" };
  const byCohort = await applications.findOne({ cohortId, email: { $exists: true } });
  return { doc: byCohort, via: byCohort ? "cohort" : "none" };
}

function toProfileApplication(doc: ApplicationDoc): ProfileApplication {
  return {
    ref: doc.ref,
    status: doc.status,
    decisionLabel: DECISION_LABEL[doc.status] ?? doc.status,
    submittedAt: doc.submittedAt,
    decidedAt: doc.decidedAt ?? doc.reviewedAt ?? null,
    fullName: doc.fullName,
    phone: doc.phone,
    whatsapp: doc.whatsapp ?? null,
    city: doc.city,
    country: doc.country,
    dob: doc.dob,
    qualification: doc.qualification,
  };
}

/* ── Documents the student owns ─────────────────────────────────────────── */

export type ProfileFile = {
  key: string;
  filename: string;
  mime: string;
  bytes: number;
  uploadedAt: Date;
  label: string;
  url: string | null;
  expiresAt: number | null;
  reason: "ok" | "expired" | "missing";
};

const OWNER_LABEL: Record<UploadDoc["ownerType"], string> = {
  application: "Application document",
  submission: "Assignment upload",
  avatar: "Profile photo",
  material: "Class material",
  publication: "News image",
};

/** Human-readable size without a dependency; a raw byte count is not readable. */
export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Only ever called with the session's own user id. Files are listed by
 * `uploadedBy`, the one field that records who actually attached them, so a
 * student cannot be handed a classmate's O'Level certificate because they share
 * a cohort.
 */
async function ownedFiles(userId: string): Promise<ProfileFile[]> {
  const rows = await ownedUploads(userId);
  return Promise.all(rows.map((row) => baseFile(row)));
}

/** Newest first, capped: a student's own files, keyed by who attached them. */
async function ownedUploads(userId: string) {
  const { uploads } = await collections();
  return uploads
    .find({ uploadedBy: `user:${userId}`, status: { $in: ["confirmed", "pending"] } })
    .sort({ createdAt: -1 })
    .limit(12)
    .toArray();
}

async function baseFile(row: UploadDoc): Promise<ProfileFile> {
  const past = row.expiresAt.getTime() < Date.now();
  const base = {
    key: row.key,
    filename: row.filename,
    mime: row.mime,
    bytes: row.bytes,
    uploadedAt: row.createdAt,
    label: OWNER_LABEL[row.ownerType] ?? "Document",
  };
  // A swept object is gone from the bucket; handing out a URL that 404s would be
  // worse than saying plainly that the file is no longer held.
  if (row.status === "swept") {
    return { ...base, url: null, expiresAt: null, reason: "missing" };
  }
  try {
    const url = await signedDownloadUrl(row.key, row.filename, DOWNLOAD_TTL_SEC);
    return {
      ...base,
      url,
      expiresAt: Date.now() + DOWNLOAD_TTL_SEC * 1000,
      reason: past ? "expired" : "ok",
    };
  } catch (error) {
    console.error("[profile] signed link failed", error);
    return { ...base, url: null, expiresAt: null, reason: "missing" };
  }
}

/** Re-mints every link on the list. Used by the refresh button when one goes stale. */
export async function refreshProfileFiles(userId: string): Promise<ProfileFile[]> {
  return ownedFiles(userId);
}

/* ── The assembled profile ──────────────────────────────────────────────── */

export type ProfileData = {
  student: StudentDoc | null;
  user: Pick<UserDoc, "name" | "email" | "createdAt"> | null;
  cohortName: string | null;
  cohortStatus: string | null;
  application: ProfileApplication | null;
  /** True when the application row was matched by cohort rather than by the account. */
  applicationGuessed: boolean;
  files: ProfileFile[];
  certificate: ReturnType<typeof certificateCard> | null;
  certificateRevoked: boolean;
  storageReady: boolean;
};

export async function loadProfile(userId: string): Promise<ProfileData> {
  const scope = await studentScope(userId);
  const { users, certificates, applications } = await collections();
  const [user, cert] = await Promise.all([
    ObjectId.isValid(userId) ? users.findOne({ _id: new ObjectId(userId) }) : Promise.resolve(null),
    certificateForStudent(userId),
  ]);

  let application: ProfileApplication | null = null;
  let applicationGuessed = false;
  if (scope) {
    const found = await admittedApplication(userId, scope.cohortId);
    if (found.doc) {
      application = toProfileApplication(found.doc);
      applicationGuessed = found.via === "cohort";
    }
  } else {
    // No cohort assigned yet — the account link still tells us what they applied for.
    const byUser = await applications.findOne({ studentUserId: userId });
    if (byUser) application = toProfileApplication(byUser);
  }

  const files = await ownedFiles(userId);

  return {
    student: scope?.student ?? null,
    user: user ? { name: user.name, email: user.email, createdAt: user.createdAt } : null,
    cohortName: scope?.cohort?.name ?? null,
    cohortStatus: scope?.cohort?.status ?? null,
    application,
    applicationGuessed,
    files,
    certificate: cert ? certificateCard(cert) : null,
    certificateRevoked: cert?.status === "revoked",
    storageReady: storageDriver() === "s3",
  };
}
