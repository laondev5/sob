import { describe, expect, it } from "vitest";
import { describeSignInError, describeThrownError } from "./auth-error";

describe("describeSignInError", () => {
  it("repeats the submitted address so a typo is visible", () => {
    const message = describeSignInError(
      { code: "INVALID_EMAIL_OR_PASSWORD" },
      "admin@pigdgs.com",
    );
    expect(message).toContain("admin@pigdgs.com");
    expect(message).toMatch(/check the email address and password/i);
  });

  it("never claims the account does not exist", () => {
    // The whole reason the code is collapsed is enumeration resistance; the copy
    // must not undo it.
    const message = describeSignInError({ code: "USER_NOT_FOUND" }, "a@b.co");
    expect(message).not.toMatch(/not registered|doesn.t exist|no account/i);
  });

  it("falls back to a neutral phrase when no email was captured", () => {
    expect(describeSignInError({ code: "INVALID_EMAIL_OR_PASSWORD" })).toContain("that address");
  });

  it("quotes the offending value for a malformed address", () => {
    expect(describeSignInError({ code: "INVALID_EMAIL" }, "nope")).toContain("“nope”");
  });

  it("names the real cause for the failures that are not credential guesses", () => {
    expect(describeSignInError({ code: "TOO_MANY_REQUESTS" })).toMatch(/too many attempts/i);
    expect(describeSignInError({ code: "EMAIL_NOT_VERIFIED" }, "a@b.co")).toMatch(/confirm/i);
    expect(describeSignInError({ code: "INVALID_TOKEN" })).toMatch(/expired/i);
  });

  it("treats an absent code as a transport problem, not a wrong password", () => {
    expect(describeSignInError({ code: null }, "a@b.co")).toMatch(/connection/i);
  });

  it("trims the address for display without altering it", () => {
    expect(describeSignInError({ code: "INVALID_EMAIL" }, "  spaced@example.com  ")).toContain(
      "spaced@example.com",
    );
  });
});

describe("describeThrownError", () => {
  it("reads a TypeError as a dropped connection", () => {
    expect(describeThrownError(new TypeError("Failed to fetch"))).toMatch(/connection/i);
  });

  it("keeps any other throw generic", () => {
    expect(describeThrownError(new Error("boom"))).toMatch(/try again/i);
  });
});
