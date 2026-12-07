"use client";

import { emptySeed, type AssessmentSeed } from "@/lib/assessment-draft";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, Plus, Save, SquarePen, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { saveAssessmentAction } from "@/lib/actions/assessments";
import { assessmentSchema } from "@/lib/validation/academic";
import { reportAction } from "@/lib/toast";
import type { AssessmentDoc } from "@/lib/db/types";

/**
 * Create/edit sheet for a paper. Deliberately a plain dialog rather than a wizard:
 * it is one screen of eight fields that a facilitator fills in once, and a wizard
 * would hide the date ordering that the schema refines on.
 *
 * Validation runs against the shared `assessmentSchema`, so the message the form
 * shows for "the paper must close after it opens" is the same sentence the server
 * action returns when someone posts it anyway.
 */

const KINDS: Array<{ value: AssessmentDoc["kind"]; label: string }> = [
  { value: "quarter_1", label: "First assessment (20%)" },
  { value: "quarter_2", label: "Second assessment (20%)" },
  { value: "final", label: "Final exam (40%)" },
];

const STATUSES: Array<{ value: AssessmentDoc["status"]; label: string; note: string }> = [
  { value: "draft", label: "Draft", note: "Invisible to students" },
  { value: "scheduled", label: "Scheduled", note: "Listed, cannot be opened yet" },
  { value: "open", label: "Open", note: "Students may start" },
  { value: "closed", label: "Closed", note: "No further attempts" },
  { value: "archived", label: "Archived", note: "Hidden everywhere" },
];

