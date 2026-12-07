import * as Sentry from "@sentry/nextjs";
import { createSafeActionClient, DEFAULT_SERVER_ERROR_MESSAGE } from "next-safe-action";

/**
 * Every mutation goes through this client. Authorisation is *not* implied by the
 * client — each action calls `getSession()` (or `requireRole`) and returns a
 * typed `{ ok: false, code, message }` rather than throwing at the boundary.
 */
export const actionClient = createSafeActionClient({
  defaultValidationErrorsShape: "flattened",
  handleServerError: (error) => {
    console.error("[action]", error);
    // The user sees one generic sentence on purpose, which is exactly why the
    // real cause has to be recorded somewhere they never see. This is the only
    // seam all fifteen action modules pass through, so it is the only place
    // that needs the report.
    Sentry.captureException(error);
    return DEFAULT_SERVER_ERROR_MESSAGE;
  },
});

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

export function fail(code: string, message: string) {
  return { ok: false as const, code, message };
}

export function succeeded<T>(data: T) {
  return { ok: true as const, data };
}
