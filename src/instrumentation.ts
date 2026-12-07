import * as Sentry from "@sentry/nextjs";

/**
 * Next calls `register` once per server instance, before it accepts traffic.
 * The SDK initialisers are imported lazily here because the same file is read
 * by the Node and the Edge runtimes, and each may only import its own bundle.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

/** Covers Server Component render failures, route handlers and middleware. */
export const onRequestError = Sentry.captureRequestError;
