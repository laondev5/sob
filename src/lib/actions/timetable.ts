"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { TEACHING_ROLES, type Role } from "@/lib/db/types";
import { collections } from "@/lib/db/collections";
import { googleConfig, isGoogleMeetUrl } from "@/lib/google/config";
import { guardRole, isStaff, roleOf } from "@/lib/session";
import { notify } from "@/lib/notifications";
import { limit } from "@/lib/rate-limit";
import { setAttendance } from "@/lib/services/attendance";
import { dropMeet, provisionOnto, syncMeetLinkAfterMove } from "@/lib/services/meet";
import { findCohortById } from "@/lib/services/students";
import { canManageModule, moduleAtPosition } from "@/lib/services/teaching";
import { objectId, sessionSchema, setAttendanceSchema } from "@/lib/validation/academic";

/**
 * Everything the programme team changes about a live class: publish it, move it,
 * cancel it, and correct one student's attendance mark.
 *
 * Two rules shape this file. A class's cohort is taken from the stored document
 * rather than trusted from the payload on every write, so a client cannot move a
 * session onto another cohort or mark attendance for a student who is not on it.
 * And cancelling is the only mutation with a fan-out: it writes one notification
 * document per student through `notify()`, which is both the in-app alert and the
 * queued email. Never an inline send.
 *
 * Live classes run on Google Meet, on the *host's own* Google account — so saving a
 * class also settles its Meet link (see `settleMeet` at the bottom of the upsert).
 * A timetable edit is never undone because Google was unreachable: the class saves,
 * and the link is reported as still needed.
 */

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

/** An instructor reaches a class when they own its month or were named its host. */
async function canTouchClass(
  who: { id: string; isStaff: boolean },
  session: { cohortId: ObjectId; modulePosition: number; hostUserId?: string | null },
): Promise<boolean> {
  if (who.isStaff) return true;
  if (session.hostUserId === who.id) return true;
  const module = await moduleAtPosition(session.cohortId, session.modulePosition);
  return Boolean(module && canManageModule({ id: who.id, role: "instructor" as Role }, module));
}

/** The programme clock is UTC+1; the column is fixed rather than offered as a field. */
const TIMEZONE = "Africa/Lagos";
const DAY = 86_400_000;

/**
 * `sessionSchema` validates the shape. This narrows the two timestamps to the
 * strings a date + time input pair actually produces, and adds the Meet URL.
 *
 * `meetUrl` is an escape hatch, not the normal path: the link is normally created by
 * Google when the class is saved (see `settleMeet`), because a hand-typed
 * `meet.google.com/abc-defg-hij` is a guess at an address that may already belong to
 * someone else. So the field only accepts a real Meet or Calendar URL, and leaving it
 * empty means "make me a room on the connected Gmail".
 */
/*
 * Rebuilt from the base shape, not `extend`ed: Zod 4.6 refuses both `.extend` and
 * `.omit` on a schema carrying a refinement (module-evaluation throw, so every
 * action bundled with this file dies), and the refinement compares Dates while
 * these fields are strings. The order check runs on the instants below instead.
 */
const sessionInput = z.object({
  ...sessionSchema.shape,
  startsAt: z.string().min(10, "Pick the day this class runs."),
  endsAt: z.string().min(10, "Pick when the class ends."),
  meetUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (value) => value === "" || isGoogleMeetUrl(value),
      {
        message:
          "Paste a full Google link — https://meet.google.com/abc-defg-hij or the https://calendar.google.com entry. Or leave it empty and the class gets its own Meet room.",
      },
    )
    .optional(),
});

/** `2027-03-04` + `18:00` → the instant that is 18:00 in UTC+1, not 18:00 UTC. */
function watInstant(date: string, clock: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!/^\d{2}:\d{2}$/.test(clock)) return null;
  const value = new Date(`${date}T${clock}:00+01:00`);
  return Number.isNaN(value.getTime()) ? null : value;
}

function splitStamp(value: string) {
  const [date = "", rest = ""] = value.split("T");
  return { date, time: rest.slice(0, 5) };
}

function revalidateAll(sessionId: string) {
  revalidatePath("/admin/timetable");
  revalidatePath(`/admin/timetable/${sessionId}`);
  revalidatePath("/admin");
  revalidatePath("/instructor", "layout");
  revalidatePath("/portal/calendar");
}

