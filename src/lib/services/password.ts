import "server-only";
import { collections } from "@/lib/db/collections";

export type ResetTokenState =
  | { kind: "valid"; expiresAt: Date }
  | { kind: "missing" }
  | { kind: "expired" };

/**
 * Decides what the reset page should render *before* someone types a new password
 * twice. A link that is already dead should say so on arrival rather than after the
 * work, which is what `/activate` does for admission links.
 *
 * A used link and a never-issued one are indistinguishable here: Better Auth deletes
 * the row when it consumes the token, and there is no tombstone to read. So the page
 * worded for `missing` has to cover both, and must not hint that an address exists.
 */
export async function inspectResetToken(token: string): Promise<ResetTokenState> {
  if (!token || token.length < 8 || token.length > 64) return { kind: "missing" };
  const { verifications } = await collections();
  const doc = await verifications.findOne({ identifier: `reset-password:${token}` });
  if (!doc) return { kind: "missing" };
  if (!(doc.expiresAt instanceof Date) || doc.expiresAt.getTime() < Date.now()) {
    return { kind: "expired" };
  }
  return { kind: "valid", expiresAt: doc.expiresAt };
}
