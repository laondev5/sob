import { headers } from "next/headers";
import { collections } from "@/lib/db/collections";
import type { Role } from "@/lib/db/types";

/** The minimum the actor side of an audit row needs. Pass the Better Auth session. */
export type Actor = {
  user: { id: string; email: string; role?: Role | null };
};

export type AuditInput = {
  actor: Actor;
  /** Verb + object, e.g. `application.decide` — keep it stable, it is the filter column. */
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  /** Set when the record carries student PII: the row keeps ids only, never the payload. */
  redact?: boolean;
};

/** Anything that looks like a credential or an upload path has no business in a log row. */
const SECRET_KEYS = /^(password|secret|token|authorization|cookie|apikey|api_key|otp|verifytoken)$/i;

/** Exported for the test that keeps dates from being flattened into `{}`. */
export function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;
  // Rebuilding a Date from Object.entries() produces `{}` — every date in a
  // before/after payload would silently vanish from the audit log without this.
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => scrub(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SECRET_KEYS.test(key) ? "[redacted]" : scrub(raw, depth + 1);
  }
  return out;
}

/**
 * Records an administrative change. Deliberately does not throw: the mutation it
 * describes has already committed by the time we log it, and failing the request
 * would leave the user believing a change they can see on screen did not happen.
 * A lost audit row is logged loudly instead.
 */
export async function audit(input: AuditInput): Promise<void> {
  try {
    const { audit: auditLog } = await collections();
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      const h = await headers();
      ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
      userAgent = h.get("user-agent")?.slice(0, 300) ?? null;
    } catch {
      // Outside a request context (a cron job) there are no headers to read.
    }
    await auditLog.insertOne({
      actorId: input.actor.user.id,
      actorEmail: input.actor.user.email,
      actorRole: (input.actor.user.role ?? "student") as Role,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      before: input.redact ? undefined : scrub(input.before),
      after: input.redact ? undefined : scrub(input.after),
      ip,
      userAgent,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("[audit] write failed", {
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      error,
    });
  }
}
