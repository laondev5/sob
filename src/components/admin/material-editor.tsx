"use client";

import { useEffect, useRef, useState } from "react";
import { CircleX, FileText, Link, LoaderCircle, Paperclip, Trash2, Upload } from "lucide-react";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import {
  deleteMaterialAction,
  reserveMaterialAction,
  saveMaterialAction,
} from "@/lib/actions/modules";
import { reportAction, successToast, warnToast } from "@/lib/toast";
import { FILE_RULES } from "@/lib/storage/rules";
import { cn } from "@/lib/utils";

/**
 * The material editor: attach a file or an external link to a month.
 *
 * Uploads go through the same reserve → PUT → claim pipeline as application
 * documents: the bytes never touch this process, and the row stays `pending`
 * (invisible, sweepable) until a save claims it.
 */

export type MaterialDraft = {
  id?: string;
  moduleId: string;
  title: string;
  kind: "slides" | "reading" | "video" | "scheme" | "link";
  url: string;
  note: string;
  published: boolean;
  uploadKey?: string;
  filename?: string;
  bytes?: number;
};

const KIND_LABELS = [
  { key: "slides", label: "Slides", icon: FileText },
  { key: "reading", label: "Reading", icon: FileText },
  { key: "video", label: "Video", icon: FileText },
  { key: "scheme", label: "Scheme of work", icon: FileText },
  { key: "link", label: "External link", icon: Link },
] as const;

const EMPTY: Omit<MaterialDraft, "moduleId"> = {
  title: "",
  kind: "slides",
  url: "",
  note: "",
  published: true,
};

export type ModuleOption = { id: string; label: string };

