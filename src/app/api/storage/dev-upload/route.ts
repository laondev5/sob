import { NextResponse } from "next/server";
import { devSignatureValid, putObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Development stand-in for a presigned R2 PUT, so the whole application flow —
 * choose a file, upload it, attach it to a record — works without cloud
 * credentials. Compiled out of production: the bucket presigner handles it there.
 */
export async function PUT(request: Request) {
  if (process.env.NODE_ENV === "production") return new NextResponse("Not found", { status: 404 });

  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  if (!devSignatureValid(key, "put", sig)) return new NextResponse("Forbidden", { status: 403 });

  const buffer = Buffer.from(await request.arrayBuffer());
  if (buffer.byteLength > 64 * 1024 * 1024) return new NextResponse("Too large", { status: 413 });

  await putObject(key, buffer, request.headers.get("content-type") ?? "application/octet-stream");
  return NextResponse.json({ ok: true, key, bytes: buffer.byteLength });
}
