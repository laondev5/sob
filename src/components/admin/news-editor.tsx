"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CircleCheck,
  CircleExclamationPoint,
  CirclePause,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LoaderCircle,
  RotateCw,
  Save,
  Trash,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Note } from "@/components/ui/empty";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABEL, readMinutes } from "@/lib/publication-rules";
import type { PublicationDoc } from "@/lib/db/types";
import {
  clearCoverAction,
  deletePublicationAction,
  publishNowAction,
  savePublicationAction,
  unpublishAction,
  uploadCoverAction,
} from "@/lib/actions/publications";
import { publicationSchema } from "@/lib/validation/academic";
import { reportAction } from "@/lib/toast";
import { formatWat, cn } from "@/lib/utils";

/**
 * The story editor. One textarea for the body — `## ` makes a heading, `> ` makes a
 * pull quote, everything else is a paragraph — because an office writes prose, not
 * JSON blocks, and the stored shape stays exactly what the public article renders.
 *
 * Nothing here is trusted: `savePublicationAction` re-validates against
 * `publicationSchema`, and the slug collision comes back from the unique index.
 */

export type PublicationDraft = {
  id?: string;
  title: string;
  slug: string;
  excerpt: string;
  category: PublicationDoc["category"];
  author: string;
  tags: string[];
  seoDescription: string;
  status: PublicationDoc["status"];
  publishedAt: string;
  coverImage: string | null;
  coverAlt: string | null;
  bodyText: string;
};

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 180);
}

/** Mirrors the server's block builder closely enough to count words honestly. */
function previewBlocks(text: string): PublicationDoc["body"] {
  const blocks: PublicationDoc["body"] = [];
  for (const chunk of text.split(/\n{2,}/)) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("## ")) blocks.push({ type: "h2", text: trimmed.slice(3).trim() });
    else if (trimmed.startsWith("> ")) blocks.push({ type: "quote", text: trimmed.slice(2).trim() });
    else for (const line of trimmed.split("\n")) if (line.trim()) blocks.push({ type: "p", text: line.trim().replace(/^[-*]\s+/, "") });
  }
  return blocks.length > 0 ? blocks : [{ type: "p", text: "" }];
}

/* ── Confirm dialog ─────────────────────────────────────────────────────── */

/**
 * A destructive action needs a real dialog, not `window.confirm`: the browser one
 * cannot be styled, is blocked outright in some embedded contexts, and gives no
 * room to say what will happen to the story. No dialog primitive exists in
 * `components/ui` yet, so this is a small local one built on `<dialog>` — which
 * traps focus and closes on Escape without a dependency.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-fg backdrop:bg-black/45"
    >
      <div className="p-5">
        <h2 className="text-[15px] font-semibold text-heading">{title}</h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{body}</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="press inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-4 text-[13px] font-semibold text-danger-contrast disabled:opacity-55"
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" /> : <Trash className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
            {busy ? "Deleting…" : confirmLabel}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="press inline-flex h-10 items-center rounded-xl border border-border px-4 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
          >
            Keep it
          </button>
        </div>
      </div>
    </dialog>
  );
}

/* ── Row actions (list) ─────────────────────────────────────────────────── */

export function NewsRowActions({
  id,
  slug,
  status,
  storedStatus,
  title,
}: {
  id: string;
  slug: string;
  status: string;
  storedStatus: PublicationDoc["status"];
  title: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function run(kind: "publish" | "unpublish" | "delete") {
    setPending(kind);
    let ok = false;
    if (kind === "publish") ok = await reportAction(publishNowAction({ id }), `“${truncate(title)}” is live`);
    else if (kind === "unpublish") ok = await reportAction(unpublishAction({ id }), `“${truncate(title)}” is back in draft`);
    else ok = await reportAction(deletePublicationAction({ id, confirm: true }), "Story deleted");
    setPending(null);
    setConfirming(false);
    if (ok) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Link
        href={`/admin/news/${id}`}
        className="press inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
      >
        Edit
      </Link>
      {storedStatus === "published" ? (
        <>
          <Link
            href={`/news/${slug}`}
            target="_blank"
            rel="noreferrer noopener"
            className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
          >
            <Eye className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
            View
          </Link>
          <button
            type="button"
            onClick={() => void run("unpublish")}
            disabled={pending !== null}
            className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
          >
            {pending === "unpublish" ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <CirclePause className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
            )}
            Unpublish
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => void run("publish")}
          disabled={pending !== null}
          className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
        >
          {pending === "publish" ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <CircleCheck className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
          )}
          Publish now
        </button>
      )}
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={pending !== null}
        aria-label={`Delete ${title}`}
        className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-danger hover:text-danger disabled:opacity-55"
      >
        <Trash className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      </button>
      {status === "scheduled" ? <Badge tone="warn">Scheduled</Badge> : null}

      <ConfirmDialog
        open={confirming}
        busy={pending === "delete"}
        title="Delete this story?"
        body={`“${title}” and its address /news/${slug} are removed for good. Anyone with a bookmark or a search result will get a not-found page. The audit log keeps the title.`}
        confirmLabel="Delete the story"
        onConfirm={() => void run("delete")}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}

