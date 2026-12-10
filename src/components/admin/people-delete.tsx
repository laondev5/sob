"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2 } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { deleteApplicationAction, deleteStudentAction, cancelInvitationAction } from "@/lib/actions/admin-people";
import { reportAction } from "@/lib/toast";

/**
 * Deleting is the one operation that cannot be undone from the screen, so it is
 * typed rather than clicked: the reference number or the full name. Both actions
 * are super-admin only and refuse a record that an existing certificate or
 * student depends on — the server enforces it, the copy here only explains it.
 */

type Kind = "application" | "student";

export function PersonDelete({
  kind,
  entityId,
  confirmWord,
  title,
  consequence,
  redirectTo,
}: {
  kind: Kind;
  entityId: string;
  confirmWord: string;
  title: string;
  consequence: string;
  redirectTo: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const message = `“${title}” was deleted.`;
    let ok = false;
    let failure: string | null = null;
    if (kind === "application") {
      const envelope = await deleteApplicationAction({ id: entityId, confirmRef: text }).catch(() => null);
      ok = await reportAction(Promise.resolve(envelope), message);
      failure = envelope?.data && !envelope.data.ok ? envelope.data.message : null;
    } else {
      const envelope = await deleteStudentAction({ userId: entityId, confirmName: text }).catch(() => null);
      ok = await reportAction(Promise.resolve(envelope), message);
      failure = envelope?.data && !envelope.data.ok ? envelope.data.message : null;
    }
    setPending(false);
    if (!ok) {
      setError(failure || "The delete did not go through. Nothing was removed.");
      return;
    }
    router.push(redirectTo);
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-10 items-center gap-2 rounded-xl border border-danger/40 px-3.5 text-[13px] font-semibold text-danger hover:bg-danger-soft"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        {kind === "application" ? "Delete this application" : "Delete this student"}
      </button>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-2xl border border-danger/35 bg-danger-soft p-4">
      <p className="text-[13px] font-semibold text-heading">Delete “{title}”</p>
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">{consequence}</p>
      <div className="min-w-0">
        <Label htmlFor={`${kind}-delete-confirm`}>
          Type {kind === "application" ? "the reference" : "the full name"} to confirm
        </Label>
        <Input
          id={`${kind}-delete-confirm`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={confirmWord}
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
          disabled={pending || text.trim().toLowerCase() !== confirmWord.trim().toLowerCase()}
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
          className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading"
        >
          Keep it
        </button>
      </div>
    </form>
  );
}

/**
 * A pending invitation is not a person yet: nothing was enrolled and nothing was
 * marked. Two deliberate clicks, no typed confirmation — but the emailed link
 * stops working, so it is not a one-click dismissal either.
 */
export function InvitationCancel({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setError(null);
    setPending(true);
    const envelope = await cancelInvitationAction({ id }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), `Invitation for ${name} cancelled.`);
    setPending(false);
    if (!ok) {
      setError(
        (envelope?.data && !envelope.data.ok && envelope.data.message) ||
          "The invitation was not cancelled. Nothing was changed.",
      );
      return;
    }
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press mt-2 inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-muted-foreground hover:border-danger hover:text-danger"
      >
        Cancel invitation
      </button>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void cancel()}
        disabled={pending}
        className="press inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-2.5 text-[12px] font-semibold text-white disabled:opacity-55"
      >
        {pending ? (
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        )}
        {pending ? "Cancelling…" : "Yes, cancel it"}
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setError(null);
        }}
        className="press inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading"
      >
        Keep it
      </button>
      {error ? <p className="w-full text-[12px] text-danger">{error}</p> : null}
    </div>
  );
}
