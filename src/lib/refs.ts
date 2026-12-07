import { randomBytes } from "node:crypto";
import { collections } from "@/lib/db/collections";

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
 */
export function renderId(template: string, seq: number, vars: Record<string, string> = {}) {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, value);
  }
  const token = /\{seq(?::(\d+))?\}/.exec(out);
  if (token) {
    const width = token[1] ? Number(token[1]) : 3;
    out = out.replace(token[0], String(seq).padStart(Math.min(Math.max(width, 1), 8), "0"));
  } else {
    out = `${out}-${String(seq).padStart(4, "0")}`;
  }
  return out.replace(/\{[^}]+\}/g, "").replace(/\/{2,}/g, "/");
}

export async function nextApplicationRef(format: string, vars: Record<string, string>) {
  const seq = await nextSequence(`application:${vars.year ?? "all"}`);
  return renderId(format || "APP/{year}/{seq:4}", seq, vars);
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
