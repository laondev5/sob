"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, ListChecks, LoaderCircle, Plus, Save, TriangleExclamationPoint } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Note } from "@/components/ui/empty";
import { replaceBankAction } from "@/lib/actions/assessments";
import { assessmentQuestionInput } from "@/lib/validation/academic";
import { reportAction } from "@/lib/toast";
import type { AssessmentQuestionDoc } from "@/lib/db/types";

/**
 * The answer bank. Rows are edited as text and validated per row against
 * `assessmentQuestionInput` before anything is sent, so a question with one option
 * or an out-of-range correct index is refused here rather than half-written to the
 * database. Saving replaces the whole bank — that is what `replaceQuestionBank()`
 * does — so the panel says so out loud and keeps the previous rows visible until it
 * succeeds.
 */

export type BankRow = {
  prompt: string;
  options: string[];
  answer: number;
  marks: number;
  hint: string;
};

const SEPARATOR = "␟"; // unit separator: never typed, never in prose

export function rowsFromDocs(docs: AssessmentQuestionDoc[]): BankRow[] {
  return docs.map((doc) => ({
    prompt: doc.prompt,
    options: doc.options,
    answer: doc.answer,
    marks: doc.marks,
    hint: doc.hint ?? "",
  }));
}

export function serialize(rows: BankRow[]) {
  return rows
    .map((row) => [row.prompt, ...row.options, String(row.answer + 1), String(row.marks), row.hint].join(SEPARATOR))
    .join("\n");
}

export function parseLines(text: string): { rows: BankRow[]; errors: Array<{ line: number; message: string }> } {
  const rows: BankRow[] = [];
  const errors: Array<{ line: number; message: string }> = [];
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    const cells = line.split(SEPARATOR).map((cell) => cell.trim());
    if (cells.length < 4) {
      errors.push({
        line: index + 1,
        message: "Needs: prompt, at least two options, correct option number, marks.",
      });
      return;
    }
    const marks = Number(cells[cells.length - 2]);
    const answer = Number(cells[cells.length - 3]);
    const row: BankRow = {
      prompt: cells[0] ?? "",
      options: cells.slice(1, cells.length - 3),
      answer: Number.isFinite(answer) ? answer - 1 : NaN,
      marks: Number.isFinite(marks) ? marks : NaN,
      hint: cells[cells.length - 1] ?? "",
    };
    const checked = assessmentQuestionInput.safeParse({
      prompt: row.prompt,
      options: row.options,
      answer: row.answer,
      marks: row.marks,
      hint: row.hint || undefined,
    });
    if (!checked.success) {
      errors.push({ line: index + 1, message: checked.error.issues[0]?.message ?? "That row is not valid." });
      return;
    }
    rows.push(row);
  });
  return { rows, errors };
}

