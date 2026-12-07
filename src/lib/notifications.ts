import { ObjectId, type ClientSession } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { NotificationDoc, NotificationType } from "@/lib/db/types";

export const MAX_EMAIL_ATTEMPTS = 3;
export const TITLE_LIMIT = 90;
export const BODY_LIMIT = 240;

export type NotifyInput = {
  userId: string;
  /** Cached for the outbox; falls back to the user document when omitted. */
  email?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  /** Stable, event-scoped key — e.g. `class:<sessionId>:1h`. Same key = same notification, once. */
  dedupeKey: string;
  /** Default true. Only system/security notes skip the email leg. */
  sendEmail?: boolean;
};

type NotifyOptions = { session?: ClientSession };

function toDoc(input: NotifyInput): NotificationDoc {
  return {
    userId: input.userId,
    type: input.type,
    title: input.title.slice(0, TITLE_LIMIT),
    body: input.body.slice(0, BODY_LIMIT),
    href: input.href,
    dedupeKey: input.dedupeKey,
    emailTo: input.email ?? null,
    emailStatus: input.sendEmail === false ? "skipped" : "pending",
    readAt: null,
    emailAttempts: 0,
    createdAt: new Date(),
  };
}

/**
 * Creates an in-app notification and queues its email. Idempotent on
 * { userId, dedupeKey } — a retry or a second cron tick returns created:false
 * instead of duplicating the alert or the email.
 */
export async function notify(
  input: NotifyInput,
  options: NotifyOptions = {},
): Promise<{ created: boolean }> {
  const { notifications } = await collections();
  try {
    await notifications.insertOne(toDoc(input), { session: options.session });
    return { created: true };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return { created: false };
    throw error;
  }
}

export async function notifyMany(
  inputs: NotifyInput[],
  options: NotifyOptions = {},
): Promise<{ created: number; duplicate: number }> {
  const { notifications } = await collections();
  const result = { created: 0, duplicate: 0 };
  for (const input of inputs) {
    try {
      await notifications.insertOne(toDoc(input), { session: options.session });
      result.created += 1;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) result.duplicate += 1;
      else throw error;
    }
  }
  return result;
}

export type NotificationListItem = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  read: boolean;
  createdAt: Date;
};

function toListItem(doc: NotificationDoc): NotificationListItem {
  return {
    id: doc._id!.toHexString(),
    type: doc.type,
    title: doc.title,
    body: doc.body,
    href: doc.href,
    read: doc.readAt !== null,
    createdAt: doc.createdAt,
  };
}

export async function listNotifications(
  userId: string,
  opts: { page?: number; pageSize?: number; unreadOnly?: boolean } = {},
): Promise<{ items: NotificationListItem[]; total: number; page: number; pageSize: number }> {
  const { notifications } = await collections();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, opts.pageSize ?? 20));
  const filter: Record<string, unknown> = { userId };
  if (opts.unreadOnly) filter.readAt = null;

  const [docs, total] = await Promise.all([
    notifications
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    notifications.countDocuments(filter),
  ]);
  return { items: docs.map(toListItem), total, page, pageSize };
}

export async function unreadCount(userId: string): Promise<number> {
  const { notifications } = await collections();
  return notifications.countDocuments({ userId, readAt: null });
}

export async function markNotificationsRead(userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const objectIds = ids
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (objectIds.length === 0) return 0;
  const { notifications } = await collections();
  const result = await notifications.updateMany(
    { userId, _id: { $in: objectIds }, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return result.modifiedCount;
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  const { notifications } = await collections();
  const result = await notifications.updateMany(
    { userId, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return result.modifiedCount;
}

/** Backs the bell dropdown: newest unread first, then the most recent read. */
export async function recentForBell(
  userId: string,
  limit = 8,
): Promise<{ items: NotificationListItem[]; unread: number }> {
  const { notifications } = await collections();
  const [docs, unread] = await Promise.all([
    notifications
      .find({ userId })
      .sort({ readAt: 1, createdAt: -1 })
      .limit(limit)
      .toArray(),
    notifications.countDocuments({ userId, readAt: null }),
  ]);
  return { items: docs.map(toListItem), unread };
}
