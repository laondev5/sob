import * as Sentry from "@sentry/nextjs";
import { collections } from "@/lib/db/collections";
import { settleClosedSessions } from "@/lib/services/attendance";
import { flushEmailOutbox } from "./emailOutbox";
import { queueClassReminders } from "./reminders";
import { purgeOldData } from "./cleanup";

export type TickResult = {
  ok: boolean;
  durationMs: number;
  results: Record<string, unknown>;
};

/**
 * Runs every scheduled job once. Jobs are independent: one throwing must not
 * stop the others, and each is idempotent, so overlapping or repeated ticks are
 * safe without a distributed lock.
 */
export async function runCronTick(source = "cloudflare-worker"): Promise<TickResult> {
  const startedAt = new Date();
  const results: Record<string, unknown> = {};

  const jobs: Array<[string, () => Promise<unknown>]> = [
    ["reminders", queueClassReminders],
    ["attendance", settleClosedSessions],
    ["emailOutbox", flushEmailOutbox],
    ["cleanup", purgeOldData],
  ];

  for (const [name, job] of jobs) {
    try {
      results[name] = await job();
    } catch (error) {
      // The failure is deliberately swallowed so one job cannot stop the rest,
      // which is also what would hide it: report here or the only trace of a
      // job that fails every five minutes is a red check-in with no stack.
      Sentry.withScope((scope) => {
        scope.setContext("cron", { job: name, source });
        Sentry.captureException(error);
      });
      results[name] = { error: error instanceof Error ? error.message : "unknown error" };
    }
  }

  const finishedAt = new Date();
  const ok = Object.values(results).every((value) => !(value as { error?: string })?.error);

  try {
    const { cronRuns } = await collections();
    await cronRuns.insertOne({
      source,
      startedAt,
      finishedAt,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      results,
      ok,
    });
  } catch {
    // Losing the run record must not make the tick report failure to Cloudflare.
  }

  return { ok, durationMs: finishedAt.getTime() - startedAt.getTime(), results };
}