/**
 * Whose Google account hosts the room.
 *
 * An instructor always hosts on their own account. Staff host on their own admin
 * account by default and may name any teaching account instead — that is how an
 * admin schedules and hosts a class "as an admin" or hands hosting to an instructor.
 * Once a Google event exists on someone's calendar, the host is locked: patching it
 * with another account's token is not something Google allows.
 */
async function resolveHost(
  who: NonNullable<Awaited<ReturnType<typeof staff>>>,
  requested: string | undefined,
  existing: { hostUserId?: string | null; meetEventId?: string | null } | null,
): Promise<string | ReturnType<typeof fail>> {
  let hostUserId: string;
  if (!who.isStaff) {
    hostUserId = who.session.user.id;
  } else if (requested && requested !== who.session.user.id) {
    if (!ObjectId.isValid(requested)) return fail("host", "Pick a teaching account from the list.");
    const { users } = await collections();
    const target = await users.findOne({ _id: new ObjectId(requested) });
    const targetRole = (target?.role ?? "student") as Role;
    if (!target?.id || !TEACHING_ROLES.includes(targetRole)) {
      return fail("host", "That account cannot host a class. Pick an instructor or a staff member.");
    }
    hostUserId = target.id;
  } else {
    hostUserId = existing?.hostUserId ?? who.session.user.id;
  }

  if (existing?.meetEventId && existing.hostUserId && existing.hostUserId !== hostUserId) {
    return fail(
      "host_locked",
      "This class already has a Meet room on another person's calendar. Cancel the class and schedule it again to change who hosts it.",
    );
  }
  return hostUserId;
}

