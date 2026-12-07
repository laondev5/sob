import { ObjectId, type Filter } from "mongodb";
import { collections } from "./collections";
import type { UserDoc } from "./types";

/**
 * Better Auth's MongoDB adapter stores the user id in `_id` (an ObjectId), not in
 * an `id` field, so every raw query has to translate it.
 */
export function userByIdFilter(id: string): Filter<UserDoc> {
  return ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id as unknown as ObjectId };
}

export async function findUserById(id: string) {
  const { users } = await collections();
  return users.findOne(userByIdFilter(id));
}

export async function findUserByEmail(email: string) {
  const { users } = await collections();
  return users.findOne({ email: email.trim().toLowerCase() });
}
