import { beforeAll, describe, expect, it, vi } from "vitest";
import { createState, readState, safeReturn } from "@/lib/google/state";

/**
 * `state` is the only thing that distinguishes a Google redirect the office started
 * from one somebody else started, so these tests are about refusal: a changed byte,
 * an old timestamp and a foreign signature must all read as nothing.
 */

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "b".repeat(32);
});

describe("createState / readState", () => {
  it("round-trips the user, the nonce and a safe return path", () => {
    const created = createState({ userId: "user-1", returnTo: "/admin/settings" });
    const read = readState(created.state);
    expect(read).not.toBeNull();
    expect(read?.userId).toBe("user-1");
    expect(read?.returnTo).toBe("/admin/settings");
    expect(read?.nonce).toBe(created.nonce);
  });

  it("refuses a body whose bytes were changed", () => {
    const created = createState({ userId: "user-1", returnTo: "/admin/timetable" });
    const [body, mac] = created.state.split(".");
    const forged = Buffer.from(JSON.stringify({ u: "admin-9", r: "/admin/timetable", n: created.nonce, e: Date.now() + 60_000 }))
      .toString("base64url");
    expect(readState(`${forged}.${mac}`)).toBeNull();
    expect(body).toBeTruthy();
  });

  it("refuses a signature from a different secret", () => {
    const created = createState({ userId: "user-1", returnTo: "/admin/timetable" });
    const [body] = created.state.split(".");
    process.env.BETTER_AUTH_SECRET = "c".repeat(32);
    expect(readState(`${body}.${created.state.split(".")[1]}`)).toBeNull();
    process.env.BETTER_AUTH_SECRET = "b".repeat(32);
  });

  it("refuses an expired state and nothing at all", () => {
    expect(readState(undefined)).toBeNull();
    expect(readState("")).toBeNull();
    expect(readState("nodothere")).toBeNull();
    expect(readState("not.base64url!!!")).toBeNull();
  });

  it("stops accepting a state after its window", () => {
    // Time is moved rather than the payload rewritten, so this fails for expiry and
    // not for the signature — the two refusals must stay distinguishable.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-05T10:00:00Z"));
      const created = createState({ userId: "user-1", returnTo: "/admin/timetable" });
      expect(readState(created.state)?.userId).toBe("user-1");
      vi.advanceTimersByTime(9 * 60_000);
      expect(readState(created.state)?.userId).toBe("user-1");
      vi.advanceTimersByTime(2 * 60_000);
      expect(readState(created.state)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("issues a different nonce every time", () => {
    const a = createState({ userId: "u", returnTo: "/admin/timetable" });
    const b = createState({ userId: "u", returnTo: "/admin/timetable" });
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.state).not.toBe(b.state);
  });
});

describe("safeReturn", () => {
  it("keeps in-app paths", () => {
    expect(safeReturn("/admin/settings")).toBe("/admin/settings");
    expect(safeReturn("/admin/timetable?cohort=1")).toBe("/admin/timetable?cohort=1");
  });

  it("refuses every way out of the app", () => {
    const fallback = "/admin/timetable";
    expect(safeReturn("https://evil.example/phish")).toBe(fallback);
    // Protocol-relative: `//host` is a valid absolute URL to another origin.
    expect(safeReturn("//evil.example")).toBe(fallback);
    expect(safeReturn("evil.example")).toBe(fallback);
    expect(safeReturn("javascript:alert(1)")).toBe(fallback);
    expect(safeReturn(null)).toBe(fallback);
    expect(safeReturn(undefined)).toBe(fallback);
    // A backslash is treated as a slash by some browsers.
    expect(safeReturn("\\evil.example")).toBe(fallback);
  });

  it("bounds the length so a return path cannot carry a payload", () => {
    expect(safeReturn(`/${"x".repeat(500)}`)).toHaveLength(200);
  });
});
