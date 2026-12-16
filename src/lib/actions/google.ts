"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { collections } from "@/lib/db/collections";
import { TEACHING_ROLES, type Role } from "@/lib/db/types";
import { googleConfig } from "@/lib/google/config";
import { objectId } from "@/lib/validation/academic";
import { guardRole, isStaff, roleOf } from "@/lib/session";
import { accessTokenFor, dropConnection, findConnection } from "@/lib/services/google";
import { provisionMeetLink } from "@/lib/services/meet";
import { canManageModule, moduleAtPosition } from "@/lib/services/teaching";

/**
 * The Google side of the timetable: connect a facilitator's own Gmail, disconnect
 * it, and put a class's Meet room on that account.
 *
 * Two rules shape this file. A Meet space belongs to the person teaching, so when a
 * specific host is asked for nothing may silently fall back to "whoever is clicking
 * happens to be connected" — the answer is "they have not connected yet". And no
 * response leaves here carrying a token, an auth code, or the sealed column: only the
 * Google address the room was made on and the public link itself.
 */

const meetInput = z.object({
  sessionId: objectId,
  /** Defaults to the person acting; set when the office schedules on a teacher's behalf. */
  hostUserId: z.string().min(1).max(64).optional(),
});

async function staff() {
  const session = await guardRole(...TEACHING_ROLES);
  if (!session) return null;
  const role = roleOf(session);
  return {
    session,
    isStaff: isStaff(role),
    actor: { user: { id: session.user.id, email: session.user.email, role } },
  };
}

/**
 * Whose Gmail the room goes on. A named host is honoured only when that account is
 * real, is a teaching account (staff on their admin account, or an instructor), and
 * has connected Google; otherwise the caller is told exactly which step is missing,
 * because "connect your Gmail" is the thing they must do.
 */
async function resolveHost(requested: string | undefined, actorId: string) {
  if (!requested || requested === actorId) return { ok: true as const, userId: actorId };
  if (!ObjectId.isValid(requested)) return { ok: false as const, message: "That host id is not valid." };
  const { users } = await collections();
  const user = await users.findOne({ _id: new ObjectId(requested) });
  if (!user?.id) return { ok: false as const, message: "No account matches that host." };
  if (!TEACHING_ROLES.includes((user.role ?? "student") as Role)) {
    return {
      ok: false as const,
      message: `${user.name} has a student account, so they cannot host a class. Pick an instructor or a staff member.`,
    };
  }
  const connection = await findConnection(user.id);
  if (!connection) {
    return {
      ok: false as const,
      message: `${user.name} has not connected Google yet. They sign in with their own Gmail once, then any class can be hosted on it.`,
    };
  }
  return { ok: true as const, userId: user.id };
}

export const createMeetLinkAction = actionClient.inputSchema(meetInput).action(async ({ parsedInput }) => {
  const who = await staff();
  if (!who) return fail("forbidden", "Only the programme team and instructors can create a class link.");

  if (!googleConfig()) {
    return fail(
      "not_configured",
      "Google sign-in is not configured on this server, so no Meet room can be created. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
    );
  }

  const { sessions } = await collections();
  const session = await sessions.findOne({ _id: new ObjectId(parsedInput.sessionId) });
  if (!session) return fail("not_found", "That class no longer exists.");

  if (!who.isStaff) {
    const module = await moduleAtPosition(session.cohortId, session.modulePosition);
    const owns =
      session.hostUserId === who.session.user.id ||
      Boolean(module && canManageModule({ id: who.session.user.id, role: roleOf(who.session) }, module));
    if (!owns) return fail("forbidden", "That class belongs to another facilitator's month.");
    if (parsedInput.hostUserId && parsedInput.hostUserId !== who.session.user.id) {
      return fail("no_host", "You can only create a Meet room on your own Google account.");
    }
  }

  // A class hosted by someone else keeps its host: staff scheduling on a teacher's
  // behalf put the room on that teacher's calendar, so ticking "create room" again
  // must reach for the same account rather than silently moving it to the admin's.
  const requested = who.isStaff
    ? (parsedInput.hostUserId ?? session.hostUserId ?? who.session.user.id)
    : who.session.user.id;
  const host = await resolveHost(requested, who.session.user.id);
  if (!host.ok) return fail("no_host", host.message);

  if (session.meetEventId && session.hostUserId && session.hostUserId !== host.userId) {
    return fail(
      "host_locked",
      "This class already has a Meet room on another person's calendar. Cancel the class and schedule it again to change who hosts it.",
    );
  }

  const result = await provisionMeetLink({ sessionId: parsedInput.sessionId, hostUserId: host.userId });
  if (!result.ok) return fail(result.code, result.message);

  await audit({
    actor: who.actor,
    action: result.created ? "session.meet.create" : "session.meet.update",
    entity: "class_session",
    entityId: parsedInput.sessionId,
    after: { meetUrl: result.meetUrl, eventId: result.eventId, hostEmail: result.hostEmail },
  });
  revalidatePath("/admin/timetable");
  revalidatePath(`/admin/timetable/${parsedInput.sessionId}`);
  revalidatePath("/instructor", "layout");
  revalidatePath("/portal/calendar");
  return succeeded({ meetUrl: result.meetUrl, hostEmail: result.hostEmail, created: result.created });
});

/**
 * Disconnect. The revocation lives in `dropConnection` so the grant cannot be left
 * authorised at Google with nothing on our side attached to it.
 */
export const disconnectGoogleAction = actionClient.inputSchema(z.object({})).action(async () => {
  const who = await staff();
  if (!who) return fail("forbidden", "Only the programme team and instructors can manage Google connections.");

  const userId = who.session.user.id;
  const existing = await findConnection(userId);
  if (!existing) return fail("already", "There is no Google connection to remove.");

  const { revokedAtGoogle } = await dropConnection(userId);
  await audit({
    actor: who.actor,
    action: "google.disconnect",
    entity: "google_connection",
    entityId: userId,
    after: { removed: true, revokedAtGoogle },
    redact: true,
  });
  revalidatePath("/admin/timetable");
  revalidatePath("/admin/settings");
  revalidatePath("/instructor", "layout");
  return succeeded({
    revokedAtGoogle,
    warning: revokedAtGoogle
      ? null
      : "Google could not be reached, so the link was only removed here. Revoke it from your Google account settings to be sure.",
  });
});

/**
 * "Is this actually working?" — the only way to learn a consent was revoked before
 * the class starts, since a stored token looks fine until Google refuses it.
 */
export const checkGoogleAction = actionClient.inputSchema(z.object({})).action(async () => {
  const who = await staff();
  if (!who) return fail("forbidden", "Only the programme team and instructors can check a Google connection.");
  if (!googleConfig()) return fail("not_configured", "Google sign-in is not configured on this server.");

  const result = await accessTokenFor(who.session.user.id, { alert: true });
  if (!result.ok) return fail(result.reason, result.message);
  const connection = await findConnection(who.session.user.id);
  revalidatePath("/admin/settings");
  revalidatePath("/admin/timetable");
  revalidatePath("/instructor", "layout");
  return succeeded({ email: connection?.googleEmail ?? "", scopes: connection?.scopes.length ?? 0 });
});
