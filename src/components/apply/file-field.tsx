"use client";

import { useRef, useState } from "react";
import { CircleExclamationPoint, Check, FileText, LoaderCircle, Paperclip, RotateCw, Trash } from "lucide-react";
import { Label } from "@/components/ui/input";
import { DocumentPreview } from "@/components/apply/document-preview";
import { FILE_RULES, humanSize } from "@/lib/storage/rules";
import { uploadFile, type Attachment } from "@/lib/storage/upload-client";

type Kind = "olevel" | "passport" | "avatar" | "submission" | "material";

export function FileField({
  name,
  label,
  kind,
  hint,
  applicantToken,
  value,
  onChange,
}: {
  name: string;
  label: string;
  kind: Kind;
  hint: string;
  applicantToken: string;
  value: Attachment | null;
  onChange: (next: Attachment | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const rule = FILE_RULES[kind];

  async function handle(file: File | undefined | null) {
    if (!file) return;
    setError(null);
    setPercent(1);
    const result = await uploadFile({ kind, file, applicantToken, onProgress: setPercent });
    if (result.ok) {
      onChange(result.attachment);
      setPercent(null);
      return;
    }
    setPercent(null);
    onChange(null);
    setError(result.message);
  }

  if (value) {
    return (
      <div>
        <Label>{label}</Label>
        <div className="mt-1.5 flex items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
            <Check className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-heading">{value.filename}</span>
            <span className="block text-[11.5px] text-muted-foreground">
              Uploaded · {humanSize(value.bytes)}
            </span>
          </span>
          <DocumentPreview
            attachment={value}
            applicantToken={applicantToken}
            variant="icon"
            label="Preview"
          />
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setError(null);
              inputRef.current?.click();
            }}
            className="press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
            aria-label={`Replace ${label}`}
          >
            <RotateCw className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setError(null);
            }}
            className="press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:border-danger hover:text-danger"
            aria-label={`Remove ${label}`}
          >
            <Trash className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
        <input ref={inputRef} type="file" hidden name={`${name}-replace`} onChange={(e) => handle(e.target.files?.[0])} />
      </div>
    );
  }

  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <p className="mt-0.5 text-[11.5px] text-muted-foreground">
        {hint} · up to {humanSize(rule.maxBytes)}
      </p>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void handle(event.dataTransfer.files?.[0]);
        }}
        className={`mt-1.5 flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors ${
          dragging ? "border-accent bg-accent-soft/40" : "border-border bg-surface-2 hover:border-accent"
        } ${percent !== null ? "pointer-events-none opacity-70" : ""}`}
        aria-busy={percent !== null}
      >
        {percent !== null ? (
          <>
            <LoaderCircle className="h-5 w-5 animate-spin text-accent" strokeWidth={2} aria-hidden="true" />
            <span className="text-[12.5px] font-semibold text-heading">Uploading… {percent}%</span>
            <span className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-border" aria-hidden="true">
              <span
                className="block h-full rounded-full bg-accent transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-muted-foreground">
              {kind === "passport" || kind === "avatar" ? (
                <Paperclip className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <FileText className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              )}
            </span>
            <span className="text-[13px] font-semibold text-heading">Choose a file or drop it here</span>
            <span className="text-[11.5px] text-muted-foreground">
              {rule.mimes.map((mime) => mime.split("/").pop()).join(", ")}
            </span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        id={name}
        name={name}
        type="file"
        hidden
        accept={rule.mimes.join(",")}
        onChange={(event) => void handle(event.target.files?.[0])}
      />
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-[12px] text-danger">
          <CircleExclamationPoint className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      ) : null}
    </div>
  );
}
