"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit, type Actor } from "@/lib/audit";
import { collections } from "@/lib/db/collections";
import type { ApplicationAttachment, ApplicationDoc, Role, StudentDoc } from "@/lib/db/types";
import { sendEmail } from "@/lib/email/send";
import { AdmissionEmail } from "@/emails/admissions";
import { notify } from "@/lib/notifications";
import { limit } from "@/lib/rate-limit";
import { nextSequence, randomToken, applicationRef } from "@/lib/refs";
import { removeStudentAccount } from "@/lib/services/student-removal";
import { mintStudentRegId } from "@/lib/services/students";
import { guardRole, roleOf } from "@/lib/session";
import { deleteObject } from "@/lib/storage";
import { objectId } from "@/lib/validation/academic";
import { adminApplicationSchema } from "@/lib/validation/application";
import { formatWat } from "@/lib/utils";

/**
 * Admin create/update/delete for the two people records: applications and
 * students. Reading them was already here; this file is the rest of the CRUD.
 *
 * The rules that matter are server-side because a form is not a permission:
 *  - `admin` writes, `super_admin` deletes — the same split as cohorts.
 *  - An application that has become a student is not deletable: it is the
 *    admission record, and its name/email feed the student's sign-in account.
 *  - A student with a certificate is not deletable and cannot have their
 *    registration number re-minted: an employer may already have verified it.
 *  - Every write leaves an audit row. Identity payloads are redacted, so the log
 *    records that a change happened without becoming a second copy of the file.
 */

const WRITE_ROLES: Role[] = ["admin", "super_admin"];
const DAY = 86_400_000;
const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

async function writer() {
  const session = await guardRole(...WRITE_ROLES);
  if (!session) return null;
  const actor: Actor = { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } };
  return { id: session.user.id, actor };
}

function duplicateKey(error: unknown): string | null {
  const e = error as { code?: number; keyValue?: Record<string, unknown> };
  if (e?.code !== 11000) return null;
  const [field] = Object.entries(e.keyValue ?? {})[0] ?? [];
  return String(field ?? "");
}

function revalidatePeople(applicationId?: string, userId?: string) {
  revalidatePath("/admin/applications");
  revalidatePath("/admin/students");
  revalidatePath("/admin");
  if (applicationId) revalidatePath(`/admin/applications/${applicationId}`);
  if (userId) revalidatePath(`/admin/students/${userId}`);
}

function emptyAttachment(): ApplicationAttachment {
  return { key: "", filename: "", mime: "", bytes: 0, uploadedAt: new Date() };
}

/**
 * A document the admin attached through this screen. Checked against the upload
 * reservation, not taken on trust from the form: the key has to exist, belong to
 * this staff member, and still be inside its 24-hour window.
 */
async function verifiedAttachment(
  input: z.infer<typeof adminApplicationSchema>["olevel"],
  uploaderId: string,
): Promise<{ ok: true; value: ApplicationAttachment } | { ok: false; message: string }> {
  if (!input?.key) return { ok: true, value: emptyAttachment() };
  const { uploads } = await collections();
  const row = await uploads.findOne({ key: input.key, uploadedBy: `user:${uploaderId}` });
  if (!row) {
    return { ok: false, message: "That document was not uploaded through this screen. Attach it again." };
  }
  if (row.status === "pending" && row.expiresAt.getTime() < Date.now()) {
    return { ok: false, message: "That upload expired before you saved. Attach it again." };
  }
  return {
    ok: true,
    value: { key: row.key, filename: row.filename, mime: row.mime, bytes: row.bytes, uploadedAt: row.createdAt },
  };
}

async function claim(keys: string[], uploaderId: string, ownerId: string) {
  const live = keys.filter(Boolean);
  if (live.length === 0) return;
  const { uploads } = await collections();
  await uploads.updateMany(
    { key: { $in: live }, uploadedBy: `user:${uploaderId}`, status: "pending" },
    { $set: { status: "confirmed", ownerId } },
  );
}

async function dropDocuments(keys: string[]) {
  const live = keys.filter(Boolean);
  if (live.length === 0) return;
  const { uploads } = await collections();
  await uploads.deleteMany({ key: { $in: live } });
  await Promise.all(live.map((key) => deleteObject(key).catch(() => undefined)));
}

/* ── Applications ───────────────────────────────────────────────────────── */

export type SaveApplicantResult = { id: string; ref: string; created: boolean };

