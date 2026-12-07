import { collections } from "@/lib/db/collections";
import { watDayKey } from "@/lib/utils";

/**
 * A sparkline is a claim about history, so every series here is counted from
 * stored documents — nothing is sampled, smoothed or padded. The buckets are
 * programme days (Africa/Lagos), not browser days: a tutor checking the
 * dashboard from a different timezone must still see the same week.
 */
function bucketByWatDay(dates: Date[], days: number, now: Date): number[] {
  const keys: string[] = [];
  for (let back = days - 1; back >= 0; back -= 1) {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - back);
    keys.push(watDayKey(day));
  }
  const counts = new Array<number>(days).fill(0);
  for (const date of dates) {
    const index = keys.indexOf(watDayKey(date));
    if (index >= 0) counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts;
}

/** Notifications created for one user, per programme day, oldest first. */
export async function notificationsByDay(
  userId: string,
  days = 7,
  now = new Date(),
): Promise<number[]> {
  const { notifications } = await collections();
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - days);
  const docs = await notifications
    .find({ userId, createdAt: { $gte: since } })
    .project({ createdAt: 1, _id: 0 })
    .toArray();
  return bucketByWatDay(
    docs.map((doc) => doc.createdAt),
    days,
    now,
  );
}

/** Emails written to the log, per programme day, oldest first. */
export async function emailsByDay(days = 7, now = new Date()): Promise<number[]> {
  const { emailLog } = await collections();
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - days);
  const docs = await emailLog
    .find({ createdAt: { $gte: since } })
    .project({ createdAt: 1, _id: 0 })
    .toArray();
  return bucketByWatDay(
    docs.map((doc) => doc.createdAt),
    days,
    now,
  );
}
