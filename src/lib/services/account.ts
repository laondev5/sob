import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";

/**
 * The first-login prompt is driven by a flag on the user document rather than a
 * session field: whoever holds the account must clear it, and an admin resetting
 * the password sets it again.
 */
export async function passwordChangeDue(userId: string): Promise<boolean> {
  if (!ObjectId.isValid(userId)) return false;
  const { users } = await collections();
  const row = await users.findOne(
    { _id: new ObjectId(userId) },
    { projection: { mustChangePassword: 1 } },
  );
  return row?.mustChangePassword === true;
}

/** Returns true only when this call is what cleared the flag (so audits are not noisy). */
export async function completePasswordChange(userId: string): Promise<boolean> {
  if (!ObjectId.isValid(userId)) return false;
  const { users } = await collections();
  const result = await users.updateOne(
    { _id: new ObjectId(userId), mustChangePassword: true },
    { $set: { mustChangePassword: false, updatedAt: new Date() } },
  );
  return result.modifiedCount > 0;
}
