import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export type StorageDriver = "s3" | "fs";

const MAX_KEY_CHARS = 200;

function driver(): StorageDriver {
  const explicit = process.env.STORAGE_DRIVER;
  if (explicit === "s3" || explicit === "fs") return explicit;
  return process.env.R2_ACCESS_KEY_ID && process.env.R2_BUCKET_PRIVATE ? "s3" : "fs";
}

export function storageDriver() {
  return driver();
}

let cached: S3Client | null = null;
function s3() {
  cached ??= new S3Client({
    region: "auto",

    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
    },
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    // R2 has no concept of a regional address-style bucket; path style avoids
    // the SDK trying to resolve `<bucket>.<account>.r2.cloudflarestorage.com`.
    forcePathStyle: true,
  });
  return cached;
}

/**
 * Two buckets, and the gap between them is a security boundary rather than a
 * tidiness preference: the private one holds applicants' certificates and
 * passport photos, the public one holds images the office chose to publish.
 * A bucket reached through a public domain serves *every* object in it to
 * anyone holding that object's key, so a file must never be able to land in the
 * wrong one by accident.
 */
export type StorageBucket = "private" | "public";

/**
 * Which bucket a key belongs to, read off the prefix this module minted it
 * with. Derived from the key instead of passed by each caller, so a write and
 * the cleanup job that later reclaims the same object cannot disagree about
 * where it lives.
 */
export function bucketFor(key: string): StorageBucket {
  // `brand/` holds the certificate face — the logo and signature images printed
  // on every issued document. The verification page is public by design, so a
  // private key would break the certificate for the one person holding the link.
  return key.startsWith("news/") || key.startsWith("brand/") ? "public" : "private";
}