export const createApplicationAction = actionClient
  .inputSchema(adminApplicationSchema)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can record an application.");

    const rate = await limit(`people:${who.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of records at once. Give it a minute.");

    const { cohorts, applications } = await collections();
    if (!ObjectId.isValid(parsedInput.cohortId)) return fail("cohort", "Choose a cohort for this applicant.");
    const cohort = await cohorts.findOne({ _id: new ObjectId(parsedInput.cohortId) });
    if (!cohort) return fail("cohort", "That cohort no longer exists. Reload and pick another.");

    const email = parsedInput.email.toLowerCase();
    const existing = await applications.findOne({ email, cohortId: cohort._id! });
    if (existing) {
      return fail(
        "duplicate",
        `${email} already has an application for ${cohort.name} — reference ${existing.ref}. Open that one instead of recording a second.`,
      );
    }

    const [olevel, photo] = await Promise.all([
      verifiedAttachment(parsedInput.olevel, who.id),
      verifiedAttachment(parsedInput.photo, who.id),
    ]);
    if (!olevel.ok) return fail("uploads", olevel.message);
    if (!photo.ok) return fail("uploads", photo.message);

    const seq = await nextSequence(`application:${cohort._id!.toHexString()}`);
    const ref = applicationRef(cohort.name, seq);
    const now = new Date();
    const doc: ApplicationDoc = {
      ref,
      cohortId: cohort._id!,
      fullName: parsedInput.fullName,
      email,
      phone: parsedInput.phone,
      whatsapp: parsedInput.whatsapp || null,
      country: parsedInput.country,
      city: parsedInput.city,
      dob: parsedInput.dob,
      qualification: parsedInput.qualification,
      reason: parsedInput.reason,
      olevel: olevel.value,
      photo: photo.value,
      consent: true,
      status: "submitted",
      reviewNotes: parsedInput.note ? `Recorded by the office: ${parsedInput.note}` : "Recorded by the office.",
      submittedAt: now,
      updatedAt: now,
    };

    try {
      await applications.insertOne(doc);
    } catch (error) {
      const field = duplicateKey(error);
      if (field === "email") {
        return fail("duplicate", `An application for ${email} in this cohort was created a moment ago. Reload the queue.`);
      }
      if (field === "ref") {
        return fail("ref", "The reference number collided with an existing one. Press save again.");
      }
      console.error("[people] application insert failed", error);
      return fail("storage", "The application could not be saved. Nothing you typed is lost — press save again.");
    }

    const id = doc._id!.toHexString();
    await claim([doc.olevel.key, doc.photo.key], who.id, id);
    await audit({
      actor: who.actor,
      action: "application.record",
      entity: "application",
      entityId: id,
      after: { ref, cohortId: parsedInput.cohortId, status: "submitted" },
      redact: true,
    });
    revalidatePeople(id);
    return succeeded<SaveApplicantResult>({ id, ref, created: true });
  });

export const updateApplicationAction = actionClient
  .inputSchema(adminApplicationSchema.omit({ cohortId: true }).extend({ id: objectId }))
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can edit an application.");

    const rate = await limit(`people:${who.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of saves at once. Give it a minute.");

    const { applications } = await collections();
    const existing = await applications.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!existing) return fail("not_found", "That application no longer exists. Reload the queue.");

    const email = parsedInput.email.toLowerCase();
    const emailChanged = email !== existing.email;
    if (emailChanged && existing.studentUserId) {
      return fail(
        "linked",
        `${existing.fullName} signs in with ${existing.email}. Changing the application address after admission would leave the student account on the old one — edit it on their student record instead.`,
      );
    }
    if (emailChanged) {
      const clash = await applications.findOne({
        email,
        cohortId: existing.cohortId,
        _id: { $ne: existing._id! },
      });
      if (clash) {
        return fail("duplicate", `${email} already has an application in this cohort — reference ${clash.ref}.`);
      }
    }

    // `null` is the form saying the document was removed; omitting the field
    // leaves it alone. A key different from the stored one is a replacement and
    // has to be checked against this admin's reservation. The stored key belongs
    // to whoever uploaded it originally — usually the applicant — and is not
    // this session's to verify.
    const olevelUpload = parsedInput.olevel?.key && parsedInput.olevel.key !== existing.olevel.key
      ? await verifiedAttachment(parsedInput.olevel, who.id)
      : null;
    const photoUpload = parsedInput.photo?.key && parsedInput.photo.key !== existing.photo.key
      ? await verifiedAttachment(parsedInput.photo, who.id)
      : null;
    if (olevelUpload && !olevelUpload.ok) return fail("uploads", olevelUpload.message);
    if (photoUpload && !photoUpload.ok) return fail("uploads", photoUpload.message);

    const nextOlevel =
      parsedInput.olevel === null ? emptyAttachment() : olevelUpload?.ok ? olevelUpload.value : existing.olevel;
    const nextPhoto =
      parsedInput.photo === null ? emptyAttachment() : photoUpload?.ok ? photoUpload.value : existing.photo;
    const replaced = [
      nextOlevel.key !== existing.olevel.key ? existing.olevel.key : "",
      nextPhoto.key !== existing.photo.key ? existing.photo.key : "",
    ];

    const now = new Date();
    const patch: Partial<ApplicationDoc> = {
      fullName: parsedInput.fullName,
      email,
      phone: parsedInput.phone,
      whatsapp: parsedInput.whatsapp || null,
      country: parsedInput.country,
      city: parsedInput.city,
      dob: parsedInput.dob,
      qualification: parsedInput.qualification,
      reason: parsedInput.reason,
      olevel: nextOlevel,
      photo: nextPhoto,
      updatedAt: now,
    };

    try {
      await applications.updateOne({ _id: existing._id! }, { $set: patch });
    } catch (error) {
      if (duplicateKey(error) === "email") {
        return fail("duplicate", `${email} already has an application in this cohort.`);
      }
      console.error("[people] application update failed", error);
      return fail("storage", "The changes could not be saved. Nothing you typed is lost — press save again.");
    }

    await claim([nextOlevel.key, nextPhoto.key], who.id, parsedInput.id);
    await dropDocuments(replaced);

    // The roster, the portal header and the sign-in account all read these copies.
    if (existing.studentUserId) {
      const changed: string[] = [];
      if (patch.fullName !== existing.fullName) changed.push("fullName");
      if (changed.length > 0) await syncStudentIdentity(existing.studentUserId, { name: patch.fullName });
    }

    await audit({
      actor: who.actor,
      action: "application.update",
      entity: "application",
      entityId: parsedInput.id,
      after: { ref: existing.ref, changed: changedFields(existing, patch) },
      redact: true,
    });
    revalidatePeople(parsedInput.id, existing.studentUserId ?? undefined);
    return succeeded<SaveApplicantResult>({ id: parsedInput.id, ref: existing.ref, created: false });
  });