export function MaterialEditor({
  initial,
  moduleId,
  modules,
  onCancel,
  onSaved,
}: {
  initial: MaterialDraft | null;
  moduleId: string;
  /** When given, a new material picks its month here instead of inheriting one. */
  modules?: ModuleOption[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<MaterialDraft>(
    () => initial ?? { moduleId, ...EMPTY },
  );
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const isLink = draft.kind === "link";
  // An edit that keeps its stored file sends no key; the server keeps the stored one.
  const hasFile = Boolean(draft.uploadKey || (draft.id && draft.filename));

  function set<K extends keyof MaterialDraft>(key: K, value: MaterialDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    // Check file size
    if (file.size > FILE_RULES.material.maxBytes) {
      setServerError(
        `This file is too large. The maximum size is ${(FILE_RULES.material.maxBytes / 1024 / 1024).toFixed(0)} MB.`,
      );
      return;
    }

    // Check file type
    const problem = checkFileType(file.type);
    if (problem) {
      setServerError(problem);
      return;
    }

    setUploading(true);
    setServerError(null);
    setUploadProgress(0);

    try {
      // Reserve an upload slot
      const reserve = await reserveMaterialAction({
        filename: file.name,
        mime: file.type,
        bytes: file.size,
      });

      if (!reserve?.data?.ok) {
        const message = reserve?.data && !reserve.data.ok ? reserve.data.message : "Could not start the upload. Try again.";
        setServerError(message);
        setUploading(false);
        return;
      }

      const { url: uploadUrl, key } = reserve.data.data;

      // Upload to R2
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      xhr.setRequestHeader("Content-Type", file.type);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          setUploadProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          set("uploadKey", key);
          set("filename", file.name);
          set("bytes", file.size);
          setUploading(false);
          setUploadProgress(null);
        } else {
          setServerError("The upload failed. Try again.");
          setUploading(false);
          setUploadProgress(null);
        }
      };

      xhr.onerror = () => {
        setServerError("The upload failed. Check your connection and try again.");
        setUploading(false);
        setUploadProgress(null);
      };

      xhr.send(file);
    } catch (error) {
      console.error("[material] upload failed", error);
      setServerError("The upload could not start. Try again.");
      setUploading(false);
      setUploadProgress(null);
    }

    // Reset the input so the same file can be re-selected
    if (fileInput.current) fileInput.current.value = "";
  }

  function checkFileType(mime: string): string | null {
    const allowed = FILE_RULES.material.mimes;
    if (!allowed.includes(mime)) {
      return `This file type is not allowed. Allowed types: ${allowed.join(", ")}.`;
    }
    return null;
  }

  async function submit() {
    if (!draft.moduleId) {
      setServerError("Choose the month this material belongs to.");
      return;
    }
    if (!draft.title.trim()) {
      setServerError("Give the material a title.");
      return;
    }
    if (isLink && !draft.url.trim()) {
      setServerError("A link material needs a URL.");
      return;
    }
    if (!isLink && !hasFile) {
      setServerError("Attach a file, or switch the kind to \"External link\" and give a URL.");
      return;
    }

    setPending(true);
    setServerError(null);

    const payload = {
      id: draft.id,
      moduleId: draft.moduleId,
      title: draft.title.trim(),
      kind: draft.kind,
      url: draft.url.trim(),
      note: draft.note.trim(),
      published: draft.published,
      uploadKey: draft.uploadKey,
      filename: draft.filename,
      bytes: draft.bytes,
    };

    const envelope = await saveMaterialAction(payload).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), null);
    setPending(false);

    if (!ok) {
      const message =
        (envelope?.data && !envelope.data.ok && envelope.data.message) ||
        "The save did not go through. Nothing you typed is lost — press save again.";
      setServerError(message);
      return;
    }

    successToast(initial?.id ? "Material updated" : "Material added");
    onSaved();
  }

  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-heading">
            {initial?.id ? "Edit material" : "New material"}
          </h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Attach a file or link to this module. Published materials appear on the student portal.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
          aria-label="Close the editor"
        >
          <CircleX className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {modules && !draft.id ? (
        <div className="mt-4">
          <Label htmlFor="mat-module">Month</Label>
          <Select
            id="mat-module"
            value={draft.moduleId}
            onChange={(event) => set("moduleId", event.target.value)}
          >
            <option value="">Choose a month…</option>
            {modules.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
          {modules.length === 0 ? (
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              No months are assigned to you yet. Ask the programme office to assign one.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4">
        <Label htmlFor="mat-title">Title</Label>
        <Input
          id="mat-title"
          value={draft.title}
          onChange={(event) => set("title", event.target.value)}
          placeholder="Week 3 lecture slides"
          maxLength={140}
        />
      </div>

      <fieldset className="mt-3.5">
        <legend className="mb-1.5 text-[12px] font-semibold text-heading">Kind</legend>
        <div className="flex flex-wrap gap-1.5">
          {KIND_LABELS.map((option) => {
            const active = option.key === draft.kind;
            const Icon = option.icon;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => set("kind", option.key)}
                aria-pressed={active}
                className={cn(
                  "press inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold transition-colors",
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading",
                )}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {isLink ? (
        <div className="mt-3.5">
          <Label htmlFor="mat-url">URL</Label>
          <Input
            id="mat-url"
            value={draft.url}
            onChange={(event) => set("url", event.target.value)}
            placeholder="https://example.org/reading-list"
            maxLength={2000}
            inputMode="url"
          />
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            Students open this in a new tab. Use a full URL starting with https://.
          </p>
        </div>
      ) : (
        <div className="mt-3.5">
          <Label>File</Label>
          {hasFile ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5">
              <Paperclip className="h-4 w-4 shrink-0 text-accent-strong" strokeWidth={2} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[13px] text-heading">{draft.filename}</span>
              <span className="shrink-0 text-[11.5px] text-muted-foreground">
                {draft.bytes ? `${(draft.bytes / 1024 / 1024).toFixed(1)} MB` : ""}
              </span>
              <button
                type="button"
                onClick={() => {
                  set("uploadKey", undefined);
                  set("filename", undefined);
                  set("bytes", undefined);
                }}
                className="press inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-danger-soft hover:text-danger"
                aria-label="Remove the file"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div>
              <input
                ref={fileInput}
                type="file"
                accept={FILE_RULES.material.mimes.join(",")}
                onChange={handleFileSelect}
                className="hidden"
                id="mat-file"
              />
              <label
                htmlFor="mat-file"
                className={cn(
                  "press flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface px-4 py-6 text-[13px] font-semibold text-muted-foreground transition-colors hover:border-accent hover:text-heading",
                  uploading && "pointer-events-none opacity-55",
                )}
              >
                {uploading ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                    {uploadProgress !== null ? `Uploading… ${uploadProgress}%` : "Uploading…"}
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    Click to upload a file
                  </>
                )}
              </label>
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                PDF, DOCX, PPTX, XLSX, images and video up to {(FILE_RULES.material.maxBytes / 1024 / 1024).toFixed(0)} MB.
              </p>
            </div>
          )}
        </div>
      )}

      <div className="mt-3.5">
        <Label htmlFor="mat-note">Note for students (optional)</Label>
        <Textarea
          id="mat-note"
          rows={3}
          value={draft.note}
          onChange={(event) => set("note", event.target.value)}
          placeholder="Read pages 1–14 before the class."
          maxLength={600}
        />
        <p className="mt-1 text-[11.5px] text-muted-foreground">{draft.note.length}/600</p>
      </div>

      <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 rounded-xl bg-surface px-3 py-2.5">
        <input
          type="checkbox"
          checked={draft.published}
          onChange={(event) => set("published", event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--accent)]"
        />
        <span className="min-w-0 text-[12.5px] leading-snug text-fg">
          Published — students can see it on their modules page
        </span>
      </label>

      {serverError ? (
        <div className="mt-3.5">
          <Note tone="danger">{serverError}</Note>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={pending || uploading}
          className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Paperclip className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Saving…" : initial?.id ? "Save the material" : "Add material"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending || uploading}
          className="press inline-flex h-11 items-center rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
        >
          Cancel
        </button>
        <span className="text-[11.5px] text-muted-foreground">
          {pending ? "Sending…" : "Nothing is written until you press save."}
        </span>
      </div>
    </div>
  );
}

/** Opens the material editor as a modal dialog. */
export function MaterialEditorModal({
  initial,
  moduleId,
  modules,
  open,
  onClose,
  onSaved,
}: {
  initial: MaterialDraft | null;
  moduleId: string;
  modules?: ModuleOption[];
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    function handleClose() {
      onClose();
    }
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="w-[min(92vw,42rem)] max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-0 shadow-2xl backdrop:bg-black/45"
    >
      <MaterialEditor
        initial={initial}
        moduleId={moduleId}
        modules={modules}
        onCancel={onClose}
        onSaved={onSaved}
      />
    </dialog>
  );
}
