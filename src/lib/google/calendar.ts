import "server-only";
import { GOOGLE_CALENDAR_ENDPOINT } from "./config";
import { isGoogleMeetUrl } from "./config";

/**
 * The Calendar API is the only supported way to get a real Meet link: a Meet
 * space exists because a Google event asked for one, and a hand-typed
 * `meet.google.com/xxx-xxxx-xxx` is a guess at an address that may belong to
 * somebody else. So a class either has an event id behind its link or it has no
 * link at all.
 */

export type MeetEvent = {
  eventId: string;
  meetUrl: string | null;
  htmlLink: string | null;
  /** Google's own "join" entry point when it declines to name a meeting code. */
  conferenceId: string | null;
};

export type CalendarResult =
  | { ok: true; event: MeetEvent }
  | { ok: false; code: string; message: string };

type EventBody = {
  summary: string;
  description: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  /**
   * The class is created on the facilitator's calendar and they are its organiser
   * by definition; adding students as attendees would send a second, uncontrolled
   * email through Google on top of the notification the portal already sends.
   */
  attendees?: Array<{ email: string }>;
  /**
   * Either ask Google for a space (`createRequest`) or tell it to keep the one the
   * event already has (`conferenceId`). A PATCH that sends a fresh `createRequest`
   * for an event that already has a conference asks for a *second* Meet space, so
   * moving a class must never do that.
   */
  conferenceData?: {
    createRequest?: {
      requestId: string;
      conferenceSolutionKey: { type: "hangoutsMeet" };
    };
    conferenceId?: string;
  };
  reminders: { useDefault: false; overrides: Array<{ method: "popup"; minutes: number }> };
};

const TIMEZONE = "Africa/Lagos";

/** A stable per-class request id: Google will not mint a second space for the same one. */
function requestId(sessionId: string, revision: number) {
  return `sob-${sessionId.slice(0, 12)}-r${revision}`.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60);
}

export function buildEventBody(input: {
  sessionId: string;
  title: string;
  facilitator: string;
  startsAt: Date;
  endsAt: Date;
  description?: string;
  revision?: number;
  attendees?: string[];
  /** The conference already on this event — pass it so a move keeps the same Meet room. */
  keepConferenceId?: string;
}): EventBody {
  const stamp = (value: Date) => value.toISOString();
  return {
    summary: input.title.slice(0, 300),
    description:
      input.description ??
      `School of Biodiversity online class with ${input.facilitator}. Join from the class calendar in the portal.`,
    start: { dateTime: stamp(input.startsAt), timeZone: TIMEZONE },
    end: { dateTime: stamp(input.endsAt), timeZone: TIMEZONE },
    ...(input.attendees?.length ? { attendees: input.attendees.slice(0, 50).map((email) => ({ email })) } : {}),
    conferenceData: input.keepConferenceId
      ? { conferenceId: input.keepConferenceId }
      : {
          createRequest: {
            requestId: requestId(input.sessionId, input.revision ?? 1),
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 15 }] },
  };
}

/**
 * `send=none` deliberately: the platform owns student notifications (see
 * `docs/standards/notifications.md`), and a Google invitation would be a second,
 * unauditable channel that the office cannot recall when a class moves.
 */
export async function createClassEvent(input: {
  token: string;
  body: EventBody;
}): Promise<CalendarResult> {
  return send("POST", GOOGLE_CALENDAR_ENDPOINT, input.token, input.body);
}

export async function updateClassEvent(input: {
  token: string;
  eventId: string;
  body: EventBody;
}): Promise<CalendarResult> {
  return send("PATCH", `${GOOGLE_CALENDAR_ENDPOINT}/${encodeURIComponent(input.eventId)}`, input.token, input.body);
}

export async function deleteClassEvent(input: { token: string; eventId: string }): Promise<boolean> {
  try {
    const response = await fetch(`${GOOGLE_CALENDAR_ENDPOINT}/${encodeURIComponent(input.eventId)}?send=none`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${input.token}` },
      cache: "no-store",
    });
    // 410 means the event is already gone, which is the outcome we wanted anyway.
    return response.ok || response.status === 410 || response.status === 404;
  } catch {
    return false;
  }
}

async function send(
  method: "POST" | "PATCH",
  url: string,
  token: string,
  body: EventBody,
): Promise<CalendarResult> {
  let response: Response;
  try {
    response = await fetch(`${url}?conferenceDataVersion=1&send=none`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { ok: false, code: "network", message: "Google Calendar could not be reached." };
  }

  const payload = (await response.json().catch(() => null)) as GoogleEventPayload | null;
  if (!response.ok) {
    return {
      ok: false,
      code: payload?.error?.code ? String(payload.error.code) : `http_${response.status}`,
      message: payload?.error?.message ?? "Google refused to create the class event.",
    };
  }
  if (!payload?.id) return { ok: false, code: "empty", message: "Google returned an event we could not read." };

  const entry = payload.conferenceData?.entryPoints?.find((point) => point.entryPointType === "video")?.uri;
  return {
    ok: true,
    event: {
      eventId: payload.id,
      meetUrl: entry && isGoogleMeetUrl(entry) ? entry : null,
      htmlLink: payload.htmlLink ?? null,
      conferenceId: payload.conferenceData?.conferenceId ?? null,
    },
  };
}

type GoogleEventPayload = {
  id?: string;
  htmlLink?: string;
  conferenceData?: {
    conferenceId?: string;
    conferenceSolution?: { key?: { type?: string } };
    entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
  };
  error?: { code?: string | number; message?: string };
};

/**
 * The API returns the Meet link on a second read when the space is still being
 * provisioned, so a caller that gets `meetUrl: null` should re-fetch once rather
 * than telling the facilitator the class has no link.
 */
export async function readClassEvent(input: { token: string; eventId: string }): Promise<CalendarResult> {
  try {
    const response = await fetch(`${GOOGLE_CALENDAR_ENDPOINT}/${encodeURIComponent(input.eventId)}`, {
      headers: { authorization: `Bearer ${input.token}` },
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as GoogleEventPayload | null;
    if (!response.ok || !payload?.id) {
      return {
        ok: false,
        code: payload?.error?.code ? String(payload.error.code) : `http_${response.status}`,
        message: "That Google event could not be read.",
      };
    }
    const entry = payload.conferenceData?.entryPoints?.find((point) => point.entryPointType === "video")?.uri;
    return {
      ok: true,
      event: {
        eventId: payload.id,
        meetUrl: entry && isGoogleMeetUrl(entry) ? entry : null,
        htmlLink: payload.htmlLink ?? null,
        conferenceId: payload.conferenceData?.conferenceId ?? null,
      },
    };
  } catch {
    return { ok: false, code: "network", message: "Google Calendar could not be reached." };
  }
}
