"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CloudOff, LoaderCircle, Send } from "lucide-react";
import { saveExamAnswersAction, submitExamAction } from "@/lib/actions/portal";
import { reportAction } from "@/lib/toast";

export type ExamQuestion = {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  marks: number;
};

export type ExamDraftAnswer = { questionId: string; option: number };

type SaveState = "idle" | "saving" | "saved" | "offline";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function useNow(deadline: number) {
  const [remaining, setRemaining] = useState(() => Math.max(0, deadline - Date.now()));
  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, deadline - Date.now()));
    tick();
    const every = window.setInterval(tick, 1000);
    // A backgrounded tab throttles intervals to a minute, so the wall clock is
    // re-read whenever the student comes back rather than trusting the count.
    const onShow = () => tick();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [deadline]);
  return remaining;
}

function clock(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * The exam surface. Three things are non-negotiable here: answers leave the
 * browser as soon as they are chosen, the countdown is read from the real clock
 * rather than a counter that a throttled tab would lose, and the last write before
 * a disconnect is kept locally so a dropped connection cannot cost marks.
 */
export function ExamRunner({
  attemptId,
  assessmentId,
  title,
  instructions,
  questions,
  initialAnswers,
  expiresAtMs,
  passMark,
}: {
  attemptId: string;
  assessmentId: string;
  title: string;
  instructions: string;
  questions: ExamQuestion[];
  initialAnswers: ExamDraftAnswer[];
  expiresAtMs: number;
  passMark: number;
}) {
  const router = useRouter();
  const draftKey = `sob.exam.${attemptId}.v1`;
  const [answers, setAnswers] = useState<Record<string, number>>(() => {
    const fromServer: Record<string, number> = {};
    for (const row of initialAnswers) fromServer[row.questionId] = row.option;
    return fromServer;
  });
  const [save, setSave] = useState<SaveState>("idle");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const dirty = useRef(false);
  const timer = useRef<number | null>(null);
  const remaining = useNow(expiresAtMs);
  const ordered = useMemo(() => questions.map((q) => q.id), [questions]);

  // Local draft first, but only to fill what the server does not have: the server
  // is the record, and a stale tab must not overwrite a newer one.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return;
      const local = JSON.parse(raw) as { answers?: ExamDraftAnswer[] };
      const incoming = local.answers ?? [];
      setAnswers((current) => {
        if (Object.keys(current).length >= incoming.length) return current;
        const next: Record<string, number> = {};
        for (const row of incoming) next[row.questionId] = row.option;
        return next;
      });
    } catch {
      /* a corrupt draft is worthless, not an error worth showing */
    }
  }, [draftKey]);

  const persist = useCallback(
    (next: Record<string, number>) => {
      try {
        const rows: ExamDraftAnswer[] = ordered
          .filter((id) => next[id] != null)
          .map((id) => ({ questionId: id, option: next[id]! }));
        window.localStorage.setItem(draftKey, JSON.stringify({ answers: rows, savedAt: new Date().toISOString() }));
      } catch {
        /* private mode or a full quota — the server copy is what matters */
      }
    },
    [draftKey, ordered],
  );

  const flush = useCallback(async () => {
    const rows: ExamDraftAnswer[] = ordered
      .filter((id) => answers[id] != null)
      .map((id) => ({ questionId: id, option: answers[id]! }));
    if (!rows.length && !dirty.current) return;
    dirty.current = false;
    setSave("saving");
    try {
      const envelope = await saveExamAnswersAction({ attemptId, answers: rows });
      setSave(envelope?.data?.ok ? "saved" : envelope ? "saved" : "offline");
    } catch {
      dirty.current = true;
      setSave("offline");
    }
  }, [answers, attemptId, ordered]);

  // Debounced write after each choice, plus a flush when the tab is hidden, so a
  // phone that locks mid-paper has the last answer on the server.
  useEffect(() => {
    if (!dirty.current) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 900);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [answers, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && dirty.current) void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  useEffect(() => {
    if (remaining > 0 || busy) return;
    if (!answeredCount(answers, ordered)) return;
    void send(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  const total = questions.length;
  const done = answeredCount(answers, ordered);

  function choose(questionId: string, option: number) {
    if (busy) return;
    setAnswers((current) => {
      const next = { ...current, [questionId]: option };
      persist(next);
      return next;
    });
    dirty.current = true;
    setSave("saving");
  }

  async function send(auto = false) {
    if (busy) return;
    setBusy(true);
    const rows: ExamDraftAnswer[] = ordered
      .filter((id) => answers[id] != null)
      .map((id) => ({ questionId: id, option: answers[id]! }));
    const ok = await reportAction(
      submitExamAction({ attemptId, answers: rows, auto }),
      (data) =>
        data.replay
          ? "This paper was already handed in."
          : `Handed in · ${data.percent}% of ${data.maxMarks} marks`,
    );
    setBusy(false);
    setConfirming(false);
    if (!ok) return;
    try {
      window.localStorage.removeItem(draftKey);
    } catch {
      /* nothing to clean up */
    }
    router.push(`/portal/assessments/${assessmentId}?done=1`);
    router.refresh();
  }

  const urgent = remaining < 5 * 60_000;

  return (
    <div className="space-y-4">
      <div className="sticky top-2 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-panel backdrop-blur">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-heading">{title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-muted-foreground">
            <span>
              {done} of {total} answered
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              {save === "saving" ? (
                <>
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                  Saving
                </>
              ) : save === "offline" ? (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-warning" strokeWidth={2} aria-hidden="true" />
                  Kept on this device — retrying
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5 text-success" strokeWidth={2.4} aria-hidden="true" />
                  Saved to the server
                </>
              )}
            </span>
          </p>
        </div>
        <div
          className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 font-display text-[17px] font-semibold tabular-nums ${
            urgent ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-strong"
          }`}
          role="timer"
          aria-live={urgent ? "assertive" : "off"}
        >
          {clock(remaining)}
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] opacity-70">left</span>
        </div>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={busy || done === 0}
          className="press inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-50"
        >
          {busy ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
          Submit paper
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ordered.map((id, index) => {
          const answered = answers[id] != null;
          return (
            <a
              key={id}
              href={`#q-${id}`}
              className={`press inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors ${
                answered
                  ? "border-transparent bg-success-soft text-success"
                  : "border-border bg-surface text-muted-foreground hover:border-accent"
              }`}
            >
              {index + 1}
              {answered && <Check className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />}
            </a>
          );
        })}
      </div>

      {instructions && (
        <p className="whitespace-pre-line break-words rounded-2xl border border-border bg-surface-2 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
          {instructions}
        </p>
      )}

      <ol className="space-y-4">
        {questions.map((question, index) => {
          const chosen = answers[question.id];
          return (
            <li key={question.id} id={`q-${question.id}`} className="scroll-mt-24">
              <div className="lift rounded-2xl border border-border bg-surface p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    Question {index + 1} of {total}
                  </p>
                  <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-bold text-accent-strong">
                    {question.marks} {question.marks === 1 ? "mark" : "marks"}
                  </span>
                </div>
                <p className="mt-2 text-[14px] font-semibold leading-relaxed break-words text-heading">
                  {question.prompt}
                </p>
                <div className="mt-3 grid gap-2" role="radiogroup" aria-label={`Question ${index + 1}`}>
                  {question.options.map((option, position) => {
                    const on = chosen === position;
                    return (
                      <button
                        key={`${question.id}-${position}`}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => choose(question.id, position)}
                        className={`press flex min-h-11 items-start gap-3 rounded-xl border px-3 py-2.5 text-left text-[13px] leading-relaxed transition-colors ${
                          on
                            ? "border-accent bg-accent-soft text-heading"
                            : "border-border bg-surface-2 text-muted-foreground hover:border-accent hover:text-heading"
                        }`}
                      >
                        <span
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
                            on ? "bg-accent text-accent-contrast" : "bg-surface text-muted-foreground"
                          }`}
                          aria-hidden="true"
                        >
                          {LETTERS[position]}
                        </span>
                        <span className="min-w-0 break-words">{option}</span>
                      </button>
                    );
                  })}
                </div>
                {chosen == null && (
                  <p className="mt-2 text-[11.5px] text-muted-foreground">
                    Nothing chosen yet — an unanswered question scores zero.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-[12.5px] text-muted-foreground">
        <span>
          {done === total
            ? "Every question has an answer. Check the ones you flagged and submit."
            : `${total - done} question${total - done === 1 ? "" : "s"} still blank.`}
        </span>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={busy || done === 0}
          className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-50"
        >
          Submit paper
        </button>
      </div>

      {confirming && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-confirm"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 sm:items-center"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirming(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-panel">
            <h2 id="exam-confirm" className="font-display text-[1.15rem]">
              Hand this paper in?
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              You have answered <b className="text-heading">{done} of {total}</b> questions
              {done < total ? `, and ${total - done} will be marked as blank` : ""}. Once submitted you
              cannot change your answers, and the paper cannot be re-opened. The pass mark is {passMark}%.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                autoFocus
                onClick={() => void send(false)}
                disabled={busy}
                className="press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-60"
              >
                {busy && <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />}
                {busy ? "Submitting…" : "Yes, submit"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={busy}
                className="press inline-flex h-11 items-center justify-center rounded-xl border border-border px-4 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-60"
              >
                Keep working
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function answeredCount(answers: Record<string, number>, ordered: string[]) {
  return ordered.filter((id) => answers[id] != null).length;
}
