import { collections } from "@/lib/db/collections";
import { findUserById } from "@/lib/db/users";
import { MAX_EMAIL_ATTEMPTS, TITLE_LIMIT } from "@/lib/notifications";
import { NotificationEmail } from "@/emails/notification";
import { sendEmail } from "@/lib/email/send";

const STALE_CLAIM_MS = 10 * 60 * 1000;
const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export type OutboxResult = { sent: number; failed: number; skipped: number; retried: number };

/**
 * Drains the notification email outbox. Called by the cron tick, never by a
 * request, so a slow or failing provider cannot slow a user down.
 */
export async function flushEmailOutbox(batchSize = 25): Promise<OutboxResult> {
  const { notifications } = await collections();
  const result: OutboxResult = { sent: 0, failed: 0, skipped: 0, retried: 0 };

  // A tick that died mid-send would otherwise strand rows in "sending".
  const reclaimed = await notifications.updateMany(
    {
      emailStatus: "sending",
      emailClaimedAt: { $lt: new Date(Date.now() - STALE_CLAIM_MS) },
    },
    { $set: { emailStatus: "pending" } },
  );
  result.retried = reclaimed.modifiedCount;

  const due = await notifications
    .find({ emailStatus: "pending", emailAttempts: { $lt: MAX_EMAIL_ATTEMPTS } })
    .sort({ createdAt: 1 })
    .limit(batchSize)
    .toArray();

  for (const doc of due) {
    if (!doc._id) continue;
    const claimed = await notifications.findOneAndUpdate(
      { _id: doc._id, emailStatus: "pending" },
      { $set: { emailStatus: "sending", emailClaimedAt: new Date() }, $inc: { emailAttempts: 1 } },
      { returnDocument: "after" },
    );
    if (!claimed) continue; // another tick got there first

    const profile = await findUserById(doc.userId);
    const to = doc.emailTo ?? profile?.email ?? null;
    if (!to) {
      await notifications.updateOne(
        { _id: doc._id },
        { $set: { emailStatus: "skipped", emailError: "no recipient email" } },
      );
      result.skipped += 1;
      continue;
    }

    const react = NotificationEmail({
      recipientName: profile?.name ?? "Student",
      title: doc.title,
      body: doc.body,
      href: doc.href,
      appUrl: appUrl(),
    });

    const send = await sendEmail({
      to,
      subject: doc.title.slice(0, TITLE_LIMIT),
      template: `notification:${doc.type}`,
      react,
      userId: doc.userId,
      payload: { notificationId: doc._id.toHexString(), dedupeKey: doc.dedupeKey },
    });

    if (send.ok) {
      await notifications.updateOne(
        { _id: doc._id },
        { $set: { emailStatus: "sent", emailSentAt: new Date(), emailError: null } },
      );
      result.sent += 1;
      continue;
    }

    if (send.skipped) {
      // Local/dev without Resend keys: keep the queue from spinning on the same rows.
      await notifications.updateOne(
        { _id: doc._id },
        { $set: { emailStatus: "skipped", emailError: send.error ?? "skipped" } },
      );
      result.skipped += 1;
      continue;
    }

    const exhausted = (claimed.emailAttempts ?? 0) >= MAX_EMAIL_ATTEMPTS;
    await notifications.updateOne(
      { _id: doc._id },
      {
        $set: {
          emailStatus: exhausted ? "failed" : "pending",
          emailError: send.error ?? "unknown error",
        },
      },
    );
    result.failed += exhausted ? 1 : 0;
  }

  return result;
}
