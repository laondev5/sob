"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleCheck,
  CircleExclamationPoint,
  CirclePause,
  CirclePlay,
  ExternalLink,
  FileText,
  Link as LinkIcon,
  LoaderCircle,
  Paperclip,
  Plus,
  RotateCw,
  Save,
  Trash,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Empty, Note } from "@/components/ui/empty";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Meter } from "@/components/ui/empty";
import {
  deleteMaterialAction,
  reserveMaterialAction,
  saveMaterialAction,
  setMaterialPublishedAction,
} from "@/lib/actions/modules";
import { reportAction } from "@/lib/toast";
import { checkFile, FILE_RULES, humanSize } from "@/lib/storage/rules";
import { formatWat } from "@/lib/utils";

/**
 * Materials for one month: a link, or a file that goes browser → bucket.
 *
 * The file path is the same three legs an application certificate uses — reserve a
 * slot, PUT the bytes at it, then claim the key against the saved material row. A
 * retry after a failed PUT re-uses the reserved key rather than booking a second
 * slot, so a flaky connection cannot leave two orphaned blobs behind, and anything
 * never claimed is swept by the cron job instead of accumulating.
 */

export const MATERIAL_KINDS = ["slides", "reading", "video", "scheme", "link"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

const KIND_LABEL: Record<MaterialKind, string> = {
  slides: "Slides",
  reading: "Reading",
  video: "Video",
  scheme: "Scheme of work",
  link: "External link",
};

const KIND_ICON: Record<MaterialKind, typeof FileText> = {
  slides: Paperclip,
  reading: FileText,
  video: CirclePlay,
  scheme: Save,
  link: LinkIcon,
};

export type MaterialRow = {
  id: string;
  title: string;
  kind: MaterialKind;
  url: string | null;
  uploadKey: string | null;
  filename: string | null;
  bytes: number | null;
  note: string | null;
  published: boolean;
  href: string;
  createdAt: string;
};

type Draft = {
  id?: string;
  title: string;
  kind: MaterialKind;
  url: string;
  note: string;
  published: boolean;
  uploadKey?: string;
  filename?: string;
  bytes?: number;
};

const BLANK: Draft = { title: "", kind: "link", url: "", note: "", published: true };

/* ── Upload leg ─────────────────────────────────────────────────────────── */

type UploadState = {
  percent: number | null;
  error: string | null;
  attachment: { key: string; filename: string; bytes: number } | null;
};

async function putToSlot(target: { url: string; method: string; headers: Record<string, string> }, file: File, onPercent: (n: number) => void) {
  const put = await new Promise<{ status: number }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(target.method, target.url, true);
    xhr.setRequestHeader("Content-Type", target.headers["Content-Type"]);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onPercent(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => resolve({ status: xhr.status });
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("timeout"));
    xhr.timeout = 300_000;
    xhr.send(file);
  });
  if (put.status >= 400) throw new Error(`refused:${put.status}`);
}

/* ── Panel ──────────────────────────────────────────────────────────────── */

