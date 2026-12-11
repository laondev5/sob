"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, LoaderCircle } from "lucide-react";
import { Note } from "@/components/ui/empty";
import { archiveCohortAction } from "@/lib/actions/cohorts";
import { reportAction } from "@/lib/toast";

/**
 * Archive / restore, the reversible alternative to deleting a cohort that has history.
 * Two steps for both directions because each changes what the public sees: archiving a
 * live cohort closes /apply if it was the one the form reads, and restoring puts it back
 * in that race. The server refuses neither — it is an admin's deliberate act — but it
 * should not happen on a mis-click either.
 */
export function CohortArchive({
  id,
  name,
  archived,
  variant = "card",
}: {
  id: string;
  name: string;
  archived: boolean;
  /** `row` is the compact list control; `card` is the full-width detail-page button. */
  variant?: "row" | "card";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const compact = variant === "row";
  const next = !archived;

  async function run() {
    setError(null);
    setPending(true);
    const envelope = await archiveCohortAction({ id, archived: next }).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      next ? `Cohort “${name}” archived. Every record stays.` : `Cohort “${name}” restored.`,
    );
    setPending(false);
    if (!ok) {
      setError(
        (envelope?.data && !envelope.data.ok && envelope.data.message) ||
          (next ? "The archive did not go through." : "The restore did not go through."),
      );
      return;
    }
    setOpen(false);
    router.refresh();
  }

  const trigger = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className={
        compact
          ? "press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading no-underline hover:border-accent"
          : "press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading no-underline hover:border-accent"
      }
    >
      {archived ? (
        <ArchiveRestore className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} strokeWidth={1.9} aria-hidden="true" />
      ) : (
        <Archive className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} strokeWidth={1.9} aria-hidden="true" />
      )}
      {archived ? "Restore" : "Archive"}
    </button>
  );

  if (!open) return trigger;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void run();
      }}
      className={`space-y-3 rounded-2xl border border-border bg-surface-2 ${compact ? "p-3" : "p-4"}`}
    >
      <p className="text-[12.5px] font-semibold text-heading">
        {next ? `Archive “${name}”?` : `Restore “${name}” to the active list?`}
      </p>
      <p className="text-[12px] leading-relaxed text-muted-foreground">
        {next ? (
          <>
            It leaves the programme page, the cohorts list and every picker, and if it is the cohort{" "}
            <code className="font-mono">/apply</code> reads, the public form closes. Students, applications,
            marks and certificates stay readable and untouched, and you can restore it from this page.
          </>
        ) : (
          <>
            Its status was kept while it was archived. If it is the newest cohort with status{" "}
            <strong>open</strong> or <strong>active</strong>, <code className="font-mono">/apply</code> reads
            it again on the dates it carries.
          </>
        )}
      </p>
      {error ? (
        <Note tone="danger" icon={<Archive className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          {error}
        </Note>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className={`press inline-flex items-center gap-2 rounded-xl bg-accent font-semibold text-accent-contrast disabled:opacity-55 ${
            compact ? "h-8 px-3 text-[12px]" : "h-10 px-4 text-[13px]"
          }`}
        >
          {pending ? (
            <LoaderCircle className={compact ? "h-3.5 w-3.5 animate-spin" : "h-4 w-4 animate-spin"} strokeWidth={2} aria-hidden="true" />
          ) : archived ? (
            <ArchiveRestore className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} strokeWidth={1.9} aria-hidden="true" />
          ) : (
            <Archive className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Working…" : next ? "Archive cohort" : "Restore cohort"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className={`press inline-flex items-center rounded-xl border border-border bg-surface font-semibold text-heading ${
            compact ? "h-8 px-3 text-[12px]" : "h-10 px-4 text-[13px]"
          }`}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
