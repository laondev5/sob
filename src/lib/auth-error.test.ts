import { describe, expect, it } from "vitest";
import { describePasswordError, describeSignInError, describeThrownError } from "./auth-error";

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

  it("reads the throttle by status, because that is the shape the server sends", () => {
    // Captured from a live 429 on /api/auth/request-password-reset: the limiter
    // returns message + status only, with no code field at all.
    const observed = {
      message: "Too many requests. Please try again later.",
      status: 429,
      statusText: "Too Many Requests",
    };
    expect(describeSignInError(observed, "a@b.co")).toMatch(/too many attempts/i);
    expect(describeSignInError(observed, "a@b.co")).not.toMatch(/connection/i);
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

describe("describePasswordError", () => {
  const codes = [
    "TOO_MANY_REQUESTS",
    "RESET_PASSWORD_DISABLED",
    "INVALID_TOKEN",
    "TOKEN_EXPIRED",
    "PASSWORD_TOO_SHORT",
    "PASSWORD_ALREADY_USED",
    "PASSWORD_TOO_LONG",
    "INVALID_PASSWORD",
    "UNAUTHORIZED",
    "INVALID_EMAIL",
    "BAD_REQUEST",
    "UNEXPECTED_ERROR",
    "USER_NOT_FOUND",
    "NOSuch_CODE",
    undefined,
  ] as const;

  it("gives every code a sentence a person can act on", () => {
    for (const kind of ["request", "reset", "change"] as const) {
      for (const code of codes) {
        const message = describePasswordError(code ? { code } : null, kind);
        expect(message.length, `${kind}/${String(code)}`).toBeGreaterThan(20);
      }
    }
  });

  it("never confirms or denies that an address has an account", () => {
    // Same rule as sign-in: the reset form is the other way to ask "is this
    // person registered?", so an unknown code must not become an oracle.
    for (const kind of ["request", "reset", "change"] as const) {
      for (const code of codes) {
        expect(
          describePasswordError(code ? { code } : null, kind),
          `${kind}/${String(code)}`,
        ).not.toMatch(/not registered|doesn.t exist|no (such )?account|isn.t signed up/i);
      }
    }
  });

  it("separates the ten-minute reset throttle from the generic one", () => {
    expect(describePasswordError({ code: "TOO_MANY_REQUESTS" }, "request")).toMatch(/ten minutes/i);
    expect(describePasswordError({ code: "TOO_MANY_REQUESTS" }, "reset")).toMatch(/wait a minute/i);
  });

  it("still names the throttle when the response has no code", () => {
    // The exact object the client sees after five reset requests, so a working
    // server can never be described as unreachable.
    const observed = {
      message: "Too many requests. Please try again later.",
      status: 429,
      statusText: "Too Many Requests",
    };
    expect(describePasswordError(observed, "request")).toMatch(/ten minutes/i);
    expect(describePasswordError(observed, "change")).toMatch(/wait a minute/i);
    for (const kind of ["request", "reset", "change"] as const) {
      expect(describePasswordError(observed, kind)).not.toMatch(/couldn.t reach/i);
    }
  });

  it("points a dead link back at a new request instead of at support", () => {
    for (const code of ["INVALID_TOKEN", "TOKEN_EXPIRED"] as const) {
      expect(describePasswordError({ code }, "reset")).toMatch(/request a new one/i);
    }
  });

  it("names the password rules the server actually applies", () => {
    expect(describePasswordError({ code: "PASSWORD_TOO_SHORT" }, "reset")).toMatch(/10 characters/i);
    expect(describePasswordError({ code: "PASSWORD_TOO_LONG" }, "change")).toMatch(/128 characters/i);
  });

  it("treats a missing code as a connection problem, never as a wrong password", () => {
    // An offline laptop produces `{}` from the client; telling someone their
    // current password is wrong would send them changing a password that works.
    expect(describePasswordError(null, "change")).toMatch(/connection/i);
    expect(describePasswordError(null, "change")).not.toMatch(/incorrect password/i);
  });

  it("explains a misconfigured deployment rather than blaming the person", () => {
    expect(describePasswordError({ code: "RESET_PASSWORD_DISABLED" }, "request")).toMatch(/not switched on/i);
  });
});
