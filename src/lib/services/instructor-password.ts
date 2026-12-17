import "server-only";
import { collections } from "@/lib/db/collections";
import { getDb } from "@/lib/db/client";
import { ObjectId } from "mongodb";

export type SetPasswordTokenState =
  | { kind: "valid"; userId: string; expiresAt: Date }
  | { kind: "missing" }
  | { kind: "expired" }
  | { kind: "already_set" };

/**
 * Decides what the set-password page should render. A link that is already dead
 * should say so on arrival rather than after the work.
 */
export async function inspectSetPasswordToken(token: string): Promise<SetPasswordTokenState> {
  if (!token || token.length < 8 || token.length > 128) return { kind: "missing" };

  const { verifications, users } = await collections();
  const doc = await verifications.findOne({ identifier: `instructor-set-password:${token}` });
  if (!doc) return { kind: "missing" };

  if (!(doc.expiresAt instanceof Date) || doc.expiresAt.getTime() < Date.now()) {
    return { kind: "expired" };
  }

  // Check if the user already has an account row (password set).
  const db = await getDb();
  const accounts = db.collection("account");
  const hasAccount = await accounts.findOne({ userId: new ObjectId(doc.value), providerId: "credential" });
  if (hasAccount) {
    return { kind: "already_set" };
  }

  return { kind: "valid", userId: doc.value, expiresAt: doc.expiresAt };
}
