"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CirclePause, LoaderCircle, Trash } from "lucide-react";
import { reportAction } from "@/lib/toast";
import { deletePublicationAction, publishNowAction, unpublishAction } from "@/lib/actions/publications";

/**
 * Per-row controls for the news list. Publish and unpublish are public-facing,
 * delete is permanent, so all three run through `reportAction` (the one toast
 * reporter for every server action) and each disables the others while it is in
 * flight. Delete additionally asks for a typed confirmation before it will fire —
 * the action itself also requires `confirm: true` on the server, so this dialog
 * is courtesy, not security. Built on `<dialog>` via `showModal()`: focus is
 * trapped, Escape closes, no dependency.
 */
export function PublicationRowActions({
  id,
  title,
  slug,
  isPublished,
}: {
  id: string;
  title: string;
  slug: string;
  isPublished: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"publish" | "unpublish" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");

  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (confirming && !node.open) node.showModal();
    if (!confirming && node.open) node.close();
  }, [confirming]);

  const short = title.length > 40 ? `${title.slice(0, 37)}…` : title;

  async function run(kind: "publish" | "unpublish" | "delete") {
    setPending(kind);
    let ok = false;
    if (kind === "publish") ok = await reportAction(publishNowAction({ id }), `“${short}” is live on /news`);
    else if (kind === "unpublish") ok = await reportAction(unpublishAction({ id }), `“${short}” is back in draft`);
    else ok = await reportAction(deletePublicationAction({ id, confirm: true }), "Story deleted");
    setPending(null);
    if (ok) {
      setConfirming(false);
      setTyped("");
      router.refresh();
    }
  }

  function closeDialog() {
    setConfirming(false);
    setTyped("");
  }

  const armed = typed.trim().toLowerCase() === "delete";

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Link
        href={`/admin/news/${id}`}
        className="press inline-flex h-9 items-center rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
      >
        Edit
      </Link>
      {isPublished ? (
        <>
          <Link
            href={`/news/${slug}`}
            target="_blank"
            rel="noreferrer noopener"
            className="press inline-flex h-9 items-center rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
          >
            View
          </Link>
          <button
            type="button"
            onClick={() => void run("unpublish")}
            disabled={pending !== null}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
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
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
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
        className="press inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-danger hover:text-danger disabled:opacity-55"
      >
        <Trash className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        onClose={closeDialog}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
        className="m-auto hidden w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-fg backdrop:bg-black/45"
      >
        <div className="p-5">
          <h2 className="text-[15px] font-semibold text-heading">Delete this story?</h2>
          <p className="mt-1.5 break-words text-[12.5px] leading-relaxed text-muted-foreground">
            “{title}” and its address /news/{slug} are removed for good. Anyone with a bookmark or a
            search result will get a not-found page. The audit log keeps the headline.
          </p>
          <label className="mt-3 block">
            <span className="mb-1.5 block text-[12px] font-semibold text-heading">
              Type <span className="font-mono">delete</span> to confirm
            </span>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="delete"
              className="h-10 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-[13px] text-fg outline-none focus:border-danger"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void run("delete")}
              disabled={!armed || pending !== null}
              className="press inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-4 text-[13px] font-semibold text-danger-contrast disabled:opacity-55"
            >
              {pending === "delete" ? (
                <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Trash className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              )}
              {pending === "delete" ? "Deleting…" : "Delete the story"}
            </button>
            <button
              type="button"
              onClick={closeDialog}
              disabled={pending !== null}
              className="press inline-flex h-10 items-center rounded-xl border border-border px-4 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
            >
              Keep it
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
