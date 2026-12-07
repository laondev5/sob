import "server-only";

import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { ClassSessionDoc } from "@/lib/db/types";
import { buildEventBody, createClassEvent, deleteClassEvent, readClassEvent, updateClassEvent } from "@/lib/google/calendar";
import { accessTokenFor, googleConnection, noteEventCreated } from "@/lib/services/google";

/**
 * A class is hosted on a *person's* Gmail, never on a school-wide service account:
 * the facilitator connects their own Google account (`/api/google/connect`) and the
 * Meet space is created on it. That single choice drives everything in this file —
 * the class carries the `hostUserId` that made its room, a reschedule patches that
 * same event on that same account, and a broken connection is reported as "reconnect"
 * rather than silently borrowing an administrator's account.
 *
 * Nothing here is allowed to fail a timetable save. Linking Google is the part that
 * can break in public, so it is always the last write and always reported back to
 * the person who asked for it.
 */

export type MeetFailureCode = "no_session" | "not_connected" | "revoked" | "expired" | "network" | "refused";

export type MeetOutcome =
  | { ok: true; meetUrl: string; eventId: string; hostEmail: string; created: boolean }
  | { ok: false; code: MeetFailureCode; message: string };

const TOKEN_COPY: Record<string, { code: MeetFailureCode; message: string }> = {
  none: {
    code: "not_connected",
    message:
      "No Gmail account is connected yet. Use “Connect Google”, sign in with the address that should host the class, then create the link again.",
  },
  unusable: {
    code: "not_connected",
    message:
      "The saved Google authorisation could not be read, usually because the server's token key changed. Disconnect and connect Google again.",
  },
  no_refresh: {
    code: "expired",
    message:
      "The saved Google session expired and kept no refresh token, so it cannot renew itself. Connect Google again — Google only hands out that token once.",
  },
  revoked: {
    code: "revoked",
    message: "Google reports this connection was revoked. Connect Google again to restore it.",
  },
  expired: {
    code: "expired",
    message: "The Google connection expired and could not be refreshed. Sign in to Google again from the timetable.",
  },
  network: {
    code: "network",
    message: "Google could not be reached just now. Nothing is broken — try again in a moment.",
  },
};

/**
 * Exactly the fields provisioning reads. Declared rather than using `ClassSessionDoc`
 * so a caller that has just merged a pending edit with the stored row — which is the
 * normal case, since the class was only *just* saved — is not made to invent fields
 * like `createdAt` that have nothing to do with a Meet room.
 */
export type MeetSession = {
  _id?: ObjectId;
  title: string;
  facilitator: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  status: ClassSessionDoc["status"];
  meetUrl: string;
  meetEventId?: string;
  meetConferenceId?: string;
  hostUserId?: string;
};

/** Create the room for a class, or move the room it already has. */
export async function provisionMeetLink(input: {
  sessionId: string;
  hostUserId: string;
}): Promise<MeetOutcome> {
  if (!ObjectId.isValid(input.sessionId)) {
    return { ok: false, code: "no_session", message: "That class id is not valid." };
  }
  const { sessions } = await collections();
  const session = await sessions.findOne({ _id: new ObjectId(input.sessionId) });
  if (!session?._id) return { ok: false, code: "no_session", message: "That class is not on the timetable." };
  if (session.status === "cancelled") {
    return { ok: false, code: "refused", message: "That class is cancelled, so a link would only confuse people." };
  }
  return provisionOnto(session, input.hostUserId);
}

/**
 * Idempotent by construction: a session that already carries a `meetEventId` is
 * patched, not re-created, and the Calendar `requestId` is stable per class so
 * Google will not mint a second space even if this is replayed.
 */
