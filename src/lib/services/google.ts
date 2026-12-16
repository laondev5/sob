import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { openTokens, sealTokens, type SealedTokens } from "@/lib/google/crypto";
import { refreshAccessToken, revokeToken, type GoogleIdentity } from "@/lib/google/oauth";
import { notify } from "@/lib/notifications";
import type { GoogleConnectionDoc } from "@/lib/db/types";

/**
 * Which Google account a class is hosted on. Kept apart from `services/students.ts`
 * because the roster is student data and this is staff credential data: they must
 * never end up in the same query, and only staff routes import this file.
 */

/** What the UI is allowed to know. The sealed row never reaches a component. */
export type GoogleConnectionView = {
  connected: boolean;
  email: string | null;
  scopes: string[];
  connectedAt: Date | null;
  needsAttention: string | null;
  eventsCreated: number;
  /** False when the seal cannot be opened, i.e. the token key changed. */
  usable: boolean;
};

export async function googleConnection(userId: string): Promise<GoogleConnectionView> {
  const doc = await findConnection(userId);
  if (!doc) {
    return {
      connected: false,
      email: null,
      scopes: [],
      connectedAt: null,
      needsAttention: null,
      eventsCreated: 0,
      usable: false,
    };
  }
  return {
    connected: true,
    email: doc.googleEmail,
    scopes: doc.scopes,
    connectedAt: doc.connectedAt,
    needsAttention: doc.needsAttention ?? null,
    eventsCreated: doc.eventsCreated,
    usable: openTokens(doc.sealed)?.access_token != null,
  };
}

export async function findConnection(userId: string): Promise<GoogleConnectionDoc | null> {
  if (!userId) return null;
  const { googleConnections } = await collections();
  return googleConnections.findOne({ userId });
}

export type SavedConnection = { doc: GoogleConnectionDoc; keptRefreshToken: boolean };

/**
 * Google only guarantees a refresh token on the first consent for a client/user
 * pair, so a re-connect that returns none must not throw away the one we hold.
 */
export async function saveConnection(input: {
  userId: string;
  identity: GoogleIdentity;
  tokens: SealedTokens;
}): Promise<SavedConnection> {
  const now = new Date();
  const existing = await findConnection(input.userId);
  const previous = existing ? openTokens(existing.sealed) : null;
  const refreshToken = input.tokens.refresh_token ?? previous?.refresh_token ?? null;
  const bundle: SealedTokens = {
    access_token: input.tokens.access_token,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
    expires_in: input.tokens.expires_in,
    // The id token is only kept so a later re-connect can be matched to the same
    // Google subject without asking the person to read their own email address back.
    id_token: input.tokens.id_token,
  };
  const doc: GoogleConnectionDoc = {
    _id: existing?._id,
    userId: input.userId,
    googleEmail: input.identity.email ?? existing?.googleEmail ?? "",
    googleSub: input.identity.sub || existing?.googleSub || "",
    sealed: sealTokens(bundle),
    scopes: (input.tokens.scope ?? existing?.scopes.join(" ") ?? "").split(" ").filter(Boolean),
    expiresAt: new Date(now.getTime() + Math.max(60, (bundle.expires_in ?? 3599) - 60) * 1000),
    connectedAt: existing?.connectedAt ?? now,
    updatedAt: now,
    needsAttention: null,
    eventsCreated: existing?.eventsCreated ?? 0,
  };
  const { googleConnections } = await collections();
  if (existing?._id) {
    await googleConnections.updateOne({ _id: existing._id }, { $set: stripId(doc) });
    return { doc: { ...doc, _id: existing._id }, keptRefreshToken: !input.tokens.refresh_token && Boolean(refreshToken) };
  }
  const { insertedId } = await googleConnections.insertOne(doc);
  return { doc: { ...doc, _id: insertedId }, keptRefreshToken: false };
}

/**
 * Forget a connection. The grant is revoked at Google *before* the row goes, so a
 * stale authorisation is not left sitting in the person's security console with
 * nothing on our side attached to it. A Google outage does not block the local
 * removal — holding on to a token somebody asked us to delete is the worse failure —
 * but the caller is told the revocation did not happen so it can be retried.
 */
export async function dropConnection(userId: string): Promise<{ removed: boolean; revokedAtGoogle: boolean }> {
  const existing = await findConnection(userId);
  if (!existing?._id) return { removed: false, revokedAtGoogle: false };
  const token = await openTokens(existing.sealed);
  let revokedAtGoogle = false;
  if (token?.access_token) revokedAtGoogle = await revokeToken(token.access_token);
  const { googleConnections } = await collections();
  await googleConnections.deleteOne({ _id: existing._id });
  return { removed: true, revokedAtGoogle };
}

export type AccessTokenResult =
  | { ok: true; token: string }
  | { ok: false; reason: "none" | "unusable" | "no_refresh" | "revoked" | "network"; message: string };

/**
 * A live access token for this person's Google account, refreshed once and written
 * back. Every caller that touches Calendar goes through here so a token is never
 * read straight off the document by accident.
 *
 * `alert: true` is what turns a dead connection into a notification. Read-only
 * probes — a page showing "whose Gmail is connected" — leave it off, so rendering
 * a list can never queue an email. Actions that genuinely need the token pass it,
 * because that is the moment the facilitator has to know.
 */
