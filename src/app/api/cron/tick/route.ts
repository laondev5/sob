import { timingSafeEqual } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { runCronTick } from "@/lib/jobs/tick";

export const dynamic = "force-dynamic";

const MONITOR_SLUG = "sob-cron-tick";

/**
 * Matches `crons` in infra/cron-worker/wrangler.jsonc. Sentry creates the
 * monitor from this config on the first check-in, so the schedule lives with the
 * code that runs it rather than in a dashboard nobody audits.
 */
const MONITOR_CONFIG = {
  schedule: { type: "crontab" as const, value: "*/5 * * * *" },
  timezone: "Africa/Lagos",
  checkinMargin: 5,
  maxRuntime: 10,
  failureIssueThreshold: 1,
  recoveryThreshold: 1,
};

// A check-in per environment is a separate monitor against the free plan's
// single cron monitor, so only the deployed app reports. A laptop ticking once
// by hand would otherwise spend the allowance on a schedule no one keeps.
const monitors = process.env.NODE_ENV === "production";

function tokenMatches(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The only entry point for scheduled work. A Cloudflare Worker cron trigger
 * calls this every five minutes (see infra/cron-worker and ADR 0002); the
 * VPS never exposes a scheduler of its own.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) {
    return NextResponse.json(
      { ok: false, error: "cron_not_configured", hint: "Set CRON_SECRET to at least 32 characters." },
      { status: 500 },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!tokenMatches(token, secret)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  // The opening check-in is what makes "the Worker never called us" visible: a
  // tick that starts but never finishes trips maxRuntime instead of looking
  // merely quiet.
  const startedAt = Date.now();
  const checkInId = monitors
    ? Sentry.captureCheckIn({ monitorSlug: MONITOR_SLUG, status: "in_progress" }, MONITOR_CONFIG)
    : undefined;

  const result = await runCronTick(request.headers.get("x-cron-source") ?? "cloudflare-worker");

  if (checkInId) {
    Sentry.captureCheckIn(
      {
        checkInId,
        monitorSlug: MONITOR_SLUG,
        // runCronTick swallows per-job errors into its result, so a job that
        // fails every tick throws nothing for the SDK to notice. The result is
        // the only place the truth is, and it decides the check-in status.
        status: result.ok ? "ok" : "error",
        duration: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
      },
      MONITOR_CONFIG,
    );
  }

  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
