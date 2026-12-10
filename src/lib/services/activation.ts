import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { notify } from "@/lib/notifications";
import type { InvitationDoc } from "@/lib/db/types";

export type InvitationState =
  | { kind: "valid"; invitation: InvitationDoc }
  | { kind: "missing" }
  | { kind: "expired" }
  | { kind: "used" };

export async function inspectInvitation(token: string): Promise<InvitationState> {
  if (!token || token.length > 64) return { kind: "missing" };
  const { invitations } = await collections();
  const invitation = await invitations.findOne({ token });
  if (!invitation) return { kind: "missing" };
  if (invitation.acceptedAt) return { kind: "used" };
  if (invitation.expiresAt.getTime() < Date.now()) return { kind: "expired" };
  return { kind: "valid", invitation };
}

export type ActivationResult =
  | { ok: true; regId: string }
  | { ok: false; code: string; message: string };

/**
 * Runs after the student has chosen a password and Better Auth has created the
 * account. The subject is taken from the session, never from the form: a caller
 * who hands us someone else's invitation token still only creates a student row
 * for the address they just signed up with.
 */
export async function completeActivation(input: {
  userId: string;
  email: string;
  token: string;
}): Promise<ActivationResult> {
  const state = await inspectInvitation(input.token);
  if (state.kind !== "valid") {
    return {
      ok: false,
      code: state.kind,
      message:
        state.kind === "used"
          ? "This activation link has already been used. Sign in instead."
          : "This activation link is no longer valid. Write to the admissions desk and we will send a new one.",
    };
  }
  const invitation = state.invitation;
  if (invitation.email.toLowerCase() !== input.email.trim().toLowerCase()) {
    return { ok: false, code: "mismatch", message: "This link was issued to a different email address." };
  }

  const { students, applications, users, invitations, enrollments } = await collections();

  const existing = await students.findOne({ userId: input.userId });
  if (existing) return { ok: true, regId: existing.regId };

  const user = await users.findOne({ _id: new ObjectId(input.userId) });
  if (!user) return { ok: false, code: "no_account", message: "We could not find the account you just created." };

  const now = new Date();
  try {
    await students.insertOne({
      userId: input.userId,
      cohortId: invitation.cohortId,
      regId: invitation.regId,
      fullName: user.name || invitation.name,
      email: user.email,
      status: "active",
      admittedAt: now,
    });
  } catch (error) {
    // The registration number collided with a row the counter never saw (a seed,
    // a restored backup). The account exists but the roster row cannot be written;
    // saying so is the only honest outcome, and admissions can reissue the number.
    if ((error as { code?: number }).code === 11000) {
      return {
        ok: false,
        code: "reg_conflict",
        message:
          "Your password is set, but this registration number is already taken on the roster. Write to the admissions desk and they will attach your record.",
      };
    }
    throw error;
  }

  // Reminders, rosters and attendance all read `enrollments`, not `students`, so
  // an activation that skipped this row would leave the student invisible to
  // every scheduled job for their own cohort.
  await enrollments.updateOne(
    { cohortId: invitation.cohortId, userId: input.userId },
    {
      $set: { status: "active", name: user.name || invitation.name, email: user.email },
      $setOnInsert: { cohortId: invitation.cohortId, userId: input.userId, createdAt: now },
    },
    { upsert: true },
  );

  // `acceptedAt: null` in the filter, not a read-then-write: if two tabs redeem
  // the same link at once, only one flips the field and the other is told it was
  // already used.
  const claimed = await invitations.findOneAndUpdate(
    { token: input.token, acceptedAt: null },
    { $set: { acceptedAt: now } },
  );
  if (!claimed) {
    await students.deleteOne({ userId: input.userId, regId: invitation.regId });
    return { ok: false, code: "used", message: "This activation link has already been used." };
  }

  if (invitation.applicationId) {
    await applications.updateOne(
      { _id: invitation.applicationId },
      { $set: { studentUserId: input.userId, updatedAt: now } },
    );
  }

  await notify({
    userId: input.userId,
    email: user.email,
    type: "admission",
    title: "Your student account is ready",
    body: `Welcome to the School of Biodiversity. Your registration number is ${invitation.regId}. Open your portal to see the timetable for your first class.`,
    href: "/portal",
    dedupeKey: `activation:${input.userId}`,
  });

  return { ok: true, regId: invitation.regId };
}