export function QuestionBankEditor({
  assessmentId,
  initial,
  locked,
}: {
  assessmentId: string;
  initial: BankRow[];
  /** A paper students may be sitting right now: replacing its bank mid-sitting would invalidate attempts. */
  locked: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<BankRow[]>(initial.length ? initial : [blankRow()]);
  const [text, setText] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const bulk = text !== null ? useMemo(() => parseLines(text), [text]) : null;
  const totals = useMemo(
    () => ({ questions: rows.length, marks: rows.reduce((sum, row) => sum + (Number(row.marks) || 0), 0) }),
    [rows],
  );

  function update(index: number, patch: Partial<BankRow>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addOption(index: number) {
    setRows((prev) => prev.map((row, i) => (i === index && row.options.length < 8 ? { ...row, options: [...row.options, ""] } : row)));
  }

  function removeOption(index: number, at: number) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index || row.options.length <= 2) return row;
        const options = row.options.filter((_, j) => j !== at);
        const answer = row.answer > at ? row.answer - 1 : Math.min(row.answer, options.length - 1);
        return { ...row, options, answer };
      }),
    );
  }

  async function save(next: BankRow[]) {
    const invalid = next
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => !assessmentQuestionInput.safeParse({
        prompt: row.prompt,
        options: row.options,
        answer: row.answer,
        marks: row.marks,
        hint: row.hint || undefined,
      }).success);
    if (invalid.length) {
      const first = invalid[0]!;
      window.alert(
        `Question ${first.index + 1} is not ready: it needs a prompt of 4+ characters, at least two non-empty options, a correct option inside the list, and marks between 1 and 50.`,
      );
      return;
    }
    setPending(true);
    const ok = await reportAction(
      replaceBankAction({
        assessmentId,
        rows: next.map((row) => ({
          prompt: row.prompt.trim(),
          options: row.options.map((option) => option.trim()).filter(Boolean),
          answer: row.answer,
          marks: row.marks,
          hint: row.hint.trim() || undefined,
        })),
      }),
      (data) => `${data.count} question${data.count === 1 ? "" : "s"} saved to the bank`,
    );
    setPending(false);
    if (ok) {
      setSavedAt(Date.now());
      setText(null);
      router.refresh();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={totals.questions ? "success" : "warn"}>
          {totals.questions} question{totals.questions === 1 ? "" : "s"}
        </Badge>
        <Badge tone="neutral">{totals.marks} marks total</Badge>
        {savedAt ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-success">
            <CircleCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Saved
          </span>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setText(text === null ? serialize(rows) : null)}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] font-semibold text-heading hover:border-accent"
          >
            <ListChecks className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            {text === null ? "Bulk edit as text" : "Back to cards"}
          </button>
          <button
            type="button"
            onClick={() => setRows((prev) => [...prev, blankRow()])}
            disabled={locked || rows.length >= 200}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] font-semibold text-heading hover:border-accent disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Add question
          </button>
        </span>
      </div>

      {locked ? (
        <Note tone="warn" icon={<TriangleExclamationPoint className="h-4 w-4" strokeWidth={1.9} />}>
          This paper is open or already closed, and students have started attempts. Replacing the bank now leaves
          those attempts graded against questions they never saw. Archive this paper and create a fresh one instead.
        </Note>
      ) : null}

      {bulk ? (
        <div className="space-y-2.5">
          <label className="block text-[12px] font-semibold text-heading" htmlFor="bank-text">
            One question per line ·{" "}
            <code className="break-all rounded bg-surface-2 px-1.5 py-0.5 text-[11.5px] font-normal text-muted-foreground">
              prompt ␟ option A ␟ option B ␟ … ␟ correct number ␟ marks ␟ optional hint
            </code>
          </label>
          <textarea
            id="bank-text"
            value={text ?? ""}
            onChange={(event) => setText(event.target.value)}
            spellCheck={false}
            rows={Math.min(24, Math.max(8, (text ?? "").split("\n").length + 2))}
            className="w-full rounded-xl border border-border bg-surface p-3 font-mono text-[12.5px] leading-relaxed text-fg focus:border-accent focus:outline-none"
          />
          {bulk.errors.length > 0 ? (
            <div className="rounded-2xl border border-danger/35 bg-danger-soft p-3.5">
              <p className="flex items-center gap-2 text-[12.5px] font-semibold text-danger">
                <CircleX className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                {bulk.errors.length} line{bulk.errors.length === 1 ? "" : "s"} will not save
              </p>
              <ul className="mt-2 space-y-1 text-[12px] text-heading">
                {bulk.errors.slice(0, 8).map((error) => (
                  <li key={`${error.line}-${error.message}`} className="break-words">
                    Line {error.line}: {error.message}
                  </li>
                ))}
                {bulk.errors.length > 8 ? <li>…and {bulk.errors.length - 8} more.</li> : null}
              </ul>
            </div>
          ) : (
            <p className="text-[12px] text-muted-foreground">
              {bulk.rows.length} question{bulk.rows.length === 1 ? "" : "s"} read from the text above.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || bulk.rows.length === 0 || bulk.errors.length > 0}
              onClick={() => void save(bulk.rows)}
              className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-55"
            >
              {pending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              )}
              {pending ? "Replacing bank…" : "Replace the whole bank"}
            </button>
            <button
              type="button"
              onClick={() => {
                setRows(initial.length ? initial : [blankRow()]);
                setText(null);
              }}
              className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[13px] font-semibold text-heading hover:border-accent"
            >
              <CircleX className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Discard my edits
            </button>
          </div>
        </div>
      ) : (
        <ol className="space-y-3">
          {rows.map((row, index) => (
            <li key={index} className="rounded-2xl border border-border bg-surface-2 p-3.5 sm:p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-[12px] font-bold text-heading">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <textarea
                    value={row.prompt}
                    onChange={(event) => update(index, { prompt: event.target.value })}
                    placeholder="Question stem…"
                    rows={2}
                    maxLength={1200}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13.5px] text-fg focus:border-accent focus:outline-none"
                  />
                  <ul className="space-y-1.5">
                    {row.options.map((option, at) => (
                      <li key={at} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => update(index, { answer: at })}
                          aria-pressed={row.answer === at}
                          aria-label={`Mark option ${String.fromCharCode(65 + at)} as correct`}
                          className={
                            row.answer === at
                              ? "press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-[11.5px] font-bold text-accent-contrast"
                              : "press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-[11.5px] font-bold text-muted-foreground hover:border-accent"
                          }
                        >
                          {String.fromCharCode(65 + at)}
                        </button>
                        <input
                          value={option}
                          onChange={(event) =>
                            update(index, {
                              options: row.options.map((prev, j) => (j === at ? event.target.value : prev)),
                            })
                          }
                          maxLength={400}
                          placeholder={`Option ${String.fromCharCode(65 + at)}`}
                          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg focus:border-accent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removeOption(index, at)}
                          disabled={row.options.length <= 2}
                          aria-label={`Remove option ${String.fromCharCode(65 + at)}`}
                          className="press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-danger disabled:opacity-35"
                        >
                          <CircleX className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => addOption(index)}
                      disabled={row.options.length >= 8}
                      className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading hover:border-accent disabled:opacity-45"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      Option
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                      Marks
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={row.marks}
                        onChange={(event) => update(index, { marks: Number(event.target.value) })}
                        className="h-8 w-16 rounded-lg border border-border bg-surface px-2 text-[12.5px] text-fg focus:border-accent focus:outline-none"
                      />
                    </label>
                    <input
                      value={row.hint}
                      onChange={(event) => update(index, { hint: event.target.value })}
                      maxLength={600}
                      placeholder="Optional explanation shown after release"
                      className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-[12.5px] text-fg focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, j) => j !== index))}
                      disabled={rows.length === 1}
                      className="press inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold text-muted-foreground hover:text-danger disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {text === null ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={pending || locked}
            onClick={() => void save(rows)}
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
          >
            {pending ? (
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            )}
            {pending ? "Replacing bank…" : "Save the bank"}
          </button>
          <p className="max-w-[46ch] text-[11.5px] leading-snug text-muted-foreground">
            Saving writes every row above as this paper&rsquo;s bank, in order. Questions you removed are deleted.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function blankRow(): BankRow {
  return { prompt: "", options: ["", ""], answer: 0, marks: 1, hint: "" };
}