export function AssessmentSheet({
  seed,
  open,
  onClose,
}: {
  seed: AssessmentSeed | null;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<AssessmentSeed | null>(seed);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValues(seed);
      setErrors({});
      setDone(null);
    }
  }, [open, seed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const marks = useMemo(() => {
    if (!values) return null;
    return {
      windowHours: Math.round((hoursBetween(values.openAt, values.closeAt)) * 10) / 10,
      resultsAfterDays: Math.round(hoursBetween(values.closeAt, values.publishResultsAt) / 24),
    };
  }, [values]);

  if (!open || !values) return null;

  const isEdit = Boolean(values.id);

  function set<K extends keyof AssessmentSeed>(key: K, value: AssessmentSeed[K]) {
    setValues((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    const parsed = assessmentSchema.safeParse(values);
    if (!parsed.success) {
      const flat: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".") || "form";
        if (!flat[key]) flat[key] = issue.message;
      }
      setErrors(flat);
      return;
    }
    setPending(true);
    const ok = await reportAction(
      saveAssessmentAction(parsed.data),
      isEdit ? "Paper updated" : "Paper created — add its questions next",
    );
    setPending(false);
    if (ok) {
      if (isEdit) {
        onClose();
        router.refresh();
      } else {
        setDone("The paper is saved as a draft. Add its question bank before you open it to students.");
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgb(7_35_25/0.5)] p-0 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit paper" : "New paper"}
        tabIndex={-1}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[24px] border border-border bg-surface p-5 shadow-panel outline-none sm:rounded-[24px] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">{isEdit ? "Edit paper" : "New paper"}</p>
            <h2 className="mt-1.5 text-[1.25rem] leading-tight">
              {values.title.trim() || (isEdit ? "Untitled paper" : "Untitled paper")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:border-accent hover:text-heading"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {done ? (
          <div className="mt-4 rounded-2xl border border-success/35 bg-success-soft p-4">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-success">
              <CircleCheck className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              Saved
            </p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-heading">{done}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => router.push("/admin/assessments")}
                className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-3.5 text-[13px] font-semibold text-accent-contrast"
              >
                See the papers
              </button>
              <button
                type="button"
                onClick={() => setDone(null)}
                className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading hover:border-accent"
              >
                <SquarePen className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Keep editing
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <div>
              <Label htmlFor="a-title">Title</Label>
              <Input
                id="a-title"
                value={values.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder="Quarter 1 assessment — Taxonomy & systematics"
                maxLength={140}
                autoComplete="off"
              />
              <FieldError>{errors.title}</FieldError>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="a-kind">Counts toward</Label>
                <select
                  id="a-kind"
                  value={values.kind}
                  onChange={(e) => set("kind", e.target.value as AssessmentDoc["kind"])}
                  className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-[14px] text-fg focus:border-accent focus:outline-none"
                >
                  {KINDS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Two students sitting two papers of the same kind overwrite each other in the record.
                </p>
              </div>
              <div>
                <Label htmlFor="a-status">Visibility</Label>
                <select
                  id="a-status"
                  value={values.status}
                  onChange={(e) => set("status", e.target.value as AssessmentDoc["status"])}
                  className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-[14px] text-fg focus:border-accent focus:outline-none"
                >
                  {STATUSES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} — {option.note}
                    </option>
                  ))}
                </select>
                <FieldError>{errors.status}</FieldError>
              </div>
            </div>

            <div>
              <Label htmlFor="a-instructions">Instructions shown on the paper</Label>
              <Textarea
                id="a-instructions"
                rows={3}
                value={values.instructions}
                onChange={(e) => set("instructions", e.target.value)}
                placeholder="Answer every question. The paper closes by itself when the clock runs out."
                maxLength={4000}
              />
              <p className="mt-1 text-[11.5px] text-muted-foreground">{values.instructions.length}/4000</p>
              <FieldError>{errors.instructions}</FieldError>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="a-open">Opens</Label>
                <Input
                  id="a-open"
                  type="datetime-local"
                  value={values.openAt}
                  onChange={(e) => set("openAt", e.target.value)}
                />
                <FieldError>{errors.openAt}</FieldError>
              </div>
              <div>
                <Label htmlFor="a-close">Closes</Label>
                <Input
                  id="a-close"
                  type="datetime-local"
                  value={values.closeAt}
                  onChange={(e) => set("closeAt", e.target.value)}
                />
                <FieldError>{errors.closeAt}</FieldError>
              </div>
              <div>
                <Label htmlFor="a-duration">Time allowed (minutes)</Label>
                <Input
                  id="a-duration"
                  type="number"
                  min={10}
                  max={300}
                  value={values.durationMinutes}
                  onChange={(e) => set("durationMinutes", Number(e.target.value))}
                />
                <FieldError>{errors.durationMinutes}</FieldError>
              </div>
              <div>
                <Label htmlFor="a-pass">Pass mark (%)</Label>
                <Input
                  id="a-pass"
                  type="number"
                  min={1}
                  max={100}
                  value={values.passMark}
                  onChange={(e) => set("passMark", Number(e.target.value))}
                />
                <FieldError>{errors.passMark}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="a-publish">Marks released to students on</Label>
                <Input
                  id="a-publish"
                  type="datetime-local"
                  value={values.publishResultsAt}
                  onChange={(e) => set("publishResultsAt", e.target.value)}
                />
                <FieldError>{errors.publishResultsAt}</FieldError>
              </div>
            </div>

            {marks && Number.isFinite(marks.windowHours) ? (
              <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                Window is{" "}
                <strong className="text-heading">
                  {marks.windowHours} hour{marks.windowHours === 1 ? "" : "s"}
                </strong>{" "}
                wide, the clock stops a student after{" "}
                <strong className="text-heading">{values.durationMinutes} minutes</strong>, and marks appear in
                their portal <strong className="text-heading">{Math.max(0, marks.resultsAfterDays)} days</strong>{" "}
                after it closes.
              </p>
            ) : null}

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-surface-2 px-3.5 py-3">
              <input
                type="checkbox"
                checked={values.shuffle}
                onChange={(e) => set("shuffle", e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--accent)]"
              />
              <span className="min-w-0 text-[12.5px] leading-snug text-fg">
                Shuffle questions per student
                <span className="mt-0.5 block text-[11.5px] text-muted-foreground">
                  Each person gets a stable order of their own — reloading keeps it, so a neighbour cannot read
                  &ldquo;question 7&rdquo; across to them.
                </span>
              </span>
            </label>

            {errors.form ? (
              <p className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium text-danger">
                {errors.form}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={pending}
                className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
              >
                {pending ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                )}
                {pending ? "Saving…" : isEdit ? "Save changes" : "Create paper"}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={pending}
                className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading hover:border-accent disabled:opacity-55"
              >
                <X className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                Discard
              </button>
              <Badge tone="neutral">Every change is audited</Badge>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function hoursBetween(from: string, to: string) {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  return (b - a) / 3_600_000;
}

/** Toolbar button that opens the sheet — kept here so the page stays a Server Component. */
export function NewAssessmentButton({ cohortId }: { cohortId: string | null }) {
  const [open, setOpen] = useState(false);
  if (!cohortId) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-3.5 text-[13px] font-semibold text-accent-contrast"
      >
        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        New paper
      </button>
      <AssessmentSheet seed={emptySeed(cohortId)} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Takes the plain-string seed, not the document: a Server Component may not pass an ObjectId or Date here. */
export function EditAssessmentButton({ seed }: { seed: AssessmentSeed }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
      >
        <SquarePen className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        Edit
      </button>
      <AssessmentSheet seed={seed} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

