import * as Sentry from "@sentry/nextjs";
import { DATA_COLLECTION, IGNORED_ERRORS, scrubEvent } from "@/lib/sentry-filter";

const isDev = process.env.NODE_ENV === "development";
const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.SENTRY_ENVIRONMENT ?? (isDev ? "development" : "production"),
  // Sampled fully in dev because `clientTraceMetadata` makes the browser inherit
  // the server's trace: a 0 here silently drops the client's spans too, and the
  // symptom is an error event whose trace context reads client_sample_rate: 0.
  tracesSampleRate: isDev ? 1.0 : 0.1,
  ignoreErrors: IGNORED_ERRORS,
  dataCollection: DATA_COLLECTION,
  beforeSend: scrubEvent,
});
