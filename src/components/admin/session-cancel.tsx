"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleX, LoaderCircle } from "lucide-react";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { cancelSessionAction } from "@/lib/actions/timetable";
import { reportAction } from "@/lib/toast";

/**
 * Cancelling a class is the one row action with a fan-out: every active
 * enrollee is notified in-app and by email. So it gets a real confirmation with
 * an optional reason that rides along in the message and the audit row — never
 * a bare button on the list. Built on `<dialog>` like the news editor's
 * confirm: it traps focus and closes on Escape without a dependency.
 */
export function CancelSessionButton({ sessionId, title }: { sessionId: string; title: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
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
    const trimmed = reason.trim();
    if (trimmed.length > 400) {
      setError("Keep the reason under 400 characters — students read it verbatim.");
      return;
    }
    setError(null);
    setPending(true);
    const ok = await reportAction(
      cancelSessionAction({ sessionId, reason: trimmed || undefined }),
      `“${title}” is cancelled and the cohort has been told.`,
    );
    setPending(false);
    if (!ok) {
      setError("The cancellation did not go through. Nobody was notified — try again.");
      return;
    }
    ref.current?.close();
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-danger"
      >
        <CircleX className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        Cancel class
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
          <h2 className="text-[15px] font-semibold text-heading">Cancel “{title}”?</h2>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
            Every active student on this cohort is notified in-app and by email, and the class stops
            appearing on their calendar reminders. The record stays on the timetable as cancelled.
          </p>

          <div className="mt-3.5">
            <Label htmlFor={`cancel-reason-${sessionId}`}>Reason for the cohort (optional)</Label>
            <Textarea
              id={`cancel-reason-${sessionId}`}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. The facilitator is travelling; a new date will be posted this week."
              maxLength={400}
              disabled={pending}
              className="min-h-20"
            />
          </div>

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
              ) : null}
              {pending ? "Cancelling…" : "Cancel the class"}
            </button>
            <button
              type="button"
              onClick={close}
              disabled={pending}
              className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
            >
              Keep it scheduled
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
