"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, Pencil } from "lucide-react";
import { z } from "zod";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { gradeSubmissionAction } from "@/lib/actions/marking";
import { reportAction } from "@/lib/toast";

/** Client mirror of `gradeSchema` in `src/lib/validation/academic.ts`. The server
 * re-validates and caps the mark against the assignment total; this only stops a
 * pointless round trip. */
const formSchema = z.object({
  submissionId: z.string().regex(/^[a-f0-9]{24}$/i, "Not a valid record id"),
  mark: z.coerce.number({ message: "Enter the mark as a number." }).min(0, "A mark cannot be negative."),
  feedback: z.string().trim().max(4000, "Feedback is longer than 4,000 characters."),
});

const MAX_FEEDBACK = 4000;

type Props = {
  /** Plain serialised ids — never an ObjectId or a Date across this boundary. */
  submissionId: string;
  studentLabel: string;
  marks: number;
  initialMark: number | null;
  initialFeedback: string | null;
  /** True while the row still holds a mark that resubmitting would clear. */
  alreadyGraded: boolean;
};

/**
 * One student's mark sheet, inline in the roster. There is no optimistic update:
 * the badge beside the name only changes once the server has accepted the mark,
 * so a refused write can never look like a returned paper. Saving twice writes
 * the same value and notifies the student once, because the dedupe key is built
 * from the mark and the feedback rather than from the clock.
 */
export function GradingRow({
  submissionId,
  studentLabel,
  marks,
  initialMark,
  initialFeedback,
  alreadyGraded,
}: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState(initialMark === null ? "" : String(initialMark));
  const [feedback, setFeedback] = useState(initialFeedback ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function cancel() {
    setOpen(false);
    setMark(initialMark === null ? "" : String(initialMark));
    setFeedback(initialFeedback ?? "");
    setError(null);
  }

  async function save() {
    if (pending) return;
    const parsed = formSchema.safeParse({
      submissionId,
      mark: mark.trim(),
      feedback: feedback.trim(),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the mark before saving.");
      return;
    }
    if (parsed.data.mark > marks) {
      setError(`This assignment is worth ${marks} marks. Enter ${marks} or fewer.`);
      return;
    }
    setError(null);
    setPending(true);
    const ok = await reportAction(
      gradeSubmissionAction({
        submissionId,
        mark: parsed.data.mark,
        feedback: parsed.data.feedback,
      }),
      (data) => `${studentLabel} marked ${data.mark}/${marks} (${data.percent}%).`,
    );
    setPending(false);
    if (ok) {
      setOpen(false);
      router.refresh();
    } else {
      setError("The mark was not saved. Fix what the message says and press Save again.");
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
      >
        <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        {initialMark === null ? "Mark" : "Amend mark"}
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-border bg-surface-2 p-3.5">
      <fieldset disabled={pending} className="space-y-3">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={`mark-${submissionId}`}>Mark</Label>
            <span className="text-[11.5px] tabular-nums text-muted-foreground">out of {marks}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              id={`mark-${submissionId}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={marks}
              step={1}
              value={mark}
              onChange={(event) => setMark(event.target.value)}
              placeholder="0"
              className="h-11 w-28 min-w-0 rounded-xl border border-border bg-surface px-3 text-[14px] font-semibold tabular-nums text-heading transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-60"
            />
            <div className="flex flex-wrap gap-1.5">
              {[0.5, 0.75, 1].map((factor) => (
                <button
                  key={factor}
                  type="button"
                  onClick={() => setMark(String(Math.round(marks * factor)))}
                  className="press inline-flex h-9 items-center rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-muted-foreground transition-colors hover:border-accent hover:text-heading"
                >
                  {Math.round(marks * factor)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={`feedback-${submissionId}`}>Feedback to the student</Label>
            <span className="text-[11.5px] tabular-nums text-muted-foreground">
              {feedback.trim().length}/{MAX_FEEDBACK.toLocaleString()}
            </span>
          </div>
          <Textarea
            id={`feedback-${submissionId}`}
            rows={4}
            value={feedback}
            onChange={(event) => setFeedback(event.target.value.slice(0, MAX_FEEDBACK + 1))}
            placeholder="What was strong, and the one thing to fix next time. Sent with the mark."
            maxLength={MAX_FEEDBACK}
          />
        </div>

        <FieldError>{error}</FieldError>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void save()}
            disabled={pending}
            className="press inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-55"
          >
            {pending ? (
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <CircleCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            )}
            {pending ? "Saving…" : initialMark === null ? "Save and return" : "Save the change"}
          </button>
          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
          >
            Cancel
          </button>
          <p className="min-w-0 basis-full text-[11.5px] leading-relaxed text-muted-foreground">
            {alreadyGraded
              ? "Already returned — saving overwrites the mark and sends one fresh notice, never two."
              : "Saving returns the mark to the student immediately through their portal and email."}
          </p>
        </div>
      </fieldset>
    </div>
  );
}
