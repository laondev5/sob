import { collections } from "@/lib/db/collections";
import { deleteObject, storageDriver } from "@/lib/storage";

const DAY = 24 * 60 * 60 * 1000;
const NOTIFICATION_TTL_DAYS = 90;
const EMAIL_LOG_TTL_DAYS = 180;
const CRON_RUN_TTL_DAYS = 30;
const SWEEP_BATCH = 50;

export async function purgeOldData(now = new Date()) {
  const { notifications, emailLog, cronRuns } = await collections();
  const [read, emails, runs, uploads] = await Promise.all([
    notifications.deleteMany({
      readAt: { $ne: null, $lt: new Date(now.getTime() - NOTIFICATION_TTL_DAYS * DAY) },
    }),
    emailLog.deleteMany({ createdAt: { $lt: new Date(now.getTime() - EMAIL_LOG_TTL_DAYS * DAY) } }),
    cronRuns.deleteMany({ startedAt: { $lt: new Date(now.getTime() - CRON_RUN_TTL_DAYS * DAY) } }),
    sweepOrphanUploads(now),
  ]);
  return {
    notifications: read.deletedCount,
    emailLog: emails.deletedCount,
    cronRuns: runs.deletedCount,
    uploads,
  };
}

/**
 * A reserved upload key whose PUT never arrived, or whose application was never
 * submitted, leaves a private file with no owner. Nothing else will ever read
 * those rows, so they are removed on a timer rather than kept for forensics —
 * the filename is applicant data.
 */
async function sweepOrphanUploads(now: Date) {
  const { uploads } = await collections();
  const orphans = await uploads
    .find({ status: "pending", expiresAt: { $lt: now } })
    .limit(SWEEP_BATCH)
    .toArray();

  let removed = 0;
  let failed = 0;
  for (const doc of orphans) {
    try {
      await deleteObject(doc.key);
      await uploads.deleteOne({ _id: doc._id });
      removed += 1;
    } catch {
      // A dead provider must not delete the row: keeping it means the next tick retries.
      failed += 1;
    }
  }
  return { scanned: orphans.length, removed, failed, driver: storageDriver() };
}
