"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, ShieldCheck, Trash2, Users } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { deleteCohortAction } from "@/lib/actions/cohorts";
import { reportAction } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Mode = "cohort_only" | "with_students";

/**
 * The delete control. Typed confirmation because the failure it prevents is
 * deleting the wrong year — two cohorts a screen apart, both named "Cohort C…".
 * When students are on the cohort the form asks what happens to them first;
 * keeping them is the preselected answer because it is the reversible one.
 */
export function CohortDelete({ id, name, students, purge }: { id: string; name: string; students: number; purge: string[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("cohort_only");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const studentWord = students === 1 ? "student" : "students";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const envelope = await deleteCohortAction({
      id,
      confirmName: text,
      ...(students > 0 ? { mode } : {}),
    }).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      students === 0
        ? `Cohort “${name}” deleted.`
        : mode === "with_students"
          ? `“${name}” and its ${students} ${studentWord} deleted.`
          : `“${name}” deleted; ${students} ${studentWord} kept and left unassigned.`,
    );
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
    <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-2xl border border-danger/35 bg-danger-soft p-4">
      <div>
        <p className="text-[13px] font-semibold text-heading">Delete “{name}”</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
          This removes the cohort and its published window for good — the dates would have to be typed in
          again.
          {purge.length > 0 ? (
            <>
              {" "}
              It also removes {purge.join(", ")} that belong to it, and any documents attached to its
              applications.
            </>
          ) : null}{" "}
          Marking it <strong>completed</strong> or archiving it keeps everything readable and is usually what
          is wanted.
        </p>
      </div>

      {students > 0 ? (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-[12px] font-bold uppercase tracking-[0.1em] text-heading">
            What happens to the {students} {studentWord} on it?
          </legend>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="What happens to the students">
            <label
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-xl border bg-surface p-3 transition-colors",
                mode === "cohort_only" ? "border-accent" : "border-border hover:border-accent/60",
              )}
            >
              <input
                type="radio"
                name="cohort-delete-mode"
                value="cohort_only"
                checked={mode === "cohort_only"}
                onChange={() => setMode("cohort_only")}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-heading">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  Keep them, unassigned
                </span>
                <span className="mt-1 block text-[11.5px] leading-relaxed text-muted-foreground">
                  Their accounts and registration numbers stay. Marks and attendance recorded against this
                  cohort are removed with it; they can be placed on another cohort afterwards.
                </span>
              </span>
            </label>
            <label
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-xl border bg-surface p-3 transition-colors",
                mode === "with_students" ? "border-danger" : "border-border hover:border-danger/60",
              )}
            >
              <input
                type="radio"
                name="cohort-delete-mode"
                value="with_students"
                checked={mode === "with_students"}
                onChange={() => setMode("with_students")}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--danger)]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-heading">
                  <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  Delete them too
                </span>
                <span className="mt-1 block text-[11.5px] leading-relaxed text-muted-foreground">
                  Removes their sign-in accounts, marks and notifications. Only possible while nobody on
                  the cohort holds a certificate.
                </span>
              </span>
            </label>
          </div>
        </fieldset>
      ) : null}

      <div className="min-w-0">
        <Label htmlFor="cohort-delete-confirm">Type the cohort name to confirm</Label>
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
          {pending
            ? "Deleting…"
            : students > 0 && mode === "with_students"
              ? `Delete cohort and ${students} ${studentWord}`
              : "Delete permanently"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setText("");
            setMode("cohort_only");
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
