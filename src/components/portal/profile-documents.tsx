"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleX,
  Download,
  ExternalLink,
  FileText,
  ImageOff,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { refreshDownloadLinksAction } from "@/lib/actions/profile";
import { reportAction } from "@/lib/toast";
import { humanSize } from "@/lib/storage/rules";

/**
 * Mirrors `ProfileFile` in `src/lib/services/profile.ts`. Declared here because
 * that module sits behind `server-only` and cannot appear in a client import graph.
 */
export type ProfileFileRow = {
  key: string;
  filename: string;
  mime: string;
  bytes: number;
  uploadedAt: Date;
  label: string;
  url: string | null;
  expiresAt: number | null;
  reason: "ok" | "expired" | "missing";
};

function mintKey() {
  return (crypto.randomUUID?.() ?? String(Math.random()).slice(2)).replace(/-/g, "").slice(0, 32);
}

/**
 * The two files the application was admitted on, shown on the profile itself.
 * The photograph is rendered rather than described — an admitted student checking
 * "is this the picture they have?" should not have to open a document to find
 * out. Both links are the same five-minute signed links as the list below, so
 * this card carries the same refresh.
 */
export function ProfileIdentity({
  passport,
  olevel,
}: {
  passport: ProfileFileRow;
  olevel: ProfileFileRow;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [passport.url]);

  async function refresh() {
    if (busy) return;
    setBusy(true);
    const ok = await reportAction(
      refreshDownloadLinksAction(mintKey()),
      "Fresh links ready — they last five minutes.",
    );
    setBusy(false);
    if (!ok) return;
    router.refresh();
  }

  const showPhoto = Boolean(passport.url) && !broken;

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
        <div className="w-[9.5rem] max-w-full">
          {showPhoto ? (
            <a
              href={passport.url ?? undefined}
              target="_blank"
              rel="noreferrer noopener"
              className="press block aspect-[3/4] overflow-hidden rounded-xl border border-border bg-white"
              aria-label="Open your passport photograph at full size"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a signed URL expires; the optimizer would cache it */}
              <img
                src={passport.url ?? ""}
                alt="Your passport photograph"
                onError={() => setBroken(true)}
                className="h-full w-full object-cover"
              />
            </a>
          ) : (
            <div className="flex aspect-[3/4] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-2 px-2 text-center">
              <ImageOff className="h-5 w-5 text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
              <span className="text-[11px] font-semibold text-muted-foreground">
                {passport.url ? "Preview expired" : "No file held"}
              </span>
            </div>
          )}
          <p className="mt-1.5 truncate text-[11px] text-muted-foreground" title={passport.filename}>
            {passport.filename}
          </p>
        </div>

        <ul className="min-w-0 divide-y divide-border-soft">
          <IdentityRow file={passport} title="Passport photograph" />
          <IdentityRow file={olevel} title="Secondary school certificate" />
        </ul>
      </div>

      <button
        type="button"
        onClick={() => void refresh()}
        disabled={busy}
        className="press mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <RefreshCw className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        )}
        Refresh the links
      </button>
    </div>
  );
}

function IdentityRow({ file, title }: { file: ProfileFileRow; title: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted-foreground">
        <FileText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-semibold text-heading">{title}</span>
        <span className="block truncate text-[11.5px] text-muted-foreground">
          {humanSize(file.bytes)} ·{" "}
          {file.reason === "missing"
            ? "no longer held by the programme"
            : file.reason === "expired"
              ? "link expired — refresh to open it"
              : "link valid for about five minutes"}
        </span>
      </span>
      {file.url ? (
        <a
          href={file.url}
          target="_blank"
          rel="noreferrer noopener"
          className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
        >
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Open
        </a>
      ) : (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-[12px] font-semibold text-muted-foreground">
          <TriangleAlert className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Unavailable
        </span>
      )}
    </li>
  );
}

/**
 * Signed links expire in five minutes by design, so the row that opens a document
 * has to carry its own refresh rather than sending the student back through the
 * page. A file the sweeper already removed says so instead of offering a link that
 * 404s.
 */
export function ProfileDocuments({ files }: { files: ProfileFileRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(files);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (busy) return;
    setBusy(true);
    const ok = await reportAction(
      refreshDownloadLinksAction(mintKey()),
      "Fresh links ready — they last five minutes.",
    );
    setBusy(false);
    if (!ok) return;
    router.refresh();
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
        <p className="text-[13.5px] font-semibold text-heading">No documents on your account</p>
        <p className="mx-auto mt-1 max-w-[44ch] text-[12px] leading-relaxed text-muted-foreground">
          The certificate you uploaded while applying and anything you attach to an assignment are listed
          here. They are stored privately — nobody, including your cohortmates, gets a link that works
          without your session.
        </p>
      </div>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-border-soft">
        {rows.map((file) => (
          <li key={file.key} className="flex flex-wrap items-center gap-3 py-3">
            <span
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                file.url ? "bg-accent-soft text-accent-strong" : "bg-danger-soft text-danger"
              }`}
              aria-hidden="true"
            >
              {file.url ? <FileText className="h-5 w-5" strokeWidth={1.9} /> : <CircleX className="h-5 w-5" strokeWidth={1.9} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-heading">{file.filename}</span>
              <span className="block truncate text-[11.5px] text-muted-foreground">
                {file.label} · {humanSize(file.bytes)} ·{" "}
                {file.reason === "missing"
                  ? "no longer held by the programme"
                  : file.reason === "expired"
                    ? "link expired — refresh to open it"
                    : "link valid for about five minutes"}
              </span>
            </span>
            {file.url ? (
              <a
                href={file.url}
                download={file.filename}
                className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
              >
                <Download className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                Open
              </a>
            ) : (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-[12px] font-semibold text-muted-foreground">
                <TriangleAlert className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                Unavailable
              </span>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={busy}
        className="press mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <RefreshCw className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        )}
        Refresh every link
      </button>
    </div>
  );
}
