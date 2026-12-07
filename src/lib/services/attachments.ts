import { signedDownloadUrl } from "@/lib/storage";
import { humanSize } from "@/lib/storage/files";
import type { ApplicationAttachment } from "@/lib/db/types";

/** How long a private download link stays usable once a page renders it. */
const LINK_TTL_SECONDS = 10 * 60;

export type AttachmentView = {
  key: string;
  filename: string;
  mime: string;
  bytes: number;
  sizeLabel: string;
  href: string;
  uploadedAt: Date;
};

/**
 * Attachments are stored as bare keys. Anything that reaches a component goes
 * through here so the link is freshly signed and short-lived, and so the byte
 * count arrives already formatted rather than every card doing its own maths.
 */
export async function attachmentsView(
  rows: ApplicationAttachment[],
  ttlSeconds = LINK_TTL_SECONDS,
): Promise<AttachmentView[]> {
  return Promise.all(
    rows.map(async (row) => ({
      key: row.key,
      filename: row.filename,
      mime: row.mime,
      bytes: row.bytes,
      sizeLabel: humanSize(row.bytes),
      href: await signedDownloadUrl(row.key, row.filename, ttlSeconds),
      uploadedAt: row.uploadedAt,
    })),
  );
}