const deleteApplicationInput = z.object({ id: objectId, confirmRef: z.string().trim().min(1).max(60) });

export const deleteApplicationAction = actionClient
  .inputSchema(deleteApplicationInput)
  .action(async ({ parsedInput }) => {
    const session = await guardRole("super_admin");
    if (!session) {
      return fail("forbidden", "Only a super admin can delete an application. Ask one of them to do it.");
    }
    const who = { id: session.user.id, actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } } as Actor };
    const rate = await limit(`people-delete:${who.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of deletions at once. Reload the queue.");

    const { applications, invitations } = await collections();
    const existing = await applications.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!existing) return fail("not_found", "That application has already been deleted.");

    if (parsedInput.confirmRef.trim().toUpperCase() !== existing.ref.toUpperCase()) {
      return fail("ref_mismatch", `Type the reference exactly — “${existing.ref}” — to delete it.`);
    }
    if (existing.studentUserId) {
      return fail(
        "has_student",
        `${existing.fullName} is an enrolled student; this application is the record they were admitted on. Delete the student record first if they must be removed.`,
      );
    }

    await invitations.deleteMany({ applicationId: existing._id! });
    await dropDocuments([existing.olevel.key, existing.photo.key]);
    await applications.deleteOne({ _id: existing._id! });

    await audit({
      actor: who.actor,
      action: "application.delete",
      entity: "application",
      entityId: parsedInput.id,
      before: { ref: existing.ref, cohortId: String(existing.cohortId), status: existing.status },
      redact: true,
    });
    revalidatePeople();
    return succeeded({ id: parsedInput.id, ref: existing.ref });
  });

function changedFields(before: ApplicationDoc, patch: Partial<ApplicationDoc>) {
  const skip = new Set(["updatedAt", "olevel", "photo"]);
  return Object.entries(patch)
    .filter(([key, value]) => !skip.has(key) && String(value ?? "") !== String((before as unknown as Record<string, unknown>)[key] ?? ""))
    .map(([key]) => key);
}

/* ── Students ───────────────────────────────────────────────────────────── */

const inviteInput = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  cohortId: objectId,
  note: z.string().trim().max(400).optional(),
});

/**
 * Creating a student is an invitation, not an insert: the person chooses their
 * own password, and the student row appears when they activate. That is why this
 * mints a registration number and reuses the admission email rather than writing
 * a half-account nobody can sign in to.
 */
export const inviteStudentAction = actionClient
  .inputSchema(inviteInput)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can invite a student.");

    const rate = await limit(`people:${who.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of invitations at once. Give it a minute.");

    const { cohorts, students, invitations } = await collections();
    const cohort = await cohorts.findOne({ _id: new ObjectId(parsedInput.cohortId) });
    if (!cohort) return fail("cohort", "That cohort no longer exists. Reload and pick another.");

    const email = parsedInput.email;
    const enrolled = await students.findOne({ email });
    if (enrolled) {
      return fail("exists", `${email} already belongs to ${enrolled.fullName} (${enrolled.regId}). Open their record instead.`);
    }

    const regId = await mintStudentRegId(cohort);
    const token = randomToken(24);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 14 * DAY);

    await invitations.deleteMany({ email, acceptedAt: null });
    await invitations.insertOne({
      token,
      email,
      name: parsedInput.fullName,
      cohortId: cohort._id!,
      regId,
      applicationId: null,
      invitedBy: who.id,
      expiresAt,
      acceptedAt: null,
      createdAt: now,
    });

    await sendEmail({
      to: email,
      subject: `Your place at the School of Biodiversity — ${regId}`,
      template: "admission_invite",
      react: AdmissionEmail({
        recipientName: parsedInput.fullName,
        regId,
        activateUrl: `${appUrl()}/activate?token=${token}`,
        cohortName: cohort.name,
        startsOn: formatWat(cohort.startsAt, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      }),
    });

    await audit({
      actor: who.actor,
      action: "student.invite",
      entity: "student",
      entityId: regId,
      after: { cohortId: String(cohort._id), email, note: parsedInput.note ?? null },
      redact: true,
    });
    revalidatePeople();
    return succeeded({ regId, expiresAt: expiresAt.toISOString() });
  });

