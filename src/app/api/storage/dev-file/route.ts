import { NextResponse } from "next/server";
import { devSignatureValid, readObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Development stand-in for a presigned R2 GET. See the storage module. */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new NextResponse("Not found", { status: 404 });

  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  const exp = Number(url.searchParams.get("exp") ?? "0");
  if (!exp || !devSignatureValid(key, "get", sig, exp * 1000)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const body = await readObject(key);
  if (!body) return new NextResponse("Not found", { status: 404 });

  const inline = url.searchParams.get("disposition") === "inline";
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": guessMime(key),
      "Content-Length": String(body.byteLength),
      "Content-Disposition": inline
        ? `inline; filename="${key.split("/").pop()}"`
        : `attachment; filename="${key.split("/").pop()}"`,
      "Cache-Control": "private, max-age=60",
    },
  });
}

function guessMime(key: string) {
  const ext = key.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "txt" || ext === "md") return "text/plain; charset=utf-8";
  return "application/octet-stream";
}