export const upsertSessionAction = actionClient
  .inputSchema(sessionInput)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can publish a class.");

    const rate = await limit(`timetable:${who.session.user.id}`, 40, "10 m");
    if (!rate.ok) {
      return fail("rate_limited", "That is a lot of saves at once. Give the class list a moment.");
    }

    if (!ObjectId.isValid(parsedInput.cohortId)) return fail("invalid", "Pick a cohort first.");
    const cohortId = new ObjectId(parsedInput.cohortId);
    const cohort = await findCohortById(cohortId);
    if (!cohort) return fail("no_cohort", "That cohort no longer exists.");

    const start = splitStamp(parsedInput.startsAt);
    const end = splitStamp(parsedInput.endsAt);
    const startsAt = watInstant(start.date, start.time);
    const endsAt = watInstant(end.date, end.time);
    if (!startsAt || !endsAt) {
      return fail("invalid_time", "Enter a date and a time for both ends, e.g. 2027-03-04 and 18:00.");
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      return fail("order", "A class cannot end before it starts.");
    }
    const minutes = Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000);
    if (minutes > 360) return fail("too_long", "That is longer than six hours — check the times.");
    if (startsAt.getTime() < Date.now() - 2 * DAY && parsedInput.status === "scheduled") {
      return fail(
        "in_the_past",
        "That start time is more than two days ago. Mark it completed if the class already ran, or pick a future date.",
      );
    }

    if (parsedInput.id && !ObjectId.isValid(parsedInput.id)) {
      return fail("invalid", "That class id is not valid.");
    }

    const { sessions } = await collections();
    const existing = parsedInput.id ? await sessions.findOne({ _id: new ObjectId(parsedInput.id) }) : null;
    if (parsedInput.id && !existing) return fail("not_found", "That class was deleted, or it never existed.");

    // An instructor schedules classes for their own months only — the target month
    // and, when editing, the month the class currently sits on.
    if (!who.isStaff) {
      const target = await moduleAtPosition(cohortId, parsedInput.modulePosition);
      if (!target || !canManageModule({ id: who.session.user.id, role: "instructor" as Role }, target)) {
        return fail(
          "forbidden",
          "That month is not assigned to your courses. Ask the programme office to assign it before scheduling a class.",
        );
      }
      if (existing && !(await canTouchClass({ id: who.session.user.id, isStaff: false }, existing))) {
        return fail("forbidden", "That class belongs to another facilitator's month.");
      }
    }

    // A cohort timetable is keyed by module position. Two classes claiming position
    // 4 would make the public curriculum page pick one at random, so the second one
    // is refused here rather than silently renumbered.
    const clash = await sessions.findOne({
      cohortId,
      modulePosition: parsedInput.modulePosition,
      ...(existing?._id ? { _id: { $ne: existing._id } } : {}),
    });
    if (clash) {
      return fail(
        "position_taken",
        `Module ${String(parsedInput.modulePosition).padStart(2, "0")} already has “${clash.title}” on this cohort. Change the position, or edit that class instead.`,
      );
    }

    const now = new Date();
    const doc = {
      cohortId,
      modulePosition: parsedInput.modulePosition,
      title: parsedInput.title.trim(),
      facilitator: parsedInput.facilitator.trim(),
      startsAt,
      endsAt,
      timezone: TIMEZONE,
      // An empty field means "keep what Google gave us", not "erase the room" —
      // otherwise every reschedule would silently un-join a published class.
      meetUrl: parsedInput.meetUrl?.trim() || existing?.meetUrl || "",
      status: parsedInput.status,
    };
    const hostUserId = await resolveHost(who, parsedInput.hostUserId, existing);
    if (typeof hostUserId !== "string") return hostUserId;

    try {
      if (existing?._id) {
        await sessions.updateOne({ _id: existing._id }, { $set: { ...doc, hostUserId, updatedAt: now } });
        await audit({
          actor: who.actor,
          action: "session.update",
          entity: "class_session",
          entityId: existing._id.toHexString(),
          before: {
            title: existing.title,
            facilitator: existing.facilitator,
            modulePosition: existing.modulePosition,
            startsAt: existing.startsAt.toISOString(),
            endsAt: existing.endsAt.toISOString(),
            status: existing.status,
            meetUrl: existing.meetUrl,
            hostUserId: existing.hostUserId ?? null,
          },
          after: {
            title: doc.title,
            facilitator: doc.facilitator,
            modulePosition: doc.modulePosition,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            status: doc.status,
            meetUrl: doc.meetUrl,
            hostUserId,
          },
        });
        const moved = rescheduled(existing, doc);
        if (moved && doc.status !== "cancelled") {
          await announce(existing._id.toHexString(), doc, "changed");
        }
        const meet = await settleMeet(
          {
            ...existing,
            ...doc,
            hostUserId,
            meetUrl: doc.meetUrl,
          },
          hostUserId,
          { moved, requested: parsedInput.createMeet !== false },
        );
        revalidateAll(existing._id.toHexString());
        return succeeded({ id: existing._id.toHexString(), created: false, meet });
      }

      const inserted = await sessions.insertOne({
        ...doc,
        hostUserId,
        createdAt: now,
        updatedAt: now,
      });
      await audit({
        actor: who.actor,
        action: "session.create",
        entity: "class_session",
        entityId: inserted.insertedId.toHexString(),
        after: { ...doc, hostUserId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      });
      if (doc.status === "scheduled" || doc.status === "live") {
        await announce(inserted.insertedId.toHexString(), doc, "scheduled");
      }
      const meet = await settleMeet(
        { ...doc, _id: inserted.insertedId, hostUserId },
        hostUserId,
        { moved: false, requested: parsedInput.createMeet !== false },
      );
      revalidateAll(inserted.insertedId.toHexString());
      return succeeded({ id: inserted.insertedId.toHexString(), created: true, meet });
    } catch (error) {
      console.error("[timetable] upsert failed", error);
      return fail("storage", "We could not save that class. Nothing you typed is lost — try again.");
    }
  });

/**
 * Settle the Meet side of a save without ever failing the save itself.
 *
 * - A class that already has a Google room and just moved gets that room patched, so
 *   the facilitator's calendar and the link students hold say the same time.
 * - A class with no link and no pasted URL gets a room created on the host's account.
 * - A class whose `meetUrl` was typed by hand is left completely alone: that calendar
 *   entry is not ours to edit.
 *
 * `null` means there was nothing to do, so the caller never shows a Google message for
 * a draft or a completed class.
 */
