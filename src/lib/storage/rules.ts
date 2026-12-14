/**
 * The file rules, in a module that is safe to import from a client bundle.
 * `storage/files.ts` carries `import "server-only"`, and the browser build of
 * that package throws, so anything a form needs before uploading — the size
 * limit, the accepted MIME list, the human-readable size — has to live here.
 *
 * `sniffs` ships alongside them deliberately: it is inert data, and the client
 * pre-check is a convenience. The control is `checkUploadSignature`, which runs
 * on the server against the bytes themselves.
 */

export type FileKind = "olevel" | "passport" | "avatar" | "submission" | "material";

export type FileRule = {
  label: string;
  maxBytes: number;
  mimes: string[];
  /** Magic bytes, because the browser-reported type is a claim, not a fact. */
  sniffs: { offset: number; bytes: number[] }[];
};

const PDF = { offset: 0, bytes: [0x25, 0x50, 0x44, 0x46] }; // %PDF

function jpegPngSniff() {
  // Accepts either signature: JPEG starts FFD8FF, PNG starts 89504E47.
  return { offset: 0, bytes: [0xff, 0xd8, 0xff], or: [0x89, 0x50, 0x4e, 0x47] } as {
    offset: number;
    bytes: number[];
    or?: number[];
  };
}

export const FILE_RULES: Record<FileKind, FileRule> = {
  olevel: {
    label: "Secondary school certificate",
    maxBytes: 8 * 1024 * 1024,
    mimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    sniffs: [PDF, jpegPngSniff()],
  },
  passport: {
    label: "Passport photograph",
    maxBytes: 4 * 1024 * 1024,
    mimes: ["image/jpeg", "image/png", "image/webp"],
    sniffs: [jpegPngSniff()],
  },
  avatar: {
    label: "Photograph",
    maxBytes: 4 * 1024 * 1024,
    mimes: ["image/jpeg", "image/png", "image/webp"],
    sniffs: [jpegPngSniff()],
  },
  submission: {
    label: "Assignment file",
    maxBytes: 20 * 1024 * 1024,
    mimes: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "text/markdown",
      "image/jpeg",
      "image/png",
    ],
    sniffs: [PDF, jpegPngSniff()],
  },
  material: {
    label: "Learning material",
    maxBytes: 50 * 1024 * 1024,
    mimes: [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "image/jpeg",
      "image/png",
      "image/webp",
    ],
    sniffs: [PDF, jpegPngSniff()],
  },
};

export function humanSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

/** Client-side pre-check. Returns an error message, or null when acceptable. */
export function checkFile(kind: FileKind, file: { type: string; size: number }) {
  const rule = FILE_RULES[kind];
  if (!file.size) return `${rule.label} appears to be empty.`;
  if (file.size > rule.maxBytes) {
    return `${rule.label} is too large — the limit is ${humanSize(rule.maxBytes)}.`;
  }
  if (!rule.mimes.includes(file.type)) {
    const allowed = rule.mimes.map((m) => m.split("/").pop()).join(", ");
    return `${rule.label} must be one of: ${allowed}.`;
  }
  return null;
}

export function safeDisplayName(filename: string, fallback = "file") {
  const base = filename.split(/[\\/]/).pop() ?? fallback;
  const cleaned = base.replace(/[^\w.() -]/g, "_").replace(/\s+/g, " ").trim();
  return (cleaned || fallback).slice(0, 120);
}
