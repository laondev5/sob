import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatWat, initials, relativeTime } from "./utils";

describe("initials", () => {
  it("takes at most two words, upper-cased", () => {
    expect(initials("Amara Okonkwo")).toBe("AO");
    expect(initials("Barr. Ngozi Eze")).toBe("BN");
  });

  it("survives empty and whitespace-only names", () => {
    expect(initials("")).toBe("");
    expect(initials("   ")).toBe("");
  });
});

describe("formatWat", () => {
  it("renders wall-clock time in Africa/Lagos regardless of the machine zone", () => {
    const utcMidnight = new Date("2027-02-01T00:00:00.000Z");
    expect(formatWat(utcMidnight, { hour: "2-digit", minute: "2-digit", hour12: false })).toBe(
      "01:00",
    );
    expect(formatWat(utcMidnight, { day: "numeric", month: "long", year: "numeric" })).toBe(
      "1 February 2027",
    );
  });
});

describe("relativeTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-02-01T12:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts back in minutes, hours, then days", () => {
    const now = Date.now();
    expect(relativeTime(new Date(now))).toBe("just now");
    expect(relativeTime(new Date(now - 4 * 60_000))).toBe("4 min ago");
    expect(relativeTime(new Date(now - 3 * 3_600_000))).toBe("3 h ago");
    expect(relativeTime(new Date(now - 2 * 86_400_000))).toBe("2 d ago");
  });

  it("switches to an absolute date past a week", () => {
    expect(relativeTime(new Date(Date.now() - 30 * 86_400_000))).toBe("2 Jan");
  });
});
