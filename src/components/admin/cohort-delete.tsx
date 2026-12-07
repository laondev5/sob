"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2 } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { deleteCohortAction } from "@/lib/actions/cohorts";
import { reportAction } from "@/lib/toast";

/**
 * The delete control, shown only on a cohort with nothing attached to it. Typed
 * confirmation rather than a checkbox because the failure it prevents is deleting the
 * wrong year — two cohorts a screen apart, both named "Cohort C…".
 */
export function CohortDelete({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const envelope = await deleteCohortAction({ id, confirmName: text }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), `Cohort “${name}” deleted.`);
    setPending(false);
    if (!ok) {
      setError(
        (envelope?.data && !envelope.data.ok && envelope.data.message) ||
          "The delete did not go through. Nothing was removed.",
      );
      return;
    }
    router.push("/admin/cohorts");
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-10 items-center gap-2 rounded-xl border border-danger/40 px-3.5 text-[13px] font-semibold text-danger no-underline hover:bg-danger-soft"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        Delete this cohort
      </button>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-2xl border border-danger/35 bg-danger-soft p-4">
      <p className="text-[13px] font-semibold text-heading">Delete “{name}”</p>
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">
        This removes the cohort and its published window. It cannot be undone from the screen — the dates
        would have to be typed in again. Marking it <strong>completed</strong> closes applications and keeps
        everything readable, and is usually what is wanted.
      </p>
      <div className="min-w-0">
        <Label htmlFor="cohort-delete-confirm">Type the name to confirm</Label>
        <Input
          id="cohort-delete-confirm"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={name}
          autoComplete="off"
          maxLength={120}
          className="max-w-[22rem]"
        />
      </div>
      {error ? (
        <Note tone="danger" icon={<Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          {error}
        </Note>
      ) : null}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={pending || text.trim().toLowerCase() !== name.trim().toLowerCase()}
          className="press inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-4 text-[13px] font-semibold text-white disabled:opacity-55"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Deleting…" : "Delete permanently"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setText("");
            setError(null);
          }}
          className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline"
        >
          Keep it
        </button>
      </div>
    </form>
  );
}
