"use client";

import { requestUploadAction } from "@/lib/actions/applications";
import { checkFile, humanSize } from "@/lib/storage/rules";

export type Attachment = {
  key: string;
  filename: string;
  mime: string;
  bytes: number;
  uploadedAt: string;
};

export type UploadOutcome =
  | { ok: true; attachment: Attachment }
  | { ok: false; message: string };

/**
 * Two legs: ask the server for a slot, then PUT the bytes straight at it. The
 * browser cannot talk to the bucket without that first call, because the key is
 * chosen server-side.
 *
 * XHR rather than fetch because fetch gives no upload progress, and a 6 MB
 * certificate on a slow connection with no feedback reads as a frozen page.
 */
export async function uploadFile(input: {
  kind: "olevel" | "passport" | "avatar" | "submission" | "material";
  file: File;
  applicantToken: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadOutcome> {
  const local = checkFile(input.kind, { type: input.file.type, size: input.file.size });
  if (local) return { ok: false, message: local };

  const reserve = await requestUploadAction({
    kind: input.kind,
    filename: input.file.name,
    mime: input.file.type || "application/octet-stream",
    bytes: input.file.size,
    applicantToken: input.applicantToken,
  });

  const target = reserve?.data?.ok ? reserve.data.data : null;
  if (!target) {
    return {
      ok: false,
      message:
        reserve?.data && !reserve.data.ok
          ? reserve.data.message
          : "The upload could not start. Check your connection and try again.",
    };
  }

  try {
    const put = await new Promise<{ status: number }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(target.method, target.url, true);
      xhr.setRequestHeader("Content-Type", target.headers["Content-Type"]);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) input.onProgress?.(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onload = () => resolve({ status: xhr.status });
      xhr.onerror = () => reject(new Error("network"));
      xhr.ontimeout = () => reject(new Error("timeout"));
      xhr.timeout = 120_000;
      xhr.send(input.file);
    });
    if (put.status >= 400) {
      return { ok: false, message: `The storage service refused the file (HTTP ${put.status}).` };
    }
  } catch {
    return {
      ok: false,
      message: `The upload stopped partway. ${humanSize(input.file.size)} on this connection takes time — check your network and send it again.`,
    };
  }

  input.onProgress?.(100);
  return {
    ok: true,
    attachment: {
      key: target.key,
      filename: input.file.name,
      mime: input.file.type,
      bytes: input.file.size,
      uploadedAt: new Date().toISOString(),
    },
  };
}