async function settleMeet(
  session: Parameters<typeof provisionOnto>[0],
  hostUserId: string,
  flags: { moved: boolean; requested: boolean },
): Promise<{ ok: boolean; created?: boolean; meetUrl?: string; hostEmail?: string; message?: string } | null> {
  // No Google credentials on this server means nothing to settle and nothing to
  // apologise for: the class still saves with whatever link was typed in.
  if (!googleConfig()) return null;
  // The editor's checkbox is the only opt-in. Unchecking it must not silently create
  // a room on somebody's calendar, and it must not delete one that already exists.
  if (!flags.requested && !session.meetEventId) return null;
  if (session.status === "cancelled" || session.status === "completed") return null;
  const wantsAutoLink = session.status === "scheduled" || session.status === "live";
  if (!wantsAutoLink) return null;

  if (session.meetEventId) {
    if (!flags.moved) return null;
    const result = await syncMeetLinkAfterMove(session);
    if (!result) return null;
    return result.ok
      ? { ok: true, created: false, meetUrl: result.meetUrl, hostEmail: result.hostEmail }
      : { ok: false, message: result.message };
  }

  if (session.meetUrl) return null;

  const result = await provisionOnto(session, hostUserId);
  return result.ok
    ? { ok: true, created: result.created, meetUrl: result.meetUrl, hostEmail: result.hostEmail }
    : { ok: false, message: result.message };
}

function rescheduled(
  existing: { startsAt: Date; endsAt: Date; title: string },
  next: { startsAt: Date; endsAt: Date; title: string },
) {
  return (
    existing.startsAt.getTime() !== next.startsAt.getTime() ||
    existing.endsAt.getTime() !== next.endsAt.getTime() ||
    existing.title !== next.title
  );
}

type SessionLike = {
  cohortId: ObjectId;
  title: string;
  startsAt: Date;
  facilitator: string;
};

/**
 * Writes the change to everyone enrolled. The dedupe key carries the class and
 * the minute of the edit, so replaying the same save cannot produce a second
 * email, while a genuine second move does reach the cohort.
 */
async function announce(sessionId: string, session: SessionLike, kind: "scheduled" | "changed") {
  const { enrollments } = await collections();
  const enrolled = await enrollments
    .find({ cohortId: session.cohortId, status: "active" }, { projection: { userId: 1, email: 1 } })
    .limit(1000)
    .toArray();
  const stamp = Math.floor(Date.now() / 60_000);
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(session.startsAt);

  await Promise.all(
    enrolled.map((row) =>
      notify({
        userId: row.userId,
        email: row.email,
        type: kind === "scheduled" ? "class_reminder" : "class_change",
        title: kind === "scheduled" ? `New class: ${session.title}` : `Class moved: ${session.title}`,
        body:
          kind === "scheduled"
            ? `${session.facilitator} published “${session.title}” for ${when} UTC+1. Your calendar has the Meet link.`
            : `“${session.title}” with ${session.facilitator} is now ${when} UTC+1. Check your calendar before you join.`,
        href: "/portal/calendar",
        dedupeKey: `class:${sessionId}:${kind}:${stamp}`,
      }),
    ),
  );
}

export const cancelSessionAction = actionClient
  .inputSchema(z.object({ sessionId: objectId, reason: z.string().trim().max(400).optional() }))
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can cancel a class.");

    const { sessions, enrollments } = await collections();
    const session = await sessions.findOne({ _id: new ObjectId(parsedInput.sessionId) });
    if (!session) return fail("not_found", "That class no longer exists.");
    if (!(await canTouchClass({ id: who.session.user.id, isStaff: who.isStaff }, session))) {
      return fail("forbidden", "That class belongs to another facilitator's month.");
    }
    if (session.status === "cancelled") {
      return fail("already", "That class is already cancelled — nobody was told twice.");
    }

    const now = new Date();
    await sessions.updateOne(
      { _id: session._id! },
      { $set: { status: "cancelled" as const, updatedAt: now } },
    );

    const note = parsedInput.reason?.trim() ?? "";
    const enrolled = await enrollments
      .find({ cohortId: session.cohortId, status: "active" }, { projection: { userId: 1, email: 1 } })
      .limit(1000)
      .toArray();
    const stamp = Math.floor(now.getTime() / 60_000);
    await Promise.all(
      enrolled.map((row) =>
        notify({
          userId: row.userId,
          email: row.email,
          type: "class_change",
          title: `Class cancelled: ${session.title}`,
          body: note
            ? `“${session.title}” with ${session.facilitator} is cancelled. ${note}`
            : `“${session.title}” with ${session.facilitator} is cancelled. A new date will be posted to your calendar.`,
          href: "/portal/calendar",
          dedupeKey: `class:${parsedInput.sessionId}:cancelled:${stamp}`,
        }),
      ),
    );

    await audit({
      actor: who.actor,
      action: "session.cancel",
      entity: "class_session",
      entityId: parsedInput.sessionId,
      before: { status: session.status },
      after: { status: "cancelled", reason: note, notified: enrolled.length },
    });

    // The room goes last: students must be told before their calendar entry and the
    // facilitator's own appointment disappear.
    const meet = await dropMeet({ sessionId: parsedInput.sessionId });

    revalidateAll(parsedInput.sessionId);
    return succeeded({
      cancelled: true,
      notified: enrolled.length,
      roomRemoved: meet.dropped,
      roomConfirmed: meet.confirmed,
    });
  });