export function ModuleMaterialsPanel({
  moduleId,
  rows,
  locked,
}: {
  moduleId: string;
  rows: MaterialRow[];
  /** A shared-syllabus month: readable, not editable. */
  locked: string | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(locked ? null : BLANK);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-3">
      {locked ? (
        <Note tone="warn" icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          {locked}
        </Note>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-muted-foreground">
          {rows.length} material{rows.length === 1 ? "" : "s"} ·{" "}
          {rows.filter((row) => row.published).length} visible to students
        </p>
        {!locked && !draft ? (
          <button
            type="button"
            onClick={() => setDraft({ ...BLANK })}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Add material
          </button>
        ) : null}
      </div>

      {draft ? (
        <MaterialForm
          moduleId={moduleId}
          draft={draft}
          onChange={setDraft}
          onDone={() => {
            setDraft(null);
            router.refresh();
          }}
          onCancel={() => setDraft(null)}
        />
      ) : null}

      {rows.length === 0 && !draft ? (
        <Empty
          icon={<Paperclip />}
          title="Nothing attached to this month yet"
          hint="Slides, reading lists, schemes of work and links all live here. Unpublished items stay invisible to students until you publish them."
        />
      ) : null}

      <ul className="space-y-2.5">
        {rows.map((row) => {
          const Icon = KIND_ICON[row.kind] ?? FileText;
          const open = expanded.has(row.id);
          return (
            <li key={row.id} className="rounded-2xl border border-border bg-surface-2 p-3.5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-muted-foreground">
                  <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-heading">{row.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted-foreground">
                    <Badge tone={row.published ? "success" : "neutral"}>
                      {row.published ? "Published" : "Draft"}
                    </Badge>
                    <span>{KIND_LABEL[row.kind]}</span>
                    {row.filename ? <span className="truncate">{row.filename}</span> : null}
                    <span>{formatWat(new Date(row.createdAt), { day: "numeric", month: "short" })}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggle(row.id)}
                  aria-expanded={open}
                  className="press inline-flex h-8 shrink-0 items-center rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
                >
                  {open ? "Close" : "Change"}
                </button>
              </div>

              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="press mt-2.5 inline-flex items-center gap-1.5 break-all text-[12px] font-semibold text-accent-strong hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  {row.uploadKey ? `Open the file (${humanSize(row.bytes ?? 0)})` : shorten(row.url ?? "")}
                </a>
              ) : null}

              {row.note ? <p className="mt-2 whitespace-pre-line break-words text-[12px] text-muted-foreground">{row.note}</p> : null}

              {open && !locked ? (
                <div className="mt-3 border-t border-border pt-3">
                  <MaterialForm
                    moduleId={moduleId}
                    draft={{
                      id: row.id,
                      title: row.title,
                      kind: row.kind,
                      url: row.url ?? "",
                      note: row.note ?? "",
                      published: row.published,
                      uploadKey: row.uploadKey ?? undefined,
                      filename: row.filename ?? undefined,
                      bytes: row.bytes ?? undefined,
                    }}
                    onChange={() => {}}
                    onDone={() => {
                      setExpanded((current) => {
                        const next = new Set(current);
                        next.delete(row.id);
                        return next;
                      });
                      router.refresh();
                    }}
                    onCancel={() => toggle(row.id)}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function shorten(value: string) {
  return value.length > 64 ? `${value.slice(0, 61)}…` : value;
}

/* ── Form ───────────────────────────────────────────────────────────────── */

function MaterialForm({
  moduleId,
  draft,
  onChange,
  onDone,
  onCancel,
}: {
  moduleId: string;
  draft: Draft;
  onChange: (draft: Draft) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const isEdit = Boolean(draft.id);
  const [local, setLocal] = useState<Draft>(draft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [upload, setUpload] = useState<UploadState>({
    percent: null,
    error: null,
    attachment: local.uploadKey ? { key: local.uploadKey, filename: local.filename ?? "file", bytes: local.bytes ?? 0 } : null,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  // Kept between attempts so a retry PUTs into the slot we already booked.
  const slotRef = useRef<{ url: string; method: string; headers: Record<string, string>; key: string } | null>(null);
  const lastFileRef = useRef<File | null>(null);

  function patch(next: Partial<Draft>) {
    setLocal((current) => ({ ...current, ...next }));
    setErrors({});
  }

  async function choose(file: File | null | undefined) {
    if (!file) return;
    lastFileRef.current = file;
    // Client-side rule first: a 200 MB deck should fail before it costs bandwidth.
    const problem = checkFile("material", { type: file.type, size: file.size });
    if (problem) {
      setUpload({ percent: null, error: problem, attachment: null });
      return;
    }
    setUpload({ percent: 0, error: null, attachment: null });

    try {
      let slot = slotRef.current;
      if (!slot) {
        const reserve = await reserveMaterialAction({
          filename: file.name,
          mime: file.type || "application/octet-stream",
          bytes: file.size,
        });
        const result = reserve?.data;
        if (!result?.ok) {
          setUpload({
            percent: null,
            error:
              result && !result.ok
                ? result.message
                : "We could not open an upload slot. Check your connection and try again.",
            attachment: null,
          });
          return;
        }
        slot = result.data;
        slotRef.current = slot;
      }

      await putToSlot(slot, file, (percent) => setUpload((current) => ({ ...current, percent })));
      setUpload({ percent: 100, error: null, attachment: { key: slot.key, filename: file.name, bytes: file.size } });
      patch({ uploadKey: slot.key, filename: file.name, bytes: file.size });
    } catch {
      setUpload({
        percent: null,
        error: `The upload stopped partway. ${humanSize(file.size)} on this connection takes time — press retry, it will not start a second copy.`,
        attachment: null,
      });
    }
  }

  async function submit() {
    const found: Record<string, string> = {};
    if (local.title.trim().length < 3) found.title = "Give the material a name students will recognise.";
    if (local.kind === "link" && !/^https?:\/\/\S+$/i.test(local.url.trim())) {
      found.url = "A link needs a full address starting with http:// or https://";
    }
    if (local.kind !== "link" && !local.uploadKey) {
      found.uploadKey = "Attach the file, or switch the kind to “External link”.";
    }
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }

    setPending(true);
    const envelope = await saveMaterialAction({
      id: local.id,
      moduleId,
      title: local.title.trim(),
      kind: local.kind,
      url: local.kind === "link" ? local.url.trim() : "",
      note: local.note.trim() || undefined,
      published: local.published,
      uploadKey: local.kind === "link" ? undefined : local.uploadKey,
      filename: local.kind === "link" ? undefined : local.filename,
      bytes: local.kind === "link" ? undefined : local.bytes,
    }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), "Material saved");
    setPending(false);
    if (!ok) {
      const message = envelope?.data && !envelope.data.ok ? envelope.data.message : null;
      if (message && /attach|url/i.test(message)) {
        setErrors({ [message.includes("URL") ? "url" : "uploadKey"]: message });
      }
      return;
    }
    slotRef.current = null;
    onDone();
  }

  async function flip(published: boolean) {
    if (!local.id) return;
    setPending(true);
    const ok = await reportAction(setMaterialPublishedAction({ id: local.id, published }), null);
    setPending(false);
    if (ok) onDone();
  }

  async function remove() {
    if (!local.id) return;
    setPending(true);
    const ok = await reportAction(deleteMaterialAction({ id: local.id }), "Material deleted");
    setPending(false);
    if (ok) onDone();
  }

  const rule = FILE_RULES.material;
  const uploading = upload.percent !== null && upload.percent < 100;

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <Label htmlFor={`t-${local.id ?? "new"}`}>Title</Label>
          <Input
            id={`t-${local.id ?? "new"}`}
            value={local.title}
            onChange={(event) => patch({ title: event.target.value })}
            placeholder="Week 3 lecture slides"
            maxLength={140}
          />
          <FieldError>{errors.title}</FieldError>
        </div>
        <div>
          <Label htmlFor={`k-${local.id ?? "new"}`}>Kind</Label>
          <select
            id={`k-${local.id ?? "new"}`}
            value={local.kind}
            onChange={(event) => patch({ kind: event.target.value as MaterialKind })}
            className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-[14px] text-foreground outline-none transition focus:border-leaf focus:ring-3 focus:ring-accent/20"
          >
            {MATERIAL_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABEL[kind]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {local.kind === "link" ? (
        <div>
          <Label htmlFor={`u-${local.id ?? "new"}`}>URL</Label>
          <Input
            id={`u-${local.id ?? "new"}`}
            type="url"
            inputMode="url"
            value={local.url}
            onChange={(event) => patch({ url: event.target.value })}
            placeholder="https://example.org/reading-list"
            maxLength={2000}
          />
          <FieldError>{errors.url}</FieldError>
        </div>
      ) : (
        <div>
          <Label>File</Label>
          {upload.attachment ? (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-surface px-3 py-2.5">
              <CircleCheck className="h-4 w-4 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-heading">
                {upload.attachment.filename}
              </span>
              <span className="shrink-0 text-[11.5px] text-muted-foreground">
                {humanSize(upload.attachment.bytes)}
              </span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="press inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
              >
                Replace
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              aria-busy={uploading}
              className="press flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border bg-surface px-4 py-5 text-center transition-colors hover:border-accent disabled:opacity-70"
            >
              {uploading ? (
                <>
                  <LoaderCircle className="h-5 w-5 animate-spin text-accent" strokeWidth={2} aria-hidden="true" />
                  <span className="text-[12.5px] font-semibold text-heading">Uploading… {upload.percent}%</span>
                  <span className="block w-full max-w-[240px]">
                    <Meter value={upload.percent ?? 0} size="sm" label="Upload progress" />
                  </span>
                </>
              ) : (
                <>
                  <Paperclip className="h-5 w-5 text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
                  <span className="text-[13px] font-semibold text-heading">Choose a file to attach</span>
                  <span className="text-[11.5px] text-muted-foreground">
                    {rule.mimes.map((mime) => mime.split("/").pop()).join(", ")} · up to {humanSize(rule.maxBytes)}
                  </span>
                </>
              )}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            hidden
            accept={rule.mimes.join(",")}
            onChange={(event) => {
              slotRef.current = null;
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {upload.error ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-[12px] leading-snug text-danger">{upload.error}</p>
              <button
                type="button"
                onClick={() => void choose(lastFileRef.current)}
                className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
              >
                <RotateCw className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                Retry upload
              </button>
            </div>
          ) : null}
          <FieldError>{errors.uploadKey}</FieldError>
        </div>
      )}

      <div>
        <Label htmlFor={`n-${local.id ?? "new"}`}>Note for students</Label>
        <Textarea
          id={`n-${local.id ?? "new"}`}
          rows={2}
          value={local.note}
          onChange={(event) => patch({ note: event.target.value })}
          placeholder="Read pages 1–14 before the class."
          maxLength={600}
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-surface px-3 py-2.5">
        <input
          type="checkbox"
          checked={local.published}
          onChange={(event) => patch({ published: event.target.checked })}
          className="h-4 w-4 shrink-0 accent-[color:var(--accent)]"
        />
        <span className="min-w-0 text-[12.5px] text-fg">
          Published — students can see it on their modules page
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={pending || uploading}
          className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-55"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Saving…" : isEdit ? "Save changes" : "Add material"}
        </button>

        {isEdit && local.id ? (
          <button
            type="button"
            onClick={() => void flip(!local.published)}
            disabled={pending}
            className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
          >
            {local.published ? (
              <CirclePause className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            ) : (
              <CircleCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            )}
            {local.published ? "Unpublish" : "Publish now"}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="press inline-flex h-10 items-center rounded-xl px-3 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-heading disabled:opacity-55"
        >
          Cancel
        </button>

        {isEdit ? (
          <button
            type="button"
            onClick={() => void remove()}
            disabled={pending}
            className="press ml-auto inline-flex h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-[13px] font-semibold text-danger transition-colors hover:border-danger disabled:opacity-55"
          >
            <Trash className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}
