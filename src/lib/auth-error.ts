/**
 * Turns a Better Auth failure into something a person can act on.
 *
 * Better Auth collapses "no such account" and "wrong password" into the single
 * code INVALID_EMAIL_OR_PASSWORD, and it does that on purpose: a login form
 * that answers "this email isn't registered" is a directory for harvesting
 * accounts. So we keep that ambiguity and get specificity from the *input*
 * instead — the message repeats the exact address that was submitted, which is
 * what lets someone spot `pigdgs.com` where they meant `pigd.org`.
 */

type SignInFailure = {
  code?: string | null;
  message?: string | null;
  status?: number | null;
};

/**
 * The rate limiter answers 429 with `{ message, status, statusText }` and no
 * `code` at all — proved against the running server, not from the type
 * declarations. Keying only off `code` would file a throttle under "couldn't
 * reach the service", which tells someone who is perfectly connected that the
 * site is down, so they retry and stay stuck.
 */
function throttled(error: SignInFailure | null | undefined) {
  return error?.status === 429 || error?.code === "TOO_MANY_REQUESTS";
}

/** The address as submitted, trimmed for display but never silently corrected. */
function shown(email: string | undefined): string {
  const value = email?.trim();
  return value && value.length > 0 ? value : "that address";
}

export function describeSignInError(
  error: SignInFailure | null | undefined,
  submittedEmail?: string,
): string {
  if (throttled(error)) {
    return "Too many attempts from this device. Wait a minute, then try again.";
  }
  switch (error?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "USER_NOT_FOUND":
    case "INVALID_PASSWORD":
      return `We couldn’t sign you in as ${shown(submittedEmail)}. Check the email address and password, then try again.`;

    case "INVALID_EMAIL":
      return `“${shown(submittedEmail)}” isn’t a valid email address. Use the form you@example.com.`;

    case "EMAIL_NOT_VERIFIED":
      return `Confirm ${shown(submittedEmail)} before signing in — we can send you a magic-link email instead.`;

    case "SESSION_EXPIRED":
    case "INVALID_TOKEN":
      return "That sign-in link has expired. Request a new one.";

    case "BAD_REQUEST":
    case "VALIDATION_ERROR":
    case "UNEXPECTED_ERROR":
      return "Our sign-in service didn’t respond properly. Try again in a moment.";

    default:
      // No code and no status means the request never got an answer back — a
      // dropped connection, not a rejected credential. Saying "check your
      // password" here sends people off chasing the wrong thing.
      return "We couldn’t reach the sign-in service. Check your connection and try again.";
  }
}

/**
 * A thrown error is a transport failure; a returned `error` object is an answer
 * from the server. Callers need both paths or a bad connection reads as a wrong
 * password. `activity` keeps the sentence about the thing the person was doing —
 * "while resetting your password" rather than "while signing you in" on a page
 * that never asked them to sign in.
 */
export function describeThrownError(cause: unknown, activity = "signing in"): string {
  if (cause instanceof Error && cause.name === "TypeError") {
    return "We couldn’t reach the account service. Check your connection and try again.";
  }
  return `Something went wrong while ${activity}. Try again in a moment.`;
}

/**
 * Password reset and change. Nothing here may confirm that an address has an
 * account, which is the whole reason `requestPasswordReset` answers the same way
 * whether or not the user exists — a form that says "no account for that address"
 * is a subscriber list for anyone probing the platform.
 */
export function describePasswordError(
  error: SignInFailure | null | undefined,
  kind: "request" | "reset" | "change",
): string {
  if (throttled(error)) {
    return kind === "request"
      ? "You have asked for reset links a few times. Wait about ten minutes before trying again."
      : "Too many attempts from this device. Wait a minute, then try again.";
  }
  switch (error?.code) {
    case "RESET_PASSWORD_DISABLED":
      return "Password reset is not switched on for this deployment. Ask the admissions desk to send you a new activation link.";

    case "INVALID_TOKEN":
    case "TOKEN_EXPIRED":
      return "That link is no longer any good — it has been used, or it is more than an hour old. Request a new one.";

    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_ALREADY_USED":
      return kind === "change"
        ? "Choose a different password: at least 10 characters."
        : "That password is too short. Use at least 10 characters.";

    case "PASSWORD_TOO_LONG":
      return "That password is too long. Keep it under 128 characters.";

    case "INVALID_PASSWORD":
    case "UNAUTHORIZED":
      return "We could not check your current password. Read it back character by character, then try again.";

    case "INVALID_EMAIL":
      return "That is not a valid email address. Use the form you@example.com.";

    case "BAD_REQUEST":
    case "VALIDATION_ERROR":
    case "UNEXPECTED_ERROR":
      return "Our account service didn’t respond properly. Try again in a moment.";

    default:
      return "We couldn’t reach the account service. Check your connection and try again.";
  }
}
