import { NextResponse } from "next/server";
import { publicImageMime, readObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Serves a published news image when no public CDN is configured, which is the
 * normal state on a laptop and the fallback on the VPS until `R2_PUBLIC_URL` is
 * filled in.
 *
 * There is no session check here on purpose: a published cover is public. The
 * control is `publicImageMime`, which refuses every key outside the `news/` and
 * `brand/` prefixes and every key that is not an image, so a leaked or guessed document
 * key answers 404 rather than streaming an applicant's certificate.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key: segments } = await params;
  const key = (segments ?? []).join("/");
  const mime = publicImageMime(key);
  if (!mime) return new NextResponse("Not found", { status: 404 });

  const body = await readObject(key);
  if (!body) return new NextResponse("Not found", { status: 404 });

  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(body.byteLength),
      // The key carries a UUID and a cover is replaced by a new key rather than
      // overwritten, so a cached copy can never be a stale one.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
