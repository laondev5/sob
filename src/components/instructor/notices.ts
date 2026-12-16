/** Fixed OAuth callback codes shared by the instructor dashboard and calendar. */
export const INSTRUCTOR_GOOGLE_NOTICE: Record<string, { tone: "success" | "warn" | "danger"; body: string }> = {
  connected: {
    tone: "success",
    body: "Google connected. Classes you publish from now on get their Meet room on this account.",
  },
  denied: {
    tone: "warn",
    body: "You declined the Google permission, so nothing was connected. Connect again whenever you are ready.",
  },
  refused: {
    tone: "danger",
    body: "Google would not grant access. Check the address is a real Gmail account, then try again.",
  },
  not_configured: {
    tone: "warn",
    body: "This server has no Google credentials yet, so a class link cannot be created.",
  },
  not_staff: {
    tone: "danger",
    body: "Only teaching accounts — the programme team and instructors — can connect a Google account for online classes.",
  },
  bad_state: {
    tone: "danger",
    body: "That sign-in attempt had expired or was started elsewhere. Press Connect Google to start again.",
  },
  bad_nonce: {
    tone: "danger",
    body: "That sign-in did not match the browser that started it. Press Connect Google to try again.",
  },
  wrong_user: {
    tone: "danger",
    body: "You were signed out or switched accounts part way through. Sign in and try again.",
  },
  no_code: {
    tone: "danger",
    body: "Google returned without an authorisation code. Start the connection again.",
  },
  no_identity: {
    tone: "danger",
    body: "Google did not say which account was used. Press Connect Google and try again.",
  },
  storage: {
    tone: "danger",
    body: "The connection could not be saved. Nothing was lost — try again, and check the database if it repeats.",
  },
};