export async function provisionOnto(session: MeetSession, hostUserId: string): Promise<MeetOutcome> {
  if (!session._id) {
    return { ok: false, code: "no_session", message: "Save the class before creating its Meet link." };
  }
  if (!hostUserId) {
    return {
      ok: false,
      code: "not_connected",
      message: "Pick whose Gmail hosts this class — a Meet room belongs to a person, not to the school.",
    };
  }

  const connection = await googleConnection(hostUserId);
  if (!connection.connected) {
    return { ok: false, code: "not_connected", message: TOKEN_COPY.none.message };
  }

  const token = await accessTokenFor(hostUserId, { alert: true });
  if (!token.ok) {
    const copy = TOKEN_COPY[token.reason] ?? TOKEN_COPY.unusable;
    return { ok: false, ...copy };
  }

  const sessionId = session._id.toHexString();
  const moving = Boolean(session.meetEventId);
  const body = buildEventBody({
    sessionId,
    title: session.title,
    facilitator: session.facilitator,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    description: descriptionFor(session),
    ...(session.meetConferenceId ? { keepConferenceId: session.meetConferenceId } : {}),
  });

  const result = moving
    ? await updateClassEvent({ token: token.token, eventId: session.meetEventId!, body })
    : await createClassEvent({ token: token.token, body });

  if (!result.ok) {
    return {
      ok: false,
      code: result.code === "network" ? "network" : "refused",
      message: moving
        ? `Google would not move the class: ${result.message} The room is still live at the old time.`
        : `Google would not create the class event: ${result.message}`,
    };
  }

  // A space that is still being provisioned comes back without a URI on the create
  // call and gains one on the next read, so confirm before storing anything.
  let event = result.event;
  if (!event.meetUrl) {
    const reread = await readClassEvent({ token: token.token, eventId: event.eventId });
    if (reread.ok) event = reread.event;
  }

  if (!event.meetUrl) {
    return {
      ok: false,
      code: "refused",
      message: "Google made the calendar entry but has not attached a Meet link to it yet. Try again in a few seconds.",
    };
  }

  const { sessions } = await collections();
  await sessions.updateOne(
    { _id: session._id },
    {
      $set: {
        meetUrl: event.meetUrl,
        meetEventId: event.eventId,
        meetConferenceId: event.conferenceId ?? session.meetConferenceId ?? "",
        meetProvisionedAt: new Date(),
        hostUserId,
        updatedAt: new Date(),
      },
    },
  );
  if (!moving) await noteEventCreated(hostUserId);

  return {
    ok: true,
    meetUrl: event.meetUrl,
    eventId: event.eventId,
    hostEmail: connection.email ?? "your Google account",
    created: !moving,
  };
}

/**
 * Runs after a save that changed the times. Returns `null` when the class was never
 * linked through Google, so the caller stays quiet instead of warning about a manual
 * link it has no business touching. A failure here must never undo the timetable
 * edit — the class list shows the link as out of date and the fix is one click.
 */
export async function syncMeetLinkAfterMove(session: MeetSession): Promise<MeetOutcome | null> {
  if (!session.meetEventId || !session.hostUserId) return null;
  return provisionOnto(session, session.hostUserId);
}

/**
 * Take the room off the host's calendar when a class is cancelled. A cancelled class
 * left on a facilitator's calendar with a live Meet link is how people turn up to
 * nothing. A class whose link was typed by hand has no event id and is left alone —
 * we have no business deleting an appointment we did not make.
 *
 * Returns whether Google confirmed the removal; the database is cleared either way,
 * because the platform must stop pointing students at a class that is not happening.
 */
export async function dropMeet(input: { sessionId: string }): Promise<{ dropped: boolean; confirmed: boolean }> {
  if (!ObjectId.isValid(input.sessionId)) return { dropped: false, confirmed: false };
  const { sessions } = await collections();
  const session = await sessions.findOne({ _id: new ObjectId(input.sessionId) });
  if (!session?._id || !session.meetEventId || !session.hostUserId) {
    return { dropped: false, confirmed: false };
  }

  const token = await accessTokenFor(session.hostUserId);
  const confirmed = token.ok
    ? await deleteClassEvent({ token: token.token, eventId: session.meetEventId })
    : false;

  await sessions.updateOne(
    { _id: session._id },
    {
      $set: { meetUrl: "", meetEventId: "", meetConferenceId: "", updatedAt: new Date() },
      $unset: { hostUserId: "" },
    },
  );
  return { dropped: true, confirmed };
}

function descriptionFor(session: MeetSession) {
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: session.timezone || "Africa/Lagos",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(session.startsAt);
  return [
    `${session.title} — PIGD School of Biodiversity, facilitated by ${session.facilitator}.`,
    `Scheduled for ${when} WAT.`,
    "Students join from the class calendar in the portal, where attendance is taken.",
  ].join("\n");
}