function truncate(value: string) {
  return value.length > 40 ? `${value.slice(0, 37)}…` : value;
}

/* ── Editor (detail page) ───────────────────────────────────────────────── */

export function NewsEditor({ initial }: { initial: PublicationDraft }) {
  const router = useRouter();
  const [draft, setDraft] = useState<PublicationDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.id));
  const [confirming, setConfirming] = useState(false);
  const [cover, setCover] = useState<{ percent: number | null; error: string | null }>({ percent: null, error: null });
  const fileRef = useRef<HTMLInputElement>(null);
  const storageKey = `sob:news-draft:${initial.id ?? "new"}`;

  // Draft recovery: a long story typed into a dead connection must not vanish on reload.
  useEffect(() => {
    if (initial.id) return;
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) setDraft((current) => ({ ...current, ...(JSON.parse(saved) as PublicationDraft) }));
    } catch {
      /* corrupt or unavailable session storage: start from the server copy */
    }
  }, [storageKey, initial.id]);

  useEffect(() => {
    if (initial.id) return;
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      /* nothing to do */
    }
  }, [draft, storageKey, initial.id]);

  const preview = useMemo(() => previewBlocks(draft.bodyText), [draft.bodyText]);
  const words = useMemo(
    () => preview.reduce((sum, block) => sum + block.text.split(/\s+/).filter(Boolean).length, 0),
    [preview],
  );
  const minutes = useMemo(() => readMinutes({ body: preview }), [preview]);

  function patch(next: Partial<PublicationDraft>) {
    setDraft((current) => {
      const merged = { ...current, ...next };
      if (next.title && !slugTouched) merged.slug = slugify(next.title);
      return merged;
    });
    setErrors({});
    setServerError(null);
  }

  async function submit() {
    const parsed = publicationSchema.safeParse({
      id: draft.id,
      title: draft.title.trim(),
      slug: draft.slug.trim() || slugify(draft.title),
      excerpt: draft.excerpt.trim(),
      category: draft.category,
      author: draft.author.trim(),
      tags: draft.tags,
      seoDescription: draft.seoDescription.trim(),
      status: draft.status,
      publishedAt: new Date(draft.publishedAt),
      blocks: preview,
    });
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!found[key]) found[key] = issue.message;
      }
      setErrors(found);
      return;
    }
    if (Number.isNaN(new Date(draft.publishedAt).getTime())) {
      setErrors({ publishedAt: "Choose when this story goes out." });
      return;
    }

    setPending(true);
    setServerError(null);
    const envelope = await savePublicationAction({
      id: draft.id,
      title: draft.title.trim(),
      slug: draft.slug.trim() || slugify(draft.title),
      excerpt: draft.excerpt.trim(),
      category: draft.category,
      author: draft.author.trim(),
      tags: draft.tags,
      seoDescription: draft.seoDescription.trim(),
      status: draft.status,
      publishedAt: new Date(draft.publishedAt),
      blocks: draft.bodyText,
    }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), null);
    setPending(false);

    if (!ok) {
      const message =
        envelope?.data && !envelope.data.ok
          ? envelope.data.message
          : "The save did not go through. Your text is still here — check your connection and press save again.";
      if (envelope?.data && !envelope.data.ok && envelope.data.code === "slug_taken") {
        setErrors({ slug: message });
      }
      setServerError(message);
      return;
    }

    const data = envelope?.data?.ok ? envelope.data.data : null;
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      /* nothing to clean up */
    }
    if (data?.created) {
      router.push(`/admin/news/${data.id}`);
      return;
    }
    router.refresh();
  }

  async function flip(status: PublicationDoc["status"]) {
    setPending(true);
    const ok = await reportAction(
      status === "published" ? publishNowAction({ id: draft.id! }) : unpublishAction({ id: draft.id! }),
      null,
    );
    setPending(false);
    if (ok) {
      patch({ status });
      router.refresh();
    }
  }

  async function remove() {
    if (!draft.id) return;
    setPending(true);
    const ok = await reportAction(deletePublicationAction({ id: draft.id, confirm: true }), "Story deleted");
    setPending(false);
    setConfirming(false);
    if (ok) router.push("/admin/news");
  }

  async function pickCover(file: File | null | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setCover({ percent: null, error: "A cover image must be a JPEG, PNG or WebP." });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setCover({ percent: null, error: "A cover image must be under 4 MB." });
      return;
    }
    setCover({ percent: 10, error: null });
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (!dataUrl) {
      setCover({ percent: null, error: "That file could not be read. Choose it again." });
      return;
    }
    setCover({ percent: 60, error: null });
    const envelope = await uploadCoverAction({
      dataUrl,
      filename: file.name,
      mime: file.type,
      bytes: file.size,
      id: draft.id,
    }).catch(() => null);
    const result = envelope?.data;
    if (!result?.ok) {
      setCover({
        percent: null,
        error: result && !result.ok ? result.message : "The image could not be stored. Try again.",
      });
      return;
    }
    setCover({ percent: null, error: null });
    patch({ coverImage: result.data.url, coverAlt: result.data.alt });
    router.refresh();
  }

  async function dropCover() {
    if (!draft.id) {
      patch({ coverImage: null, coverAlt: null });
      return;
    }
    setPending(true);
    const ok = await reportAction(clearCoverAction({ id: draft.id }), null);
    setPending(false);
    if (ok) {
      patch({ coverImage: null, coverAlt: null });
      router.refresh();
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-4">
        <div>
          <Label htmlFor="news-title">Headline</Label>
          <Input
            id="news-title"
            value={draft.title}
            onChange={(event) => patch({ title: event.target.value })}
            placeholder="What the school is announcing"
            maxLength={160}
            aria-invalid={Boolean(errors.title)}
          />
          <FieldError>{errors.title}</FieldError>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <Label htmlFor="news-slug">Address</Label>
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[12.5px] text-muted-foreground">/news/</span>
              <Input
                id="news-slug"
                value={draft.slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  patch({ slug: event.target.value.toLowerCase() });
                }}
                placeholder="headline-as-a-web-address"
                maxLength={180}
                aria-invalid={Boolean(errors.slug)}
                className="min-w-0"
              />
            </div>
            <FieldError>{errors.slug}</FieldError>
            {!errors.slug ? (
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                Lowercase letters, numbers and dashes. Changing it breaks any link already shared.
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="news-category">Category</Label>
            <select
              id="news-category"
              value={draft.category}
              onChange={(event) => patch({ category: event.target.value as PublicationDoc["category"] })}
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-[14px] text-foreground outline-none transition focus:border-leaf focus:ring-3 focus:ring-accent/20"
            >
              {NEWS_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {NEWS_CATEGORY_LABEL[category]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <Label htmlFor="news-excerpt">Standfirst</Label>
          <Textarea
            id="news-excerpt"
            rows={2}
            value={draft.excerpt}
            onChange={(event) => patch({ excerpt: event.target.value })}
            placeholder="One or two sentences that sell the story on the news grid."
            maxLength={320}
          />
          <p className="mt-1 text-[11.5px] text-muted-foreground">{draft.excerpt.length}/320</p>
          <FieldError>{errors.excerpt}</FieldError>
        </div>

        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Label htmlFor="news-body">Body</Label>
            <p className="text-[11.5px] tabular-nums text-muted-foreground">
              {words.toLocaleString()} word{words === 1 ? "" : "es"} · about {minutes} min read
            </p>
          </div>
          <Textarea
            id="news-body"
            rows={18}
            value={draft.bodyText}
            onChange={(event) => patch({ bodyText: event.target.value })}
            placeholder={"Leave a blank line between paragraphs.\n\n## A section heading\n\n> A pull quote."}
            className="font-sans text-[13.5px] leading-relaxed"
          />
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
            Plain text only. A line starting with <code className="rounded bg-surface-2 px-1">##</code> becomes a
            heading, one starting with <code className="rounded bg-surface-2 px-1">&gt;</code> a pull quote, and every
            other line a paragraph. Nothing you type is ever rendered as HTML.
          </p>
          <FieldError>{errors.blocks}</FieldError>
        </div>
      </div>

      <aside className="min-w-0 space-y-4">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Publish</p>

          <div className="mt-3 space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-semibold text-heading">Author</span>
              <Input
                value={draft.author}
                onChange={(event) => patch({ author: event.target.value })}
                placeholder="School of Biodiversity"
                maxLength={120}
              />
              <FieldError>{errors.author}</FieldError>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[12px] font-semibold text-heading">Date it goes out</span>
              <Input
                type="datetime-local"
                value={draft.publishedAt}
                onChange={(event) => patch({ publishedAt: event.target.value })}
                aria-invalid={Boolean(errors.publishedAt)}
              />
              <FieldError>{errors.publishedAt}</FieldError>
              <span className="mt-1 block text-[11.5px] text-muted-foreground">
                Programme time (UTC+1). A future date with “Published” queues it: it appears on /news once that moment
                passes.
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[12px] font-semibold text-heading">Tags</span>
              <Input
                value={draft.tags.join(", ")}
                onChange={(event) =>
                  patch({
                    tags: event.target.value
                      .split(",")
                      .map((tag) => tag.trim())
                      .filter(Boolean)
                      .slice(0, 8),
                  })
                }
                placeholder="field work, cohorts"
              />
              <span className="mt-1 block text-[11.5px] text-muted-foreground">Comma-separated, up to eight.</span>
              <FieldError>{errors.tags}</FieldError>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[12px] font-semibold text-heading">Search description</span>
              <Textarea
                rows={3}
                value={draft.seoDescription}
                onChange={(event) => patch({ seoDescription: event.target.value })}
                placeholder="Shown by search engines and in link previews."
                maxLength={300}
              />
              <span className="mt-1 block text-[11.5px] text-muted-foreground">{draft.seoDescription.length}/300</span>
              <FieldError>{errors.seoDescription}</FieldError>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void submit()}
              disabled={pending}
              className="press inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-55"
            >
              {pending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              )}
              {pending ? "Saving…" : "Save"}
            </button>
            {draft.id ? (
              draft.status === "published" ? (
                <button
                  type="button"
                  onClick={() => void flip("draft")}
                  disabled={pending}
                  className="press inline-flex h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
                >
                  <EyeOff className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  Unpublish
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void flip("published")}
                  disabled={pending}
                  className="press inline-flex h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
                >
                  <CircleCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  Publish now
                </button>
              )
            ) : null}
          </div>

          {serverError ? (
            <p className="mt-2.5 flex items-start gap-1.5 text-[12px] leading-snug text-danger">
              <CircleExclamationPoint className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="min-w-0 break-words">{serverError}</span>
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Cover image</p>
          <div className="mt-3 overflow-hidden rounded-xl border border-border bg-surface-2">
            {draft.coverImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- the cover lives on a CDN or our own route, not a known image host
              <img src={draft.coverImage} alt={draft.coverAlt ?? ""} className="aspect-[16/9] w-full object-cover" />
            ) : (
              <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
                <ImageIcon className="h-6 w-6" strokeWidth={1.7} aria-hidden="true" />
                <span className="text-[11.5px]">No image — the card shows a drawn leaf</span>
              </div>
            )}
          </div>

          {cover.percent !== null ? (
            <p className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-heading">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
              Uploading… {cover.percent}%
            </p>
          ) : null}
          {cover.error ? (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-[12px] leading-snug text-danger">
              <span className="min-w-0 flex-1">{cover.error}</span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading"
              >
                <RotateCw className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                Choose again
              </button>
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={cover.percent !== null}
              className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
            >
              <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
              {draft.coverImage ? "Replace image" : "Upload image"}
            </button>
            {draft.coverImage ? (
              <button
                type="button"
                onClick={() => void dropCover()}
                disabled={pending}
                className="press inline-flex h-9 items-center rounded-lg px-3 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-danger disabled:opacity-55"
              >
                Remove
              </button>
            ) : null}
          </div>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              void pickCover(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
            JPEG, PNG or WebP up to 4 MB, 16:9 crops best. News images are served publicly — never attach anything
            private.
          </p>
        </div>

        {draft.id ? (
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">This story</p>
            <dl className="mt-2.5 space-y-1.5 text-[12px]">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Status</dt>
                <dd>
                  <Badge tone={draft.status === "published" ? "success" : "neutral"}>{draft.status}</Badge>
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Out at</dt>
                <dd className="min-w-0 truncate text-heading">
                  {formatWat(new Date(draft.publishedAt), { day: "numeric", month: "short", year: "numeric" })}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={cn(
                "press mt-3.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-border",
                "text-[12.5px] font-semibold text-danger transition-colors hover:border-danger",
              )}
            >
              <Trash className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
              Delete this story
            </button>
            <ConfirmDialog
              open={confirming}
              busy={pending}
              title="Delete this story?"
              body={`Anyone holding /news/${draft.slug} will get a not-found page. The audit log keeps the headline.`}
              confirmLabel="Delete the story"
              onConfirm={() => void remove()}
              onClose={() => setConfirming(false)}
            />
          </div>
        ) : (
          <Note tone="info" icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
            Saving creates the story and takes you to its edit page. Until then the draft is kept in this browser tab
            only.
          </Note>
        )}
      </aside>
    </div>
  );
}
