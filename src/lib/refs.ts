import { randomBytes } from "node:crypto";
import { collections } from "@/lib/db/collections";
import { renderId } from "@/lib/id-template";

/**
 * Every human-readable identifier in the programme comes from here.
 *
 * `$inc` with an upsert is a single atomic operation on the replica set, so two
 * simultaneous submissions cannot be handed the same reference — which is the
 * whole reason this is a counter document rather than a `countDocuments() + 1`.
 */
export async function nextSequence(name: string): Promise<number> {
  const { counters } = await collections();
  const doc = await counters.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  const seq = (doc as { seq?: number } | null)?.seq;
  if (typeof seq !== "number") throw new Error(`counter ${name} did not advance`);
  return seq;
}

/**
 * Fills a `{seq}` token in a configured template. `SOB/{year}/{seq:3}` with
 * seq=14 becomes `SOB/2027/014`; a template without the token still gets the
 * number appended so a misconfigured format cannot produce duplicate ids.
 *
 * Lives in `id-template.ts` so the admin form can preview an id without importing
 * this module's crypto and database dependencies.
 */
export { renderId } from "@/lib/id-template";

export async function nextApplicationRef(format: string, vars: Record<string, string>) {
  const seq = await nextSequence(`application:${vars.year ?? "all"}`);
  return renderId(format || "APP/{year}/{seq:4}", seq, vars);
}

/**
 * An application reference embeds the cohort's *display* name ("Cohort 2027"),
 * which contains a space — and a reference is copied out of a receipt, typed
 * back by hand, and put in URLs. Reduce the name to one token so the ref is
 * always `^[A-Za-z0-9/_-]+$`.
 */
export function applicationRef(cohortName: string, seq: number) {
  const token = cohortName.replace(/[^A-Za-z0-9]+/g, "") || "SOB";
  return renderId("{cohort}/A{seq:3}", seq, { cohort: token });
}

export async function nextStudentRef(format: string, vars: Record<string, string>) {
  const seq = await nextSequence(`student:${vars.cohort ?? "all"}`);
  return renderId(format || "SOB/{cohort}/{seq:3}", seq, vars);
}

export async function nextCertificateSerial(format: string, vars: Record<string, string>) {
  const seq = await nextSequence(`certificate:${vars.cohort ?? "all"}`);
  return renderId(format || "CERT/{cohort}/{seq:4}", seq, vars);
}

/** Opaque, URL-safe, and not sequential — a verification token must not be guessable. */
export function randomToken(bytes = 16) {
  return randomBytes(bytes).toString("base64url");
}

export function idempotencyKey(scope: string, userId: string) {
  return `${scope}:${userId}:${randomToken(9)}`;
}
