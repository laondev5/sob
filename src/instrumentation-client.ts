import * as Sentry from "@sentry/nextjs";
import { DATA_COLLECTION, DENY_URLS, IGNORED_ERRORS, scrubEvent } from "@/lib/sentry-filter";

const isDev = process.env.NODE_ENV === "development";
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  // Without a DSN the SDK stays inert instead of warning on every page load, so
  // a laptop with no Sentry credentials behaves exactly as it did before this
  // file existed.
  enabled: Boolean(dsn),
  // Staging and production are the same NODE_ENV, so the label has to come from
  // the deploy. Without it a staging crash is filed as a production one.
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? (isDev ? "development" : "production"),
  // Sampling every trace locally costs nothing but CPU on one laptop and is the
  // only way to see the trace that proves the wiring works. Production starts at
  // 10%: traces are the expensive half of the bill. Errors stay at 100% both.
  tracesSampleRate: isDev ? 1.0 : 0.1,
  // Session replay records the DOM. Sampling it continuously would mean
  // recording students typing into the application form; sampling only on error
  // gives a video of the moment something broke and nothing before it.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  integrations: [
    Sentry.replayIntegration({
      // Default masking kept explicit: every text node becomes a block, every
      // <img>/<video> is hidden, so a replay cannot show a certificate or a
      // mark even when one is on screen.
      maskAllText: true,
      blockAllMedia: true,
      maskAllInputs: true,
    }),
  ],
  ignoreErrors: IGNORED_ERRORS,
  denyUrls: DENY_URLS,
  dataCollection: DATA_COLLECTION,
  beforeSend: scrubEvent,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