/** Cancelling a live invitation. The reserved serial is left as a gap, which is normal. */
export const cancelInvitationAction = actionClient
  .inputSchema(z.object({ id: objectId }))
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can cancel an invitation.");

    const rate = await limit(`people-delete:${who.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of cancellations at once. Give it a minute.");

    const { invitations } = await collections();
    const existing = await invitations.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!existing) return fail("not_found", "That invitation is already gone.");
    if (existing.acceptedAt) {
      return fail(
        "accepted",
        `${existing.name} has already activated this invitation. Remove their student record instead.`,
      );
    }

    await invitations.deleteOne({ _id: existing._id!, acceptedAt: null });
    await audit({
      actor: who.actor,
      action: "student.invitation_cancel",
      entity: "invitation",
      entityId: parsedInput.id,
      before: { regId: existing.regId, cohortId: String(existing.cohortId) },
      redact: true,
    });
    revalidatePeople();
    return succeeded({ id: parsedInput.id });
  });

const studentInput = z.object({
  userId: z.string().trim().min(4).max(40),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  regId: z.string().trim().min(3).max(60),
  cohortId: objectId,
  status: z.enum(["active", "graduated", "withdrawn", "suspended"]),
});

export const updateStudentAction = actionClient
  .inputSchema(studentInput)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can edit a student record.");

    const rate = await limit(`people:${who.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of saves at once. Give it a minute.");

    const { students, cohorts, certificates, users, enrollments } = await collections();
    const existing = await students.findOne({ userId: parsedInput.userId });
    if (!existing) return fail("not_found", "That student record no longer exists. Reload the roster.");
    const cohort = await cohorts.findOne({ _id: new ObjectId(parsedInput.cohortId) });
    if (!cohort) return fail("cohort", "That cohort no longer exists. Reload and pick another.");

    const regChanged = parsedInput.regId !== existing.regId;
    if (regChanged) {
      const cert = await certificates.findOne({ userId: parsedInput.userId });
      if (cert) {
        return fail(
          "reg_locked",
          `${existing.fullName} already holds certificate ${cert.serial}, printed with ${existing.regId}. A different registration number would not match what an employer can verify — revoke the certificate first if it must change.`,
        );
      }
      const rival = await students.findOne({ regId: parsedInput.regId, userId: { $ne: parsedInput.userId } });
      if (rival) return fail("reg_taken", `Registration number ${parsedInput.regId} belongs to ${rival.fullName}.`);
    }

    const emailChanged = parsedInput.email !== existing.email;
    if (emailChanged) {
      const rival = await users.findOne({ email: parsedInput.email });
      if (rival) return fail("email_taken", `${parsedInput.email} already signs in to another account.`);
      const enrolled = await students.findOne({ email: parsedInput.email, userId: { $ne: parsedInput.userId } });
      if (enrolled) return fail("email_taken", `${parsedInput.email} already belongs to ${enrolled.fullName}.`);
    }

    const now = new Date();
    const nextCohortId = new ObjectId(parsedInput.cohortId);
    const patch: Partial<StudentDoc> = {
      fullName: parsedInput.fullName,
      email: parsedInput.email,
      regId: parsedInput.regId,
      cohortId: nextCohortId,
      status: parsedInput.status,
    };

    try {
      await students.updateOne({ userId: parsedInput.userId }, { $set: patch });
    } catch (error) {
      if (duplicateKey(error) === "regId") {
        return fail("reg_taken", `Registration number ${parsedInput.regId} was just taken. Choose another.`);
      }
      console.error("[people] student update failed", error);
      return fail("storage", "The changes could not be saved. Nothing you typed is lost — press save again.");
    }

    await syncStudentIdentity(parsedInput.userId, {
      name: parsedInput.fullName,
      email: emailChanged ? parsedInput.email : undefined,
    });

    // Enrollment rows drive reminders and rosters; a student moved or closed on
    // this screen but not there would keep appearing in the old cohort's jobs.
    const previousCohortId = existing.cohortId;
    const newCohort = nextCohortId.toHexString();
    const enrollStatus = parsedInput.status === "active" ? "active" : "removed";
    if (previousCohortId && previousCohortId.toHexString() !== newCohort) {
      await enrollments.updateOne(
        { cohortId: previousCohortId, userId: parsedInput.userId },
        { $set: { status: "removed" } },
      );
    }
    await enrollments.updateOne(
      { cohortId: nextCohortId, userId: parsedInput.userId },
      {
        $set: { status: enrollStatus, name: parsedInput.fullName, email: parsedInput.email },
        $setOnInsert: { cohortId: nextCohortId, userId: parsedInput.userId, createdAt: now },
      },
      { upsert: true },
    );

    await audit({
      actor: who.actor,
      action: "student.update",
      entity: "student",
      entityId: parsedInput.userId,
      after: { regId: parsedInput.regId, changed: changedStudentFields(existing, patch) },
      redact: true,
    });
    revalidatePeople(undefined, parsedInput.userId);
    return succeeded({ userId: parsedInput.userId, regId: parsedInput.regId });
  });

