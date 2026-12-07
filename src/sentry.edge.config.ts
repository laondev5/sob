import * as Sentry from "@sentry/nextjs";
import { DATA_COLLECTION, IGNORED_ERRORS, scrubEvent } from "@/lib/sentry-filter";

const isDev = process.env.NODE_ENV === "development";
const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.SENTRY_ENVIRONMENT ?? (isDev ? "development" : "production"),
  tracesSampleRate: isDev ? 1.0 : 0.1,
  ignoreErrors: IGNORED_ERRORS,
  // Edge has no filesystem and no Mongo, but `/api/cron/tick` and any future
  // middleware run here, and a failure there is invisible without this.
  dataCollection: DATA_COLLECTION,
  beforeSend: scrubEvent,
});
