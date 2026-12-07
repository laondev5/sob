import * as Sentry from "@sentry/nextjs";

/**
 * Next calls `register` once per server instance, before it accepts traffic.
 * The SDK initialisers are imported lazily here because the same file is read
 * by the Node and the Edge runtimes, and each may only import its own bundle.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
    await bootstrapIndexes();
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

/**
 * The standalone image carries no `tsx` and no `scripts/`, so `pnpm db:setup` cannot be a
 * deploy step the way it is on a laptop. Indexes are what make the application submit and
 * the notification dedupe atomic — a unique constraint that silently does not exist lets a
 * double-tap create two applications — so a fresh database has to be provisioned by the
 * process that serves the first request. `createIndexes` is idempotent, which makes this
 * safe on every restart.
 *
 * A failure is logged, not thrown: Mongo can be a few seconds behind the app container on
 * boot, and crashing the whole service over it turns a slow start into an outage.
 */
async function bootstrapIndexes() {
  try {
    const { getDb } = await import("./lib/db/client");
    const { ensureIndexes } = await import("./lib/db/indexes");
    await ensureIndexes(await getDb());
  } catch (error) {
    console.error(
      "[boot] index bootstrap failed — unique constraints may not be enforced until this succeeds:",
      error instanceof Error ? error.message : error,
    );
  }
}

/** Covers Server Component render failures, route handlers and proxy. */
export const onRequestError = Sentry.captureRequestError;
