import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The `state` parameter is the only thing standing between a stranger and a
 * completed Google authorisation on your account: without a value the callback
 * cannot tell a redirect you started from one you did not. So it is signed, it
 * carries the user it was issued to, and it expires.
 *
 * It is kept in the URL rather than a cookie because the same person can be
 * connecting in two tabs, and a single cookie slot would make one of them fail.
 */

const LIFETIME_MS = 10 * 60_000;
const SECRET_SCOPE = "sob:google-state";

function secret(): Buffer {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("google: BETTER_AUTH_SECRET is required to sign an OAuth state");
  return Buffer.from(value);
}

function sign(body: string): string {
  return createHmac("sha256", secret()).update(`${SECRET_SCOPE}.${body}`).digest("base64url");
}

export type OAuthState = { userId: string; returnTo: string; nonce: string };

export function createState(input: { userId: string; returnTo: string }): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({ u: input.userId, r: input.returnTo, n: nonce, e: Date.now() + LIFETIME_MS }),
  ).toString("base64url");
  return { state: `${body}.${sign(body)}`, nonce };
}

/** Null on a bad signature, a tampered body or an expired state — never throws. */
export function readState(state: string | null | undefined): OAuthState | null {
  if (!state) return null;
  const split = state.lastIndexOf(".");
  if (split <= 0) return null;
  const body = state.slice(0, split);
  const mac = state.slice(split + 1);
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(mac);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      u?: string;
      r?: string;
      n?: string;
      e?: number;
    };
    if (!parsed.u || !parsed.n || !parsed.e || parsed.e < Date.now()) return null;
    return { userId: parsed.u, returnTo: safeReturn(parsed.r), nonce: parsed.n };
  } catch {
    return null;
  }
}

/**
 * Only a path on this app. An open redirect out of an OAuth callback is the
 * classic way a consent flow becomes a phishing hop.
 */
export function safeReturn(value: unknown): string {
  if (typeof value !== "string") return "/admin/timetable";
  if (!value.startsWith("/") || value.startsWith("//")) return "/admin/timetable";
  return value.slice(0, 200);
}
