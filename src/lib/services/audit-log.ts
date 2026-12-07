import "server-only";
import { ObjectId, type Document } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { AuditDoc } from "@/lib/db/types";

/**
 * The audit log is append-only by design: this module has no update and no
 * delete, and the admin page that reads it offers neither. Everything here is
 * bounded — an unbounded `find()` over a log that grows every day is how a
 * dashboard becomes a timeout.
 */

export const AUDIT_ACTIONS = [
  "application.admitted",
  "application.rejected",
  "application.waitlisted",
  "application.shortlisted",
  "application.under_review",
  "assessment.create",
  "assessment.update",
  "assessment.bank_replace",
  "results.compute",
  "results.publish_date",
  "results.announce",
  "certificate.issue",
  "certificate.revoke",
  "settings.update",
  "submission.grade",
  "attendance.set",
] as const;

export const AUDIT_ENTITIES = [
  "application",
  "assessment",
  "assessment_question",
  "result",
  "certificate",
  "settings",
  "submission",
  "attendance",
  "student",
] as const;

const PAGE_MAX = 50;

export type AuditFilter = {
  actor?: string;
  entity?: string;
  action?: string;
  from?: Date | null;
  to?: Date | null;
  page?: number;
  perPage?: number;
};

export type AuditRow = {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: Date;
};

function toRow(doc: AuditDoc): AuditRow {
  return {
    id: String(doc._id),
    actorId: doc.actorId,
    actorEmail: doc.actorEmail,
    actorRole: doc.actorRole,
    action: doc.action,
    entity: doc.entity,
    entityId: doc.entityId,
    // A redacted row stores nothing; React renders `undefined` as empty, so the
    // UI shows "not stored" rather than inventing a diff.
    before: doc.before ?? null,
    after: doc.after ?? null,
    ip: doc.ip ?? null,
    createdAt: doc.createdAt,
  };
}

/** Newest first, on the `created_desc` index; every other filter narrows from there. */
export async function listAuditLog(filter: AuditFilter) {
  const { audit } = await collections();
  const page = Math.max(1, filter.page ?? 1);
  const perPage = Math.min(PAGE_MAX, Math.max(5, filter.perPage ?? 20));

  const query: Document = {};
  if (filter.actor?.trim()) {
    const value = filter.actor.trim();
    // An actor can be typed as an email or pasted as a user id from a support thread.
    query.$or = [{ actorEmail: new RegExp(escapeRegex(value), "i") }, { actorId: value }];
  }
  if (filter.entity) query.entity = filter.entity;
  if (filter.action) query.action = filter.action;
  if (filter.from || filter.to) {
    query.createdAt = {};
    if (filter.from) query.createdAt.$gte = filter.from;
    if (filter.to) query.createdAt.$lte = filter.to;
  }

  const [rows, total] = await Promise.all([
    audit
      .find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray(),
    audit.countDocuments(query),
  ]);

  return {
    rows: rows.map(toRow),
    total,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/** Distinct actors that have written rows recently — the filter's option list. */
export async function auditActors(limit = 30): Promise<Array<{ id: string; email: string }>> {
  const { audit } = await collections();
  const rows = await audit
    .aggregate([{ $sort: { createdAt: -1 } }, { $limit: 400 }, { $group: { _id: { id: "$actorId", email: "$actorEmail" } } }])
    .limit(limit)
    .toArray();
  return rows.map((row) => {
    const key = row._id as { id?: string; email?: string };
    return { id: key.id ?? "", email: key.email ?? key.id ?? "" };
  });
}

/** How many rows each action produced, so the filter chips can show their own weight. */
export async function auditActionCounts(): Promise<Record<string, number>> {
  const { audit } = await collections();
  const rows = await audit
    .aggregate([{ $sort: { createdAt: -1 } }, { $limit: 1000 }, { $group: { _id: "$action", n: { $sum: 1 } } }])
    .toArray();
  const out: Record<string, number> = {};
  for (const row of rows) out[String(row._id)] = Number(row.n ?? 0);
  return out;
}

/** One row for the detail drawer; ids come from the list, never from a user URL. */
export async function findAuditRow(id: string): Promise<AuditRow | null> {
  if (!ObjectId.isValid(id)) return null;
  const { audit } = await collections();
  const doc = await audit.findOne({ _id: new ObjectId(id) });
  return doc ? toRow(doc) : null;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