export async function accessTokenFor(userId: string, options: { alert?: boolean } = {}): Promise<AccessTokenResult> {
  const doc = await findConnection(userId);
  if (!doc) {
    return { ok: false, reason: "none", message: "No Gmail account is connected for this facilitator yet." };
  }
  const bundle = openTokens(doc.sealed);
  if (!bundle) {
    await markAttention(
      userId,
      "The saved Google authorisation could not be read — the token key changed since it was stored.",
      { alert: options.alert },
    );
    return {
      ok: false,
      reason: "unusable",
      message: "The saved authorisation could not be read. Connect Gmail again.",
    };
  }
  if (doc.expiresAt.getTime() > Date.now()) return { ok: true, token: bundle.access_token };
  if (!bundle.refresh_token) {
    await markAttention(
      userId,
      "The saved Google session expired and no refresh token was kept, so it cannot renew itself.",
      { alert: options.alert },
    );
    return {
      ok: false,
      reason: "no_refresh",
      message: "The saved Google session has expired and there is no refresh token to renew it. Connect Gmail again.",
    };
  }

  const refreshed = await refreshAccessToken(bundle.refresh_token);
  if ("error" in refreshed) {
    const revoked = refreshed.code === "invalid_grant";
    await markAttention(
      userId,
      revoked
        ? "Google no longer accepts this connection — the consent was revoked or the password changed."
        : "Google could not be reached to renew this connection.",
      { alert: revoked && options.alert },
    );
    return {
      ok: false,
      reason: revoked ? "revoked" : "network",
      message: revoked
        ? "Google refused the saved authorisation. Connect Gmail again to restore it."
        : "Google could not be reached just now. Try again in a moment.",
    };
  }
  const saved = await saveConnection({
    userId,
    identity: { email: doc.googleEmail, sub: doc.googleSub, name: null, picture: null, nonce: null },
    tokens: {
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token ?? bundle.refresh_token,
      expires_in: refreshed.expires_in,
      scope: refreshed.scope ?? bundle.scope,
      id_token: refreshed.id_token ?? bundle.id_token,
    },
  });
  return { ok: true, token: openTokens(saved.doc.sealed)?.access_token ?? refreshed.access_token };
}

/**
 * Record why a connection is unusable. The write is always safe; the notification
 * only follows when `alert` is set (see `accessTokenFor`) and only for a revoked
 * consent, which is the one state the person can actually fix. It goes through
 * `notify()`, so it is a portal bell item and a queued email from one document —
 * never an inline send — and the daily dedupe key stops a rescheduling session
 * from mailing the same failure ten times.
 */
async function markAttention(userId: string, detail: string, options: { alert?: boolean } = {}) {
  const { googleConnections } = await collections();
  await googleConnections.updateOne(
    { userId },
    { $set: { needsAttention: detail, updatedAt: new Date() } },
  );
  if (!options.alert) return;
  const day = new Date().toISOString().slice(0, 10);
  const contact = await userContact(userId);
  const instructor = contact.role === "instructor";
  await notify({
    userId,
    email: contact.email,
    type: "system",
    title: "Your Google connection needs reconnecting",
    body:
      "Google no longer accepts the connection saved for your account, so live-class Meet links cannot be created. " +
      (instructor
        ? "Open your calendar and connect Google again before your next class."
        : "Open the timetable and connect Google again before your next class."),
    href: instructor ? "/instructor/calendar" : "/admin/timetable",
    dedupeKey: `google:${userId}:attention:${day}`,
  }).catch((error) => console.error("[google] attention notify failed", error));
}

async function userContact(userId: string): Promise<{ email: string | null; role: string }> {
  if (!ObjectId.isValid(userId)) return { email: null, role: "student" };
  const { users } = await collections();
  const user = await users.findOne({ _id: new ObjectId(userId) }, { projection: { email: 1, role: 1 } });
  return { email: user?.email ?? null, role: user?.role ?? "student" };
}

/** Called after a successful event create so the roster screen can show who hosts what. */
export async function noteEventCreated(userId: string) {
  const { googleConnections } = await collections();
  await googleConnections.updateOne(
    { userId },
    { $set: { updatedAt: new Date() }, $inc: { eventsCreated: 1 } },
  );
}

/**
 * The `user` row that a connection belongs to, for the admin directory. Returns
 * nothing a page should not show: name, work email, and whether Google is linked.
 */
export async function listConnections(limit = 100) {
  const { googleConnections, users } = await collections();
  const rows = await googleConnections.find({}).sort({ updatedAt: -1 }).limit(Math.min(200, limit)).toArray();
  const ids = [
    ...new Set(
      rows
        .map((row) => (ObjectId.isValid(row.userId) ? row.userId : null))
        .filter((id): id is string => id !== null),
    ),
  ];
  const people = ids.length
    ? await users
        .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
        .project<{ _id: { toString(): string }; name: string; email: string }>({ _id: 1, name: 1, email: 1 })
        .toArray()
    : [];
  const nameById = new Map(people.map((person) => [String(person._id), person.name]));
  return rows.map((row) => ({
    userId: row.userId,
    userName: nameById.get(row.userId) ?? null,
    googleEmail: row.googleEmail,
    connectedAt: row.connectedAt,
    eventsCreated: row.eventsCreated,
    needsAttention: row.needsAttention ?? null,
    scopes: row.scopes,
  }));
}

function stripId(doc: GoogleConnectionDoc) {
  const { _id, ...rest } = doc;
  void _id;
  return rest;
}