/** Where a public object is readable: the CDN when configured, else our own route. */
export function publicObjectUrl(key: string): string {
  if (!isValidKey(key)) return "";
  const cdn = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (cdn) return `${cdn}/${key}`;
  const app = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${app}/api/storage/public/${key}`;
}

function bucketName(bucket: StorageBucket) {
  return bucket === "public"
    ? (process.env.R2_BUCKET_PUBLIC ?? "sob-public")
    : (process.env.R2_BUCKET_PRIVATE ?? "sob-private");
}

const PUBLIC_IMAGE_MIMES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/**
 * The content type a public URL may serve, or null when the key is not
 * publishable. Anything outside the two public prefixes — and anything that is
 * not an image — is refused before the bucket is ever asked, which is what keeps
 * a guessed or leaked document key from being readable over the public route.
 */
export function publicImageMime(key: string): string | null {
  if (bucketFor(key) !== "public") return null;
  return PUBLIC_IMAGE_MIMES[key.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/**
 * Keys are generated here, never accepted from the caller. A client that could
 * choose its own key could traverse out of its prefix or overwrite someone
 * else's certificate.
 */
export function newKey(prefix: string, filename: string) {
  const ext = (filename.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
  const day = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `${prefix}/${day}/${randomUUID()}.${ext || "bin"}`;
}

export function isValidKey(key: string) {
  if (!key || key.length > MAX_KEY_CHARS) return false;
  if (key.includes("..") || key.includes("\\") || key.startsWith("/")) return false;
  return /^[a-z0-9][a-z0-9._/-]*$/i.test(key);
}

/**
 * Uploads go browser → bucket. Sending the file through the Node process would
 * put every certificate PDF in memory on the same box that serves the site, and a
 * burst of applicants on the last day of registration would take it down.
 *
 * In dev there is no bucket, so the same shape is returned pointing at our own
 * route handler, which writes to `.storage/` on disk.
 */
export async function presignUpload(input: {
  key: string;
  mime: string;
  bytes: number;
  expiresSec?: number;
}): Promise<{ url: string; method: "PUT"; headers: Record<string, string>; key: string; expiresAt: number }> {
  if (!isValidKey(input.key)) throw new Error("refused: invalid storage key");
  const expiresSec = input.expiresSec ?? 600;

  if (driver() === "s3") {
    const url = await getSignedUrl(
      s3(),
      new PutObjectCommand({
        Bucket: bucketName(bucketFor(input.key)),
        Key: input.key,
        ContentType: input.mime,
        ContentLength: input.bytes,
      }),
      { expiresIn: expiresSec },
    );
    return { url, method: "PUT", headers: { "Content-Type": input.mime }, key: input.key, expiresAt: Date.now() + expiresSec * 1000 };
  }

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return {
    url: `${base}/api/storage/dev-upload?key=${encodeURIComponent(input.key)}&sig=${devSignature(input.key, "put")}`,
    method: "PUT",
    headers: { "Content-Type": input.mime },
    key: input.key,
    expiresAt: Date.now() + expiresSec * 1000,
  };
}

/**
 * Short-lived private link. Only ever handed to the owner or to staff.
 * `inline` is for previews: an `attachment` disposition makes the browser
 * download a PDF instead of rendering it inside the modal.
 */
export async function signedDownloadUrl(
  key: string,
  filename?: string,
  expiresSec = 300,
  disposition: "attachment" | "inline" = "attachment",
) {
  if (!isValidKey(key)) throw new Error("refused: invalid storage key");
  const name = filename?.replace(/"/g, "") ?? key.split("/").pop() ?? "file";
  if (driver() === "s3") {
    return getSignedUrl(
      s3(),
      new GetObjectCommand({
        Bucket: bucketName(bucketFor(key)),
        Key: key,
        ResponseContentDisposition:
          disposition === "inline" ? `inline; filename="${name}"` : `attachment; filename="${name}"`,
      }),
      { expiresIn: expiresSec },
    );
  }
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const exp = Math.floor((Date.now() + expiresSec * 1000) / 1000);
  // exp is inside the signature, otherwise a revoked-already link could be
  // replayed with a fresh expiry stapled onto it.
  const extra = disposition === "inline" ? "&disposition=inline" : "";
  return `${base}/api/storage/dev-file?key=${encodeURIComponent(key)}&exp=${exp}&sig=${devSignature(key, "get", exp * 1000)}${extra}`;
}

export async function putObject(key: string, body: Buffer, mime: string) {
  if (!isValidKey(key)) throw new Error("refused: invalid storage key");
  if (driver() === "s3") {
    await s3().send(new PutObjectCommand({ Bucket: bucketName(bucketFor(key)), Key: key, Body: body, ContentType: mime }));
    return;
  }
  await writeLocal(key, body);
}

export async function readObject(key: string): Promise<Buffer | null> {
  if (!isValidKey(key)) return null;
  if (driver() === "s3") {
    try {
      const res = await s3().send(new GetObjectCommand({ Bucket: bucketName(bucketFor(key)), Key: key }));
      const bytes = await res.Body?.transformToByteArray();
      return bytes ? Buffer.from(bytes) : null;
    } catch (error) {
      if ((error as { name?: string }).name === "NoSuchKey") return null;
      throw error;
    }
  }
  return readLocal(key);
}

export async function deleteObject(key: string) {
  if (!isValidKey(key)) return;
  if (driver() === "s3") {
    await s3().send(new DeleteObjectCommand({ Bucket: bucketName(bucketFor(key)), Key: key }));
    return;
  }
  await removeLocal(key);
}

/* ── filesystem driver (development only) ───────────────────────────────── */

const ROOT = () => path.join(process.cwd(), ".storage");

/** The path is rebuilt from a validated key, so `..` can never escape the root. */
function localPath(key: string) {
  if (!isValidKey(key)) throw new Error("refused: invalid storage key");
  const resolved = path.resolve(ROOT(), key);
  if (resolved !== ROOT() && !resolved.startsWith(ROOT() + path.sep)) {
    throw new Error("refused: key escapes storage root");
  }
  return resolved;
}

async function writeLocal(key: string, body: Buffer) {
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

async function readLocal(key: string) {
  try {
    return await readFile(localPath(key));
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  }
}

async function removeLocal(key: string) {
  await rm(localPath(key), { force: true }).catch(() => {});
}

/**
 * The dev routes are reachable by URL, so they need their own capability check.
 * Signed with the auth secret rather than a session: an upload finishes from the
 * browser before the application row that owns it exists.
 */
export function devSignature(key: string, action: "put" | "get", expiresAtMs?: number) {
  const secret = process.env.BETTER_AUTH_SECRET ?? "dev-only-storage-secret";
  const exp = expiresAtMs ? `:${Math.floor(expiresAtMs / 1000)}` : "";
  return createHmac("sha256", secret).update(`${action}:${key}${exp}`).digest("base64url").slice(0, 32);
}

export function devSignatureValid(
  key: string,
  action: "put" | "get",
  sig: string,
  expiresAtMs?: number,
) {
  if (expiresAtMs && Date.now() > expiresAtMs) return false;
  const expected = devSignature(key, action, expiresAtMs);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig.slice(0, 32));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
