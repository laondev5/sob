import { describe, expect, it } from "vitest";
import { scrub } from "./audit";

describe("scrub", () => {
  it("keeps dates a real Date so before/after payloads do not lose them", () => {
    const issuedAt = new Date("2027-02-15T00:00:00+01:00");
    const out = scrub({ holderName: "Amina Yusuf", issuedAt }) as { issuedAt: unknown };
    expect(out.issuedAt).toBeInstanceOf(Date);
    expect((out.issuedAt as Date).toISOString()).toBe(issuedAt.toISOString());
  });

  it("still redacts secret-looking keys and clamps long arrays", () => {
    const out = scrub({
      verifyToken: "abc",
      nested: { password: "x", rows: Array.from({ length: 80 }, (_, i) => i) },
    }) as { verifyToken: string; nested: { password: string; rows: number[] } };
    expect(out.verifyToken).toBe("[redacted]");
    expect(out.nested.password).toBe("[redacted]");
    expect(out.nested.rows).toHaveLength(50);
  });
});
