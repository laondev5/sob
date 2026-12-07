import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  safeCallbackUrl,
  signInSchema,
} from "./auth";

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

describe("forgotPasswordSchema", () => {
  it("lowercases the address, because requestPasswordReset matches it verbatim", () => {
    // Sign-up and sign-in lowercase; the reset endpoint does not. A schema that
    // forwarded `Abel@Pigds.org` would answer politely and send nothing.
    expect(forgotPasswordSchema.parse({ email: "  Abel@Pigds.org  " }).email).toBe(
      "abel@pigds.org",
    );
  });

  it("rejects a blank or malformed address with its own message", () => {
    const blank = forgotPasswordSchema.safeParse({ email: "   " });
    expect(blank.success).toBe(false);
    expect(blank.error?.issues[0]?.message).toBe("Enter the email address you signed up with.");

    const malformed = forgotPasswordSchema.safeParse({ email: "abel" });
    expect(malformed.error?.issues[0]?.message).toBe("That is not a valid email address.");
  });
});

describe("resetPasswordSchema", () => {
  const token = "0f2c9e77-1a4b-4c8e-9d3f-6b1a2c3d4e5f";

  it("accepts a fresh token with a password inside the server's own bounds", () => {
    expect(resetPasswordSchema.safeParse({ token, password: "FernAndField", confirm: "FernAndField" }).success).toBe(
      true,
    );
  });

  it("holds the 10-char floor that minPasswordLength enforces", () => {
    const result = resetPasswordSchema.safeParse({ token, password: "shorty", confirm: "shorty" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.find((i) => i.path[0] === "password")?.message).toBe(
      "Use at least 10 characters.",
    );
  });

  it("holds the 128-char ceiling rather than accepting a password the server refuses", () => {
    const long = "a".repeat(129);
    const result = resetPasswordSchema.safeParse({ token, password: long, confirm: long });
    expect(result.error?.issues.find((i) => i.path[0] === "password")?.message).toBe(
      "Passwords longer than 128 characters are refused.",
    );
    expect(resetPasswordSchema.safeParse({ token, password: "a".repeat(128), confirm: "a".repeat(128) }).success).toBe(
      true,
    );
  });

  it("reports a mismatch against the confirm box, not the whole form", () => {
    const result = resetPasswordSchema.safeParse({ token, password: "FernAndField", confirm: "fernandfield" });
    expect(result.success).toBe(false);
    const issue = result.error?.issues.find((i) => i.path[0] === "confirm");
    expect(issue?.message).toBe("The two passwords do not match.");
  });

  it("refuses an empty token so the page renders the dead-link state instead of a form", () => {
    expect(resetPasswordSchema.safeParse({ token: "", password: "FernAndField", confirm: "FernAndField" }).success).toBe(
      false,
    );
  });
});

describe("changePasswordSchema", () => {
  const fields = { currentPassword: "OldAndTattered", confirm: "NewRootsTogether" };

  it("accepts a new password that differs from the current one", () => {
    expect(changePasswordSchema.safeParse({ ...fields, password: "NewRootsTogether" }).success).toBe(true);
  });

  it("refuses to re-set the password it already is", () => {
    const result = changePasswordSchema.safeParse({ ...fields, password: "OldAndTattered" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.find((i) => i.path[0] === "password")?.message).toBe(
      "Choose a password you have not used here before.",
    );
  });

  it("asks for the current password before anything changes", () => {
    const result = changePasswordSchema.safeParse({ ...fields, currentPassword: "", password: "NewRootsTogether" });
    expect(result.error?.issues.find((i) => i.path[0] === "currentPassword")?.message).toBe(
      "Enter your current password.",
    );
  });

  it("leaves signOutEverywhere optional, defaulting to nothing sent", () => {
    expect(changePasswordSchema.safeParse({ ...fields, password: "NewRootsTogether" }).success).toBe(true);
    expect(changePasswordSchema.parse({ ...fields, password: "NewRootsTogether", signOutEverywhere: false }).signOutEverywhere).toBe(false);
  });
});
