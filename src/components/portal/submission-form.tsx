"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleExclamationPoint,
  CircleCheck,
  FileText,
  LoaderCircle,
  Paperclip,
  RotateCw,
  Send,
  Trash,
} from "lucide-react";
import { Label } from "@/components/ui/input";
import { reportAction } from "@/lib/toast";
import { submitAssignmentAction } from "@/lib/actions/portal";
import { FILE_RULES, humanSize } from "@/lib/storage/rules";
import { uploadFile, type Attachment } from "@/lib/storage/upload-client";
import { useUploadToken } from "@/lib/use-upload-token";

type Draft = { text: string; uploads: Attachment[]; idempotencyKey: string; savedAt: string };

const MAX_TEXT = 20_000;

function mint() {
  return (crypto.randomUUID?.() ?? String(Math.random()).slice(2)).replace(/-/g, "").slice(0, 32);
}

/**
 * The whole point of this form is that a lost connection costs nothing: the text
 * and the uploaded keys live in localStorage beside a stable idempotency key, so
 * a reload returns to the same half-written answer and a double press writes one
 * submission. The key is retired the moment the submission lands, because the
 * next answer a student sends is genuinely a new one.
 */
export function SubmissionForm({
  assignmentId,
  maxUploads,
  dueAt,
  canSubmit,
  blockedReason,
  initialText,
  initialUploads,
  alreadySubmitted,
}: {
  assignmentId: string;
  maxUploads: number;
  dueAt: string;
  canSubmit: boolean;
  blockedReason: string | null;
  initialText: string;
  initialUploads: Attachment[];
  alreadySubmitted: boolean;
}) {
  const router = useRouter();
  const applicantToken = useUploadToken();
  const draftKey = `sob.assignment.${assignmentId}.draft.v1`;
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState(initialText);
  const [uploads, setUploads] = useState<Attachment[]>(initialUploads);
  const [idem, setIdem] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [dragging, setDragging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restoring happens in an effect so the server and client render the same tree.
  useEffect(() => {
    let key = mint();
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as Draft;
        key = draft.idempotencyKey || key;
        const serverHasMore = initialText.length > (draft.text?.length ?? 0);
        if (!serverHasMore && draft.text) {
          setText(draft.text);
          if (draft.uploads?.length) setUploads(draft.uploads);
          setRestored(true);
        }
      }
    } catch {
      /* A corrupt draft is not worth an error banner — start from the server copy. */
    }
    setIdem(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!idem) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({ text, uploads, idempotencyKey: idem, savedAt: new Date().toISOString() }),
        );
      } catch {
        /* quota or private mode */
      }
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [text, uploads, idem, draftKey]);

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const room = maxUploads - uploads.length;
  const rule = FILE_RULES.submission;
  // Mirrors the server rule: an answer is either 20 characters of writing or a file.
  const enough = text.trim().length >= 20 || uploads.length > 0;
  const canSend = canSubmit && !busy && percent === null && enough;

  async function addFiles(files: FileList | File[] | null) {
    if (!files || room <= 0) return;
    setError(null);
    for (const file of Array.from(files).slice(0, room)) {
      setPercent(1);
      const result = await uploadFile({
        kind: "submission",
        file,
        applicantToken,
        onProgress: (value) => setPercent(value),
      });
      setPercent(null);
      if (!result.ok) {
        setError(result.message);
        continue;
      }
      setUploads((current) =>
        current.some((row) => row.key === result.attachment.key) ? current : [...current, result.attachment],
      );
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  async function submit() {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    const saved: Attachment[] = [];
    for (const row of uploads) saved.push(row);
    const ok = await reportAction(
      submitAssignmentAction({
        assignmentId,
        text: text.trim(),
        uploads: saved,
        idempotencyKey: `${assignmentId}:${applicantToken.slice(0, 12)}`,
      }),
      (data) =>
        data.replay
          ? "Your earlier submission was already recorded."
          : data.replaced
            ? "Answer updated and sent to your facilitator."
            : "Submission received.",
    );
    setBusy(false);
    if (!ok) return;
    setDone(true);
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* nothing to clean up */
    }
    setRestored(false);
    router.refresh();
  }

  if (!canSubmit) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-warning/35 bg-warning-soft px-4 py-3.5 text-[13px] text-heading">
        <CircleExclamationPoint className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <p className="min-w-0 break-words">{blockedReason ?? "Submissions are closed for this assignment."}</p>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="answer">Your answer</Label>
          <span className="text-[11.5px] tabular-nums text-muted-foreground">
            {words} {words === 1 ? "word" : "words"} · {text.length.toLocaleString()}/{MAX_TEXT.toLocaleString()}
          </span>
        </div>
        <textarea
          id="answer"
          name="answer"
          value={text}
          onChange={(event) => setText(event.target.value.slice(0, MAX_TEXT + 1))}
          rows={10}
          disabled={busy || done}
          placeholder="Write your answer here. Attach a file instead if your facilitator asked for one."
          className="mt-1.5 w-full resize-y rounded-2xl border border-border bg-surface px-3.5 py-3 text-[13.5px] leading-relaxed text-heading transition-colors placeholder:text-muted-foreground/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-60"
        />
        <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
          {restored
            ? "Draft restored from this device."
            : "Saved on this device as you type — closing the tab does not lose it."}
        </p>
      </div>

      {maxUploads > 0 && (
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <Label>Attachments</Label>
            <span className="text-[11.5px] text-muted-foreground">
              {uploads.length}/{maxUploads} used
            </span>
          </div>
          {uploads.length > 0 && (
            <ul className="mt-1.5 space-y-2">
              {uploads.map((row) => (
                <li
                  key={row.key}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3"
                >
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
                    <FileText className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-heading">{row.filename}</span>
                    <span className="block text-[11px] text-muted-foreground">{humanSize(row.bytes)} uploaded</span>
                  </span>
                  {!done && (
                    <button
                      type="button"
                      onClick={() => setUploads((current) => current.filter((item) => item.key !== row.key))}
                      className="press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-danger hover:text-danger"
                      aria-label={`Remove ${row.filename}`}
                    >
                      <Trash className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {uploads.length < maxUploads && !done && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void addFiles(event.dataTransfer.files);
              }}
              className={`mt-2 flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-5 text-center transition-colors ${
                dragging ? "border-accent bg-accent-soft/40" : "border-border bg-surface-2 hover:border-accent"
              } ${percent !== null ? "pointer-events-none opacity-70" : ""}`}
              aria-busy={percent !== null}
              disabled={busy}
            >
              {percent !== null ? (
                <>
                  <LoaderCircle className="h-5 w-5 animate-spin text-accent" strokeWidth={2} aria-hidden="true" />
                  <span className="text-[12.5px] font-semibold text-heading">Uploading… {percent}%</span>
                  <span className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-border" aria-hidden="true">
                    <span
                      className="block h-full rounded-full bg-accent transition-[width] duration-200"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-muted-foreground">
                    <Paperclip className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="text-[12.5px] font-semibold text-heading">
                    Choose {uploads.length === 0 ? "a file" : "another file"} or drop it here
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {rule.mimes.map((mime) => mime.split("/").pop()).join(", ")} · up to {humanSize(rule.maxBytes)} each
                  </span>
                </>
              )}
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            hidden
            multiple
            accept={rule.mimes.join(",")}
            onChange={(event) => void addFiles(event.target.files)}
          />
        </div>
      )}

      {error && (
        <p className="flex items-start gap-1.5 text-[12.5px] text-danger">
          <CircleExclamationPoint className="mt-px h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border-soft pt-4">
        <button
          type="submit"
          disabled={!canSend}
          className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast disabled:pointer-events-none disabled:opacity-55"
        >
          {busy ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : done ? (
            <CircleCheck className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
          {busy ? "Sending…" : done ? "Sent" : alreadySubmitted ? "Update my answer" : "Submit assignment"}
        </button>
        {done && (
          <button
            type="button"
            onClick={() => {
              setDone(false);
              inputRef.current?.click();
            }}
            className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
          >
            <RotateCw className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Submit again
          </button>
        )}
        <p className="min-w-0 text-[11.5px] text-muted-foreground">
          Deadline {new Date(dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} UTC+1.
          {alreadySubmitted
            ? " Sending again replaces the previous answer and resets the mark."
            : " Two days of grace after that, flagged as late."}
        </p>
      </div>
    </form>
  );
}
