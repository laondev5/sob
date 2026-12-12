import { describe, expect, it } from "vitest";
import { trackSchema } from "./application";

describe("trackSchema", () => {
  it("accepts a reference exactly as the receipt prints it, space and all", () => {
    const parsed = trackSchema.safeParse({ ref: "Cohort 2027/A003", email: "a@b.co" });
    expect(parsed.success).toBe(true);
  });

  it("accepts the compact form minted for new cohorts", () => {
    expect(trackSchema.safeParse({ ref: "Cohort2027/A003", email: "a@b.co" }).success).toBe(true);
  });

  it("still refuses markup and shell fragments", () => {
    expect(trackSchema.safeParse({ ref: "C2027/<script>", email: "a@b.co" }).success).toBe(false);
    expect(trackSchema.safeParse({ ref: "$(rm -rf /)", email: "a@b.co" }).success).toBe(false);
  });

  it("lowercases the email so the lookup can match the stored row", () => {
    const parsed = trackSchema.parse({ ref: "C2027/A003", email: "  A@B.CO " });
    expect(parsed.email).toBe("a@b.co");
  });
});
