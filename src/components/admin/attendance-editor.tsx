"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleCheck, LoaderCircle, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { setAttendanceAction } from "@/lib/actions/timetable";
import { reportAction } from "@/lib/toast";

/** Mirrors `AttendanceDoc["status"]`; re-declared as plain strings because a
 * client component may not import anything behind `server-only`. */
type Mark = "present" | "late" | "absent" | "excused";

const OPTIONS: Array<{ key: Mark; label: string }> = [
  { key: "present", label: "Present" },
  { key: "late", label: "Late" },
  { key: "absent", label: "Absent" },
  { key: "excused", label: "Excused" },
];

const MARK_TONE: Record<Mark, "success" | "warn" | "danger" | "neutral"> = {
  present: "success",
  late: "warn",
  absent: "danger",
  excused: "neutral",
};

/**
 * One class, one student, one corrected mark. There is no optimistic UI here on
 * purpose: the row only changes when the server has accepted it, and a refusal
 * leaves the old mark visibly standing. The reason note is required — the action
 * schema demands at least three characters, and the audit row is read months
 * later by someone who was not in the room.
 */
export function AttendanceEditor({
  cohortId,
  userId,
  regId,
  sessions,
}: {
  cohortId: string;
  userId: string;
  regId: string;
  /** Plain serialised rows from `studentAttendance` — never a document or component. */
  sessions: Array<{
    sessionId: string;
    title: string;
    startsAt: string;
    status: Mark | "unrecorded";
    note: string | null;
  }>;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [status, setStatus] = useState<Mark>("present");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sessions.length === 0) {
    return (
      <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
        No class has been held for this cohort yet, so there is nothing to amend. Marks appear
        here once the first session ends.
      </p>
    );
  }

  function start(row: (typeof sessions)[number]) {
    setError(null);
    setOpenId(row.sessionId);
    setStatus(row.status === "unrecorded" ? "present" : row.status);
    setNote(row.note ?? "");
  }

  function cancel() {
    setOpenId(null);
    setError(null);
    setPending(false);
  }

  async function save() {
    if (!openId) return;
    const trimmed = note.trim();
    if (trimmed.length < 3) {
      setError("A reason of at least three characters is required — it goes into the audit log.");
      return;
    }
    setError(null);
    setPending(true);
    const ok = await reportAction(
      setAttendanceAction({
        cohortId,
        sessionId: openId,
        userId,
        regId: regId || undefined,
        status,
        note: trimmed,
      }),
      null,
    );
    setPending(false);
    if (ok) {
      setOpenId(null);
      router.refresh();
    } else {
      setError("The mark was not changed. Fix what the message says and try again.");
    }
  }

  return (
    <ul className="divide-y divide-border-soft">
      {sessions.map((row) => {
        const editing = openId === row.sessionId;
        return (
          <li key={row.sessionId} className="py-3.5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-heading">
                  {row.title}
                </span>
                <span className="block truncate text-[11.5px] text-muted-foreground">
                  Held {formatHeld(row.startsAt)}
                  {row.note && !editing ? ` · ${row.note}` : ""}
                </span>
              </span>
              <Badge tone={MARK_TONE[row.status === "unrecorded" ? "excused" : row.status]}>
                {row.status === "unrecorded" ? "Not marked" : OPTIONS_LABEL[row.status]}
              </Badge>
              {!editing ? (
                <button
                  type="button"
                  onClick={() => start(row)}
                  className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  Amend
                </button>
              ) : null}
            </div>

            {editing ? (
              <div className="mt-3 rounded-2xl border border-border bg-surface-2 p-3.5">
                <fieldset disabled={pending}>
                  <legend className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    New mark
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {OPTIONS.map((option) => {
                      const active = option.key === status;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          onClick={() => setStatus(option.key)}
                          aria-pressed={active}
                          className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold transition-colors ${
                            active
                              ? "border-accent bg-accent text-accent-contrast"
                              : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3">
                    <Label htmlFor={`note-${row.sessionId}`}>Reason for the change</Label>
                    <Textarea
                      id={`note-${row.sessionId}`}
                      rows={3}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="e.g. Joined late after a network drop; facilitator confirmed attendance."
                      maxLength={600}
                    />
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      {note.trim().length}/600 · shown to the student beside the mark
                    </p>
                  </div>

                  <FieldError>{error}</FieldError>

                  <div className="mt-3 flex flex-wrap gap-2.5">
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
                      {pending ? "Saving…" : "Save the mark"}
                    </button>
                    <button
                      type="button"
                      onClick={cancel}
                      disabled={pending}
                      className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
                    >
                      Cancel
                    </button>
                  </div>
                </fieldset>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

const OPTIONS_LABEL: Record<Mark, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  excused: "Excused",
};

/** The page formats dates with its own helper; this one lives inside the client
 * boundary so no server module crosses into it. */
function formatHeld(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "an unknown date";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
