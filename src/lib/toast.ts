"use client";

import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-client";

/**
 * next-safe-action wraps the `{ ok }` result our actions return in a transport
 * envelope, so a thrown route, a rejected schema and a refused permission each
 * arrive as a different shape. This unwraps all three.
 */
type Envelope<T> = {
  data?: ActionResult<T> | undefined;
  serverError?: { message?: string } | string | undefined;
};

function failureText<T>(envelope: Envelope<T> | null): string {
  const result = envelope?.data;
  if (result && !result.ok) return result.message;
  const serverError = envelope?.serverError;
  if (typeof serverError === "string") return serverError;
  if (serverError?.message) return serverError.message;
  return "That didn’t go through. Check your connection and try again.";
}

/**
 * An error is the longest toast and the one you have to act on. Sonner's 4s
 * default clears it before most people have finished reading it once.
 */
export const ERROR_DURATION = 10_000;

function errorToast(message: string) {
  toast.error(message, { duration: ERROR_DURATION });
}

/**
 * Every mutation reports the same way: one line when it lands, one line when it
 * does not. Pass `null` for `success` when the change is a side effect the user
 * can already see (opening a notification marks it read) — an error still
 * surfaces, because a silent rollback looks like the app ignored the click.
 */
export async function reportAction<T>(
  run: Promise<Envelope<T> | null>,
  success: string | ((data: T) => string) | null,
): Promise<boolean> {
  let envelope: Envelope<T> | null;
  try {
    envelope = await run;
  } catch {
    errorToast("We couldn’t reach the server. Check your connection and try again.");
    return false;
  }
  const result = envelope?.data;
  if (result?.ok) {
    if (success !== null) {
      toast.success(typeof success === "function" ? success(result.data) : success);
    }
    return true;
  }
  errorToast(failureText(envelope));
  return false;
}

/**
 * A mutation that landed but could not finish the whole job — the class saved and
 * Google refused the room, or the record went in and the cohort notification did not.
 * Kept in this module so every confirmation in the app comes from one place and a
 * partial outcome can never be shown with the same weight as a clean one.
 */
export function warnToast(message: string) {
  toast.warning(message, { duration: ERROR_DURATION });
}

export function successToast(message: string) {
  toast.success(message);
}
