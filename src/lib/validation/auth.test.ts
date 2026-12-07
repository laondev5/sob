import { describe, expect, it } from "vitest";
import { safeCallbackUrl, signInSchema } from "./auth";

describe("safeCallbackUrl", () => {
  it("accepts same-site relative paths", () => {
    expect(safeCallbackUrl("/portal")).toBe("/portal");
    expect(safeCallbackUrl("/portal/assessments/7")).toBe("/portal/assessments/7");
  });

  it("rejects protocol-relative and absolute URLs, which would leave the site", () => {
    expect(safeCallbackUrl("//evil.example")).toBeNull();
    expect(safeCallbackUrl("https://evil.example/portal")).toBeNull();
    expect(safeCallbackUrl("http://localhost:3000/admin")).toBeNull();
  });

  it("rejects anything that is not a single string", () => {
    expect(safeCallbackUrl(undefined)).toBeNull();
    expect(safeCallbackUrl(["/portal", "/portal"])).toBeNull();
    expect(safeCallbackUrl("portal")).toBeNull();
  });
});

describe("signInSchema", () => {
  it("trims the email and keeps the password verbatim", () => {
    const parsed = signInSchema.parse({ email: "  A@pigd.org  ", password: " spaced pass " });
    expect(parsed.email).toBe("A@pigd.org");
    expect(parsed.password).toBe(" spaced pass ");
  });

  it("gives a field-level message for each invalid input", () => {
    const result = signInSchema.safeParse({ email: "not-an-email", password: "" });
    expect(result.success).toBe(false);
    const issues = result.error?.issues ?? [];
    expect(issues.find((i) => i.path[0] === "email")).toBeDefined();
    expect(issues.find((i) => i.path[0] === "password")?.message).toBe("Enter your password.");
  });

  it("treats a missing rememberMe as absent rather than invalid", () => {
    expect(signInSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });
});
