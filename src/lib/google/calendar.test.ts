import { describe, expect, it } from "vitest";
import { buildEventBody } from "@/lib/google/calendar";

/**
 * Two mistakes here are expensive enough to be worth pinning: asking Google for a
 * second Meet room when a class moves, and accidentally emailing the cohort through
 * Google instead of through the platform's own notification pipeline.
 */

const base = {
  sessionId: "507f1f77bcf86cd799439011",
  title: "Foundations of biodiversity",
  facilitator: "Dr Amara Okonkwo",
  startsAt: new Date("2027-03-04T17:00:00.000Z"),
  endsAt: new Date("2027-03-04T19:00:00.000Z"),
};

describe("buildEventBody", () => {
  it("asks for a Meet room on create", () => {
    const body = buildEventBody(base);
    expect(body.conferenceData?.createRequest?.conferenceSolutionKey.type).toBe("hangoutsMeet");
    expect(body.conferenceData?.conferenceId).toBeUndefined();
  });

  it("reuses the same request id for the same class and revision", () => {
    // A replayed save must not mint a second room.
    expect(buildEventBody(base).conferenceData?.createRequest?.requestId).toBe(
      buildEventBody(base).conferenceData?.createRequest?.requestId,
    );
  });

  it("keeps the existing conference when a class moves", () => {
    const body = buildEventBody({ ...base, keepConferenceId: "a%2Fb_c" });
    expect(body.conferenceData).toEqual({ conferenceId: "a%2Fb_c" });
    expect(body.conferenceData?.createRequest).toBeUndefined();
  });

  it("carries Lagos times and a 15-minute popup, nothing else", () => {
    const body = buildEventBody(base);
    expect(body.start).toEqual({ dateTime: "2027-03-04T17:00:00.000Z", timeZone: "Africa/Lagos" });
    expect(body.end?.dateTime).toBe("2027-03-04T19:00:00.000Z");
    expect(body.reminders).toEqual({ useDefault: false, overrides: [{ method: "popup", minutes: 15 }] });
  });

  it("names the facilitator so the calendar entry is recognisable", () => {
    const body = buildEventBody(base);
    expect(body.summary).toBe("Foundations of biodiversity");
    expect(body.description).toContain("Dr Amara Okonkwo");
  });

  it("sends no invitations", () => {
    // The absence of attendees is the point: students are notified by the portal, and
    // a Google invite is a channel the office cannot recall. `send=none` is on the
    // request URL, asserted in the integration path.
    expect(buildEventBody(base).attendees).toBeUndefined();
  });

  it("does not add an empty attendee list", () => {
    expect(buildEventBody({ ...base, attendees: [] }).attendees).toBeUndefined();
  });

  it("bounds the title and the attendee count", () => {
    const body = buildEventBody({ ...base, title: "x".repeat(900), attendees: Array.from({ length: 400 }, (_, i) => `s${i}@pigd.example`) });
    expect(body.summary).toHaveLength(300);
    expect(body.attendees).toHaveLength(50);
  });
});