/**
 * One student's mark for one class, corrected by hand. The ≥3-character reason is
 * what `setAttendanceSchema` enforces, and it goes into the audit row: "an admin
 * changed it" is not an explanation a student deserves six months later.
 */
export const setAttendanceAction = actionClient
  .inputSchema(setAttendanceSchema)
  .action(async ({ parsedInput }) => {
    const who = await staff();
    if (!who) return fail("forbidden", "Only the programme team can amend attendance.");

    const rate = await limit(`attendance:${who.session.user.id}`, 120, "10 m");
    if (!rate.ok) {
      return fail("rate_limited", "That is a lot of overrides in ten minutes. Pause and check the list.");
    }

    if (!ObjectId.isValid(parsedInput.sessionId) || !ObjectId.isValid(parsedInput.cohortId)) {
      return fail("invalid", "That class or cohort reference is not valid.");
    }
    const sessionId = new ObjectId(parsedInput.sessionId);
    const { sessions, students, enrollments, attendance } = await collections();
    const session = await sessions.findOne({ _id: sessionId });
    if (!session) return fail("no_session", "That class is not on the timetable.");
    if (!(await canTouchClass({ id: who.session.user.id, isStaff: who.isStaff }, session))) {
      return fail("forbidden", "That class belongs to another facilitator's month.");
    }
    // The cohort is read off the stored class, never taken from the payload.
    if (String(session.cohortId) !== parsedInput.cohortId) {
      return fail("cohort", "That class belongs to a different cohort.");
    }

    const student = await students.findOne({ userId: parsedInput.userId });
    if (!student) return fail("no_student", "No student record matches that person.");
    if (String(student.cohortId) !== String(session.cohortId)) {
      return fail("cohort", "That student is not on this cohort.");
    }
    const enrolled = await enrollments.findOne({ cohortId: session.cohortId, userId: parsedInput.userId });
    if (!enrolled || enrolled.status !== "active") {
      return fail("not_enrolled", "That student is not active on this cohort, so there is nothing to mark.");
    }

    const existing = await attendance.findOne({ sessionId, userId: parsedInput.userId });

    const result = await setAttendance({
      cohortId: session.cohortId,
      sessionId: parsedInput.sessionId,
      userId: parsedInput.userId,
      regId: parsedInput.regId?.trim() || student.regId,
      status: parsedInput.status,
      note: parsedInput.note,
      actor: who.session.user.id,
    });
    if (!result) return fail("storage", "We could not record that. Try again.");

    await audit({
      actor: who.actor,
      action: "attendance.set",
      entity: "attendance",
      entityId: `${parsedInput.sessionId}:${parsedInput.userId}`,
      before: { status: existing?.status ?? "unrecorded", note: existing?.note ?? null },
      after: { status: result.after, note: parsedInput.note },
      redact: true,
    });

    revalidatePath("/admin/timetable");
    revalidatePath(`/admin/timetable/${parsedInput.sessionId}`);
    revalidatePath(`/admin/students/${parsedInput.userId}`);
    revalidatePath("/portal/attendance");
    return succeeded({ before: result.before, after: result.after });
  });
