"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2 } from "lucide-react";
import { FieldError } from "@/components/ui/input";
import { deleteModuleAction } from "@/lib/actions/modules";
import { reportAction } from "@/lib/toast";

/**
 * Deleting a month takes its materials with it and frees its position, so it sits
 * behind a real confirmation dialog rather than a bare button. The server refuses
 * when assignments or scheduled classes still point at the month and says why in
 * the dialog.
 */
export function DeleteModuleButton({
  moduleId,
  title,
  backHref = "/admin/modules",
}: {
  moduleId: string;
  title: string;
  backHref?: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    setError(null);
    ref.current?.showModal();
  }

  function close() {
    if (pending) return;
    ref.current?.close();
  }

  async function confirm() {
    setError(null);
    setPending(true);
    const envelope = await deleteModuleAction({ id: moduleId }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), null);
    setPending(false);
    if (!ok) {
      const message =
        envelope?.data && !envelope.data.ok
          ? envelope.data.message
          : "The delete did not go through. Check your connection and try again.";
      setError(message);
      return;
    }
    ref.current?.close();
    router.push(backHref);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-danger"
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        Delete month
      </button>
      <dialog
        ref={ref}
        onClose={() => {
          if (!pending) ref.current?.close();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !pending) ref.current?.close();
        }}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-fg backdrop:bg-black/45"
      >
        <div className="p-5">
          <h2 className="text-[15px] font-semibold text-heading">Delete “{title}”?</h2>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
            The month and every material attached to it are removed for good, and its position becomes
            free. If assignments or scheduled classes still point at the month, the system will stop you
            and tell you what to move first.
          </p>
          <FieldError>{error}</FieldError>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={pending}
              className="press inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-4 text-[13px] font-semibold text-danger-contrast disabled:opacity-55"
            >
              {pending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              )}
              {pending ? "Deleting…" : "Delete the month"}
            </button>
            <button
              type="button"
              onClick={close}
              disabled={pending}
              className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
            >
              Keep it
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
