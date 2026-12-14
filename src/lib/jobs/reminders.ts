import { collections } from "@/lib/db/collections";
import { notifyMany, type NotifyInput } from "@/lib/notifications";
import { formatWat } from "@/lib/utils";

const OFFSETS = [
  { label: "3d", ms: 3 * 24 * 60 * 60 * 1000 },
  { label: "1d", ms: 24 * 60 * 60 * 1000 },
  { label: "1h", ms: 60 * 60 * 1000 },
] as const;

/** Check-in opens this long before the class starts. */
export const CHECKIN_OPEN_BEFORE_MS = 10 * 60 * 1000;

function when(startsAt: Date) {
  return `${formatWat(startsAt)} UTC+1`;
}

/**
 * Turns upcoming classes into notifications. A reminder is due once its offset
 * has passed while the class is still in the future, so a missed tick simply
 * gets picked up on the next one — and the unique (userId, dedupeKey) index
 * means a doubled tick never doubles the alert.
 */
export async function queueClassReminders(now = new Date()) {
  const { sessions, enrollments } = await collections();
  const due = await sessions
    .find({
      status: { $in: ["scheduled", "live"] },
      startsAt: { $gt: now, $lte: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000) },
    })
    .sort({ startsAt: 1 })
    .limit(200)
    .toArray();

  let inserted = 0;
  let skipped = 0;

  for (const session of due) {
    if (!session._id) continue;
    const offsets = OFFSETS.filter(({ ms }) => now.getTime() >= session.startsAt.getTime() - ms);
    if (offsets.length === 0) continue;

    const students = await enrollments
      .find({ cohortId: session.cohortId, status: "active" })
      .project<{ userId: string; name: string; email: string }>({
        _id: 0,
        userId: 1,
        name: 1,
        email: 1,
      })
      .toArray();

    for (const { label, ms } of offsets) {
      const lead = Math.round(ms / 3_600_000);
      const leadText = label === "1h" ? "1 hour" : `${lead / 24} day${lead / 24 === 1 ? "" : "s"}`;
      const rows: NotifyInput[] = students.map((student) => ({
        userId: student.userId,
        email: student.email,
        type: "class_reminder",
        title: `${session.title} starts in ${leadText}`,
        body: `${when(session.startsAt)} with ${session.facilitator}. Join from the class calendar.`,
        href: `/portal/calendar`,
        dedupeKey: `class:${session._id!.toHexString()}:${label}`,
      }));
      const result = await notifyMany(rows);
      inserted += result.created;
      skipped += result.duplicate;
    }

    const opensAt = session.startsAt.getTime() - CHECKIN_OPEN_BEFORE_MS;
    if (now.getTime() >= opensAt && now.getTime() <= session.startsAt.getTime()) {
      const rows: NotifyInput[] = students.map((student) => ({
        userId: student.userId,
        email: student.email,
        type: "checkin_open",
        title: `Check-in is open — ${session.title}`,
        body: `Class starts at ${when(session.startsAt)}. Check in to be marked present.`,
        href: `/portal/calendar`,
        dedupeKey: `class:${session._id!.toHexString()}:checkin`,
        sendEmail: false,
      }));
      const result = await notifyMany(rows);
      inserted += result.created;
      skipped += result.duplicate;
    }
  }

  return { classes: due.length, inserted, skipped };
}
