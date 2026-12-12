"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, ExternalLink, FileText, LoaderCircle, RefreshCw, TriangleAlert, X } from "lucide-react";
import { previewUploadAction } from "@/lib/actions/applications";

type Attachment = { key: string; filename: string; mime: string };

/**
 * Two ways to get the bytes, never both: the applicant's own token goes through the
 * action, which checks the upload row belongs to this token/session; staff receive a
 * short-lived inline link minted on the server from the application document itself,
 * so no request from the staff page ever names a storage key.
 */
type DocumentPreviewProps = {
  attachment: Attachment;
  label?: string;
  variant?: "pill" | "icon" | "chip" | "cta";
} & ({ applicantToken: string; src?: undefined } | { src: string; applicantToken?: undefined });

/**
 * Opens one of the applicant's own uploads on the page that lists it, so they can
 * check the certificate before submitting instead of remembering which file they
 * picked. The bytes are fetched through a short-lived signed link (two minutes,
 * inline disposition) and shown from a blob — the signed URL never becomes a
 * navigation the browser could cache or the applicant could forward.
 */
export function DocumentPreview({
  attachment,
  applicantToken,
  src,
  label = "Preview",
  variant = "pill",
}: DocumentPreviewProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          variant === "icon"
            ? "press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
            : variant === "chip"
              ? "press inline-flex max-w-full items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-left text-[12px] font-semibold text-heading underline-offset-4 hover:underline"
              : variant === "cta"
                ? "press inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-accent text-[12.5px] font-semibold text-accent-contrast"
                : "press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
        }
        aria-label={variant === "icon" ? `${label} ${attachment.filename}` : undefined}
      >
        {variant === "chip" ? (
          <FileText className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
        ) : variant === "cta" ? (
          <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        )}
        {variant === "icon" ? null : <span className="truncate">{variant === "chip" ? attachment.filename : label}</span>}
      </button>
      {open ? (
        <PreviewDialog
          attachment={attachment}
          applicantToken={applicantToken}
          src={src}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function PreviewDialog({
  attachment,
  applicantToken,
  src: presetSrc,
  onClose,
}: {
  attachment: Attachment;
  applicantToken?: string;
  src?: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const objectUrl = useRef<string | null>(null);
  const request = useRef(0);
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [src, setSrc] = useState<string | null>(null);
  const [href, setHref] = useState<string | null>(null);
  const isImage = attachment.mime.startsWith("image/");
  const isPdf = attachment.mime === "application/pdf";

  const release = useCallback(() => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }, []);

  const load = useCallback(async () => {
    const ticket = ++request.current;
    setPhase("loading");
    setMessage("");
    release();
    setSrc(null);
    setHref(null);
    try {
      let url: string;
      if (presetSrc) {
        url = presetSrc;
      } else {
        if (!applicantToken) throw new Error("no preview source");
        const result = await previewUploadAction({ key: attachment.key, applicantToken });
        if (ticket !== request.current) return;
        const payload = result?.data;
        if (!payload?.ok) {
          setPhase("error");
          setMessage(
            payload?.message ?? "We could not open that document. Check your connection and try again.",
          );
          return;
        }
        url = payload.data.url;
      }
      setHref(url);
      const response = await fetch(url, { cache: "no-store" });
      if (ticket !== request.current) return;
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      if (ticket !== request.current) return;
      const object = URL.createObjectURL(blob);
      objectUrl.current = object;
      setSrc(object);
      setPhase("ready");
    } catch {
      if (ticket !== request.current) return;
      setPhase("error");
      setMessage("The document did not load. The link may have expired — try again.");
    }
  }, [applicantToken, attachment.key, presetSrc, release]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    void load();
    return () => {
      request.current += 1;
      release();
    };
  }, [load, release]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[rgb(7_35_25/0.55)] p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of ${attachment.filename}`}
        tabIndex={-1}
        className="flex max-h-[94vh] w-full max-w-3xl flex-col rounded-t-[24px] border border-border bg-surface shadow-panel outline-none sm:rounded-[24px]"
      >
        <div className="flex items-start gap-3 border-b border-border-soft p-4 sm:p-5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
            <FileText className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold text-heading">{attachment.filename}</p>
            <p className="text-[11.5px] text-muted-foreground">
              {presetSrc
                ? "Staff preview · private, short-lived link"
                : "Private preview · the link lasts two minutes and only works for you"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:border-accent hover:text-heading"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-[45vh] flex-1 items-center justify-center overflow-auto bg-surface-2 p-3 sm:p-4">
          {phase === "loading" ? (
            <p className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground">
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              Opening your document…
            </p>
          ) : phase === "error" ? (
            <div className="max-w-[40ch] text-center">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
                <TriangleAlert className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <p className="mt-3 text-[13px] font-semibold text-heading">This one did not open</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{message}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void load()}
                  className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[12.5px] font-semibold text-accent-contrast"
                >
                  <RefreshCw className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Try again
                </button>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading hover:border-accent"
                  >
                    <ExternalLink className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    Open in a new tab
                  </a>
                ) : null}
              </div>
            </div>
          ) : isImage && src ? (
            // eslint-disable-next-line @next/next/no-img-element -- a blob: URL cannot go through the image optimizer
            <img
              src={src}
              alt={`Preview of ${attachment.filename}`}
              className="mx-auto max-h-[62vh] w-auto max-w-full rounded-xl bg-white object-contain shadow-panel"
            />
          ) : isPdf && src ? (
            <iframe
              src={src}
              title={`Preview of ${attachment.filename}`}
              className="h-[62vh] w-full rounded-xl border border-border bg-white"
            />
          ) : (
            <div className="max-w-[40ch] text-center">
              <p className="text-[13px] font-semibold text-heading">This file cannot be shown here</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                The programme accepted it, so {attachment.filename} is safely uploaded — your browser
                simply cannot draw this file type.
              </p>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="press mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading hover:border-accent"
                >
                  <ExternalLink className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Open the file
                </a>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft p-4 sm:px-5">
          <p className="text-[11.5px] text-muted-foreground">
            {phase === "ready" && isPdf ? "Scroll inside the frame to read all of it." : "Nothing is sent anywhere by previewing."}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading hover:border-accent"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
