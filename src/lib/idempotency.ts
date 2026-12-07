import { collections } from "@/lib/db/collections";

const HOUR = 3_600_000;

export type IdempotencyOutcome<T> =
  | { kind: "claim"; run: () => Promise<T> }
  | { kind: "replay"; value: T }
  | { kind: "busy" };

/**
 * Runs `work` exactly once for a given key.
 *
 * A double-click, a flaky reconnect, or a retry after a timeout all arrive here
 * as the same key. The first caller claims it and does the work; a second caller
 * with a finished key gets the stored answer back, and one that arrives while the
 * first is still running gets `busy` rather than performing the mutation twice.
 *
 * The claim is a unique-index insert, not a read-then-write, so two concurrent
 * requests cannot both decide they are first.
 */
export async function idempotent<T>(
  key: string,
  scope: string,
  userId: string,
  work: () => Promise<T>,
  ttlMs = 24 * HOUR,
): Promise<{ kind: "done" | "replay" | "busy"; value?: T }> {
  const { idempotency } = await collections();
  const now = new Date();
  try {
    await idempotency.insertOne({
      _id: key,
      scope,
      userId,
      state: "in_progress",
      expiresAt: new Date(now.getTime() + ttlMs),
      createdAt: now,
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const existing = await idempotency.findOne({ _id: key });
    if (!existing) return { kind: "busy" };
    if (existing.state === "completed") return { kind: "replay", value: existing.result as T };
    // An abandoned in_progress claim older than the row's own grace window is
    // treated as dead, otherwise a crashed request would block the student forever.
    if (now.getTime() - existing.createdAt.getTime() < 2 * 60_000) return { kind: "busy" };
    const stolen = await idempotency.findOneAndUpdate(
      { _id: key, state: "in_progress" },
      { $set: { state: "in_progress", createdAt: now } },
    );
    if (!stolen) return { kind: "busy" };
  }

  const value = await work();
  await idempotency.updateOne(
    { _id: key },
    { $set: { state: "completed", result: value } },
  );
  return { kind: "done", value };
}
