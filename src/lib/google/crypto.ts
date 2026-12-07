import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Google hands us a refresh token that opens a person's calendar for years, from
 * any IP. Storing it as-is would make a database backup, a leaked replica or a
 * curious query equivalent to handing over every facilitator's Gmail account, so
 * the token bundle is sealed here with AES-256-GCM and the key lives only in the
 * app's environment.
 *
 * `GOOGLE_TOKEN_KEY` is the dedicated secret. Without one we derive a key from
 * `BETTER_AUTH_SECRET` through HKDF with a domain separator, which keeps a
 * development install working while making it obvious in the log line that the
 * deployment is not where it should be.
 */

const VERSION = "v1";
const INFO = "sob:google-tokens:v1";

let cached: { key: Buffer; warned: boolean } | null = null;

function keyMaterial(): Buffer {
  if (cached) return cached.key;
  const dedicated = process.env.GOOGLE_TOKEN_KEY?.trim();
  if (dedicated) {
    const raw = decodeKey(dedicated);
    if (raw && raw.length === 32) {
      cached = { key: raw, warned: false };
      return raw;
    }
    console.error(
      "[google] GOOGLE_TOKEN_KEY is set but is not 32 bytes — falling back to a derived BETTER_AUTH_SECRET key.",
    );
  }
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("google: no GOOGLE_TOKEN_KEY and no BETTER_AUTH_SECRET to derive a token key from");
  }
  // hkdfSync returns an ArrayBuffer view; Buffer.from copies it into a Buffer.
  const derived = Buffer.from(hkdfSync("sha256", Buffer.from(secret), Buffer.from("sob"), Buffer.from(INFO), 32));
  cached = { key: derived, warned: false };
  return derived;
}

function decodeKey(value: string): Buffer | null {
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, "hex");
  if (/^[A-Za-z0-9+/=]{43,44}$/.test(value)) {
    const asBase64 = Buffer.from(value, "base64");
    if (asBase64.length === 32) return asBase64;
    try {
      const asBase64Url = Buffer.from(value, "base64url");
      if (asBase64Url.length === 32) return asBase64Url;
    } catch {
      return null;
    }
  }
  return null;
}

export type SealedTokens = {
  access_token: string;
  refresh_token?: string;
  scope?: string;
  /** Seconds from `sealedAt`. */
  expires_in?: number;
  id_token?: string;
};

/** `v1.<iv>.<tag>.<cipher>`, every part base64url. */
export function sealTokens(payload: SealedTokens): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyMaterial(), iv);
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(body), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

/**
 * Returns null instead of throwing on a bad seal: a row written by a previous key
 * must read as "not connected" so the person is asked to connect again, rather
 * than turning every class page into a 500.
 */
export function openTokens(sealed: string | undefined | null): SealedTokens | null {
  if (!sealed) return null;
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  try {
    const iv = Buffer.from(parts[1]!, "base64url");
    const tag = Buffer.from(parts[2]!, "base64url");
    const body = Buffer.from(parts[3]!, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyMaterial(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(body), decipher.final()]);
    const parsed = JSON.parse(plain.toString("utf8")) as SealedTokens;
    return typeof parsed.access_token === "string" ? parsed : null;
  } catch {
    warnOnce();
    return null;
  }
}

function warnOnce() {
  if (!cached || cached.warned) return;
  cached.warned = true;
  console.error(
    "[google] Could not unseal a stored token bundle. If GOOGLE_TOKEN_KEY changed, every facilitator must connect again.",
  );
}

/** Constant-time compare for the state parameter, which is a bearer value. */
export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