export const deleteStudentAction = actionClient
  .inputSchema(z.object({ userId: z.string().trim().min(4).max(40), confirmName: z.string().trim().min(1).max(120) }))
  .action(async ({ parsedInput }) => {
    const session = await guardRole("super_admin");
    if (!session) {
      return fail("forbidden", "Only a super admin can delete a student. Mark them withdrawn to close the record instead.");
    }
    const who = { id: session.user.id, actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } } as Actor };
    const rate = await limit(`people-delete:${who.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of deletions at once. Reload the roster.");

    const { students, certificates } = await collections();
    const existing = await students.findOne({ userId: parsedInput.userId });
    if (!existing) return fail("not_found", "That student has already been removed.");

    if (parsedInput.confirmName.trim().toLowerCase() !== existing.fullName.trim().toLowerCase()) {
      return fail("name_mismatch", `Type the student’s full name exactly — “${existing.fullName}” — to delete them.`);
    }

    const certificate = await certificates.findOne({ userId: parsedInput.userId });
    if (certificate) {
      return fail(
        "has_certificate",
        `${existing.fullName} holds certificate ${certificate.serial}. Revoke it on the certificates screen first, so the public verification page cannot keep vouching for a deleted record.`,
      );
    }

    const removed = await removeStudentAccount(existing);

    await audit({
      actor: who.actor,
      action: "student.delete",
      entity: "student",
      entityId: parsedInput.userId,
      before: {
        regId: existing.regId,
        cohortId: existing.cohortId ? String(existing.cohortId) : null,
        status: existing.status,
        removed,
      },
      redact: true,
    });
    revalidatePeople();
    return succeeded({ userId: parsedInput.userId, fullName: existing.fullName });
  });

const assignInput = z.object({
  userId: z.string().trim().min(4).max(40),
  cohortId: objectId,
});

/**
 * Places an existing — deliberately unassigned — student on a cohort. This is the
 * recovery path after a cohort is deleted with its students kept: their accounts
 * and marks survive, but they have no timetable. A new registration number is
 * minted from the target cohort's template so their id matches the intake they
 * now belong to, the enrollment row is opened, and the student is emailed through
 * the notification outbox. Deliberately narrow: a student already on a cohort is
 * moved from their own record, where the certificate and numbering guards live.
 */
export const assignStudentToCohortAction = actionClient
  .inputSchema(assignInput)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can place a student on a cohort.");

    const rate = await limit(`people:${who.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of changes at once. Give it a minute.");

    const { students, cohorts, certificates, enrollments } = await collections();
    const student = await students.findOne({ userId: parsedInput.userId });
    if (!student) return fail("not_found", "That student record no longer exists. Reload the roster.");
    if (student.cohortId) {
      return fail(
        "assigned",
        `${student.fullName} is already on a cohort. Move them from their student record instead.`,
      );
    }

    const cohort = await cohorts.findOne({ _id: new ObjectId(parsedInput.cohortId) });
    if (!cohort) return fail("cohort", "That cohort no longer exists. Reload and pick another.");
    if (cohort.archivedAt) {
      return fail(
        "archived",
        `“${cohort.name}” is archived, so it cannot take students. Restore it first, or choose another cohort.`,
      );
    }

    const certificate = await certificates.findOne({ userId: parsedInput.userId });
    if (certificate) {
      return fail(
        "has_certificate",
        `${student.fullName} holds certificate ${certificate.serial}. Placing them on another cohort would contradict the award, so their record has to stay where it is.`,
      );
    }

    const regId = await mintStudentRegId(cohort);
    const now = new Date();
    await students.updateOne({ userId: parsedInput.userId }, { $set: { cohortId: cohort._id!, regId } });

    // One active enrollment per student, pointing at the cohort they now sit in.
    await enrollments.updateMany(
      { userId: parsedInput.userId, status: "active" },
      { $set: { status: "removed" } },
    );
    await enrollments.updateOne(
      { cohortId: cohort._id!, userId: parsedInput.userId },
      {
        $set: { status: "active", name: student.fullName, email: student.email },
        $setOnInsert: { cohortId: cohort._id!, userId: parsedInput.userId, createdAt: now },
      },
      { upsert: true },
    );

    // The email leg is queued, never sent inline: the cron outbox owns delivery.
    await notify({
      userId: parsedInput.userId,
      email: student.email,
      type: "admission",
      title: `You have been placed in ${cohort.name}`,
      body: `Your registration number is ${regId}. Classes begin ${formatWat(cohort.startsAt, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })}. Your timetable and materials are in the portal.`,
      href: "/portal",
      dedupeKey: `cohort-place:${cohort._id!.toHexString()}`,
    });

    await audit({
      actor: who.actor,
      action: "student.cohort_assign",
      entity: "student",
      entityId: parsedInput.userId,
      before: { cohortId: null, regId: student.regId },
      after: { cohortId: String(cohort._id), regId },
      redact: true,
    });
    revalidatePeople(undefined, parsedInput.userId);
    revalidatePath("/admin/cohorts");
    revalidatePath(`/admin/cohorts/${String(cohort._id)}`);
    revalidatePath("/portal");
    return succeeded({ userId: parsedInput.userId, regId, cohortName: cohort.name });
  });

/** The name (and optionally email) mirrored onto the sign-in account and enrollments. */
async function syncStudentIdentity(userId: string, input: { name?: string; email?: string }) {
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (input.name) set.name = input.name;
  if (input.email) set.email = input.email;
  if (Object.keys(set).length === 1) return;

  const { users, enrollments } = await collections();
  const oid = ObjectId.isValid(userId) ? new ObjectId(userId) : null;
  await Promise.all([
    users.updateOne(oid ? { $or: [{ _id: oid }, { id: userId }] } : { id: userId }, { $set: set }),
    enrollments.updateMany({ userId }, { $set: set }),
  ]);
}

function changedStudentFields(before: StudentDoc, patch: Partial<StudentDoc>) {
  const out: string[] = [];
  if (patch.fullName !== before.fullName) out.push("fullName");
  if (patch.email !== before.email) out.push("email");
  if (patch.regId !== before.regId) out.push("regId");
  if (String(patch.cohortId) !== String(before.cohortId)) out.push("cohortId");
  if (patch.status !== before.status) out.push("status");
  return out;
}
