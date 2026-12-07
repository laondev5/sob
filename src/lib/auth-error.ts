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
};

/** The address as submitted, trimmed for display but never silently corrected. */
function shown(email: string | undefined): string {
  const value = email?.trim();
  return value && value.length > 0 ? value : "that address";
}

export function describeSignInError(
  error: SignInFailure | null | undefined,
  submittedEmail?: string,
): string {
  switch (error?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "USER_NOT_FOUND":
    case "INVALID_PASSWORD":
      return `We couldn’t sign you in as ${shown(submittedEmail)}. Check the email address and password, then try again.`;

    case "INVALID_EMAIL":
      return `“${shown(submittedEmail)}” isn’t a valid email address. Use the form you@example.com.`;

    case "EMAIL_NOT_VERIFIED":
      return `Confirm ${shown(submittedEmail)} before signing in — we can send you a magic-link email instead.`;

    case "TOO_MANY_REQUESTS":
      return "Too many attempts from this device. Wait a minute, then try again.";

    case "SESSION_EXPIRED":
    case "INVALID_TOKEN":
      return "That sign-in link has expired. Request a new one.";

    case "BAD_REQUEST":
    case "UNEXPECTED_ERROR":
      return "Our sign-in service didn’t respond properly. Try again in a moment.";

    default:
      // No code means the request never got a structured answer back — a dropped
      // connection, not a rejected credential. Saying "check your password" here
      // sends people off chasing the wrong thing.
      return "We couldn’t reach the sign-in service. Check your connection and try again.";
  }
}

/**
 * A thrown error is a transport failure; a returned `error` object is an answer
 * from the server. Callers need both paths or a bad connection reads as a wrong
 * password.
 */
export function describeThrownError(cause: unknown): string {
  if (cause instanceof Error && cause.name === "TypeError") {
    return "We couldn’t reach the sign-in service. Check your connection and try again.";
  }
  return "Something went wrong while signing you in. Try again in a moment.";
}
