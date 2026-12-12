import { describe, expect, it } from "vitest";
import { refLookupPattern } from "./applications";

const matches = (typed: string, stored: string) =>
  new RegExp(`^${refLookupPattern(typed)}$`, "i").test(stored);

describe("refLookupPattern", () => {
  it("matches the compact stored ref from a spaced input and vice versa", () => {
    expect(matches("Cohort 2027/A004", "Cohort2027/A004")).toBe(true);
    expect(matches("Cohort2027/A004", "Cohort 2027/A003".replace("A003", "A004"))).toBe(true);
    expect(matches("Cohort2027/A003", "Cohort 2027/A003")).toBe(true);
  });

  it("keeps the reference case-insensitive", () => {
    expect(matches("cohort2027/a004", "Cohort2027/A004")).toBe(true);
  });

  it("still refuses a different reference", () => {
    expect(matches("Cohort C2027/A003", "Cohort2027/A003")).toBe(false);
    expect(matches("Cohort2027/A004", "Cohort2027/A003")).toBe(false);
  });

  it("escapes regex syntax in the typed reference", () => {
    expect(matches("A/B(C", "A/B(C")).toBe(true);
    expect(matches("A.B", "AXB")).toBe(false);
  });
});
