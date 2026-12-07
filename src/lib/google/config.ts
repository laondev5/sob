import "server-only";

/**
 * Google is a per-person connection here, not a school-wide service account: a
 * facilitator teaches from their own Gmail, so the Meet space and the calendar
 * invitation have to belong to them. That makes this an ordinary OAuth 2.0
 * authorisation-code flow whose refresh token we hold on their behalf — which is
 * why the token bundle is encrypted at rest (see `crypto.ts`) and never leaves
 * the server.
 */

export const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_CALENDAR_ENDPOINT = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

/**
 * `calendar.events` (not `.quickadd`) — we need to read and update the event when
 * a class moves, and to delete it if the class is cancelled.
 *
 * The Google docs recommend the non-sensitive `.events` scope where the app does
 * not need the whole calendar list; we store nothing from the calendar except the
 * event id and the Meet link the response hands back.
 */
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "openid",
  "email",
  "profile",
] as const;

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

/**
 * The origin this deployment is *called by*, which is not the origin it is bound to.
 *
 * Inside the production container Docker sets `HOSTNAME=0.0.0.0`, and Next builds
 * `request.url` from its own bind address rather than from the `Host` header — proved
 * on the box by curling `127.0.0.1:3000` with a correct `Host:` and still getting
 * `http://0.0.0.0:3000/...` back. So a redirect made from `request.url` sends a
 * browser to an address that does not exist. Every outbound URL in this flow is
 * therefore built from here, and that here is the same base the redirect URI Google
 * is given — if the two disagreed, the exchange would fail on its way home.
 */
export function appOrigin(): string {
  const base =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "http://localhost:3000";
  return base.replace(/\/$/, "");
}

/**
 * The address Google is told about in the Cloud Console must match this exactly,
 * including the port in development, or the exchange fails with `redirect_uri_mismatch`.
 * `GOOGLE_REDIRECT_URI` overrides the derived value for a deployment behind a
 * different origin (a health-check host, a staging box).
 */
export function redirectUri(): string {
  const explicit = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${appOrigin()}/api/google/callback`;
}

export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: redirectUri() };
}

/** False means the Connect button has nothing to talk to; the UI must say so plainly. */
export function googleReady(): boolean {
  return googleConfig() !== null;
}

/** Re-exported so the URL rule has one definition; the client imports `url-rules` directly. */
export { isGoogleMeetUrl } from "./url-rules";
