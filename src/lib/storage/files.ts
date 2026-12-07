import "server-only";
import { FILE_RULES } from "./rules";
import type { FileKind } from "./rules";

export { FILE_RULES, checkFile, humanSize, safeDisplayName } from "./rules";
export type { FileKind, FileRule } from "./rules";

/**
 * Server-side re-check. The declared MIME type comes from the browser and is
 * trivially forged, so the first bytes have to agree with it before a file is
 * accepted into a private bucket.
 */
export function checkUploadSignature(
  kind: FileKind,
  mime: string,
  head: Buffer,
): string | null {
  const rule = FILE_RULES[kind];
  if (!rule.mimes.includes(mime)) {
    return `Unsupported file type for ${rule.label.toLowerCase()}.`;
  }
  const ok = rule.sniffs.some((sniff) => {
    const at = head.subarray(sniff.offset, sniff.offset + sniff.bytes.length);
    if (at.length !== sniff.bytes.length) return false;
    const matches = sniff.bytes.every((b, i) => b === at[i]);
    const alt = (sniff as { or?: number[] }).or;
    const matchesAlt =
      alt !== undefined && alt.every((b, i) => b === head.subarray(sniff.offset, sniff.offset + alt.length)[i]);
    return matches || matchesAlt;
  });
  if (!ok) return "The file contents do not match the type that was declared.";
  return null;
}
