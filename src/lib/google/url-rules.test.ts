import { describe, expect, it } from "vitest";
import { isGoogleMeetUrl, isMeetRoomUrl } from "@/lib/google/url-rules";

/**
 * A stored Meet URL is rendered as a clickable link on student pages, so the
 * allow-list is the only thing between a database row and a phishing redirect.
 * These cases are the ones that actually look safe at a glance.
 */

describe("isGoogleMeetUrl", () => {
  it("accepts the two Google hosts over https", () => {
    expect(isGoogleMeetUrl("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isGoogleMeetUrl("https://meet.google.com/xyz-abcde-fgh?authuser=0")).toBe(true);
    expect(isGoogleMeetUrl("https://calendar.google.com/calendar/appointments/salesabc")).toBe(true);
  });

  it("refuses everything that only looks like a Google host", () => {
    expect(isGoogleMeetUrl("https://meet.google.com.evil.example/abc-defg-hij")).toBe(false);
    expect(isGoogleMeetUrl("https://evil.example/?next=https://meet.google.com/abc-defg-hij")).toBe(false);
    expect(isGoogleMeetUrl("https://meet.google.com.evil.example")).toBe(false);
    expect(isGoogleMeetUrl("https://evil.example/meet.google.com/abc-defg-hij")).toBe(false);
    expect(isGoogleMeetUrl("http://meet.google.com/abc-defg-hij")).toBe(false);
    expect(isGoogleMeetUrl("//meet.google.com/abc-defg-hij")).toBe(false);
    expect(isGoogleMeetUrl("meet.google.com/abc-defg-hij")).toBe(false);
    expect(isGoogleMeetUrl("javascript:alert(document.domain)")).toBe(false);
    expect(isGoogleMeetUrl("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==")).toBe(false);
    expect(isGoogleMeetUrl("")).toBe(false);
    expect(isGoogleMeetUrl("https://meet.google.com:443@evil.example/")).toBe(false);
  });
});

describe("isMeetRoomUrl", () => {
  it("recognises an actual room and nothing else", () => {
    expect(isMeetRoomUrl("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isMeetRoomUrl("https://meet.google.com/abb-aaaa-bbb")).toBe(true);
    // A calendar entry is fine to store but is not itself a room.
    expect(isMeetRoomUrl("https://calendar.google.com/calendar/x")).toBe(false);
    expect(isMeetRoomUrl("https://meet.google.com/")).toBe(false);
  });
});
