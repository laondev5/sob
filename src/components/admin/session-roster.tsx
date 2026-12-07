"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { setAttendanceAction } from "@/lib/actions/timetable";
import { reportAction } from "@/lib/toast";

/**
 * The attendance sheet for one class: every active enrollee of the cohort, with
 * their current mark, and an inline override for staff. It is the shape of
 * `attendance-editor.tsx` (one row, one mark button, a required reason) pointed
 * at a session instead of at a student — the same action, the same rules.
 *
 * No optimistic UI on purpose: the badge changes only when the server has
 * accepted the mark, and the note (≥3 chars, per `setAttendanceSchema`) goes
 * into the audit row beside it.
 */

type Mark = "present" | "late" | "absent" | "excused";

const OPTIONS: Array<{ key: Mark; label: string }> = [
  { key: "present", label: "Present" },
  { key: "late", label: "Late" },
  { key: "absent", label: "Absent" },
  { key: "excused", label: "Excused" },
];

const MARK_TONE: Record<Mark | "unrecorded", "success" | "warn" | "danger" | "neutral"> = {
  present: "success",
  late: "warn",
  absent: "danger",
  excused: "neutral",
  unrecorded: "neutral",
};

export type RosterRowInput = {
  userId: string;
  regId: string;
  name: string;
  email: string;
  status: Mark | "unrecorded";
  checkInAt: string | null;
  note: string | null;
};

export function SessionRoster({
  cohortId,
  sessionId,
  rows,
}: {
  cohortId: string;
  sessionId: string;
  /** Plain serialised rows from `sessionRoster` — never documents or components. */
  rows: RosterRowInput[];
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [status, setStatus] = useState<Mark>("present");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
        Nobody is actively enrolled on this cohort, so there is no sheet to mark. Enrolments appear
        here as soon as admitted students activate their accounts.
      </p>
    );
  }

  const marked = rows.filter((row) => row.status !== "unrecorded").length;

  function start(row: RosterRowInput) {
    setError(null);
    setOpenId(row.userId);
    setStatus(row.status === "unrecorded" ? "present" : row.status);
    setNote(row.note ?? "");
  }

  function cancel() {
    setOpenId(null);
    setError(null);
    setPending(false);
  }

  async function save(userId: string, regId: string) {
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
        sessionId,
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
    <div>
      <p className="mb-2 text-[11.5px] text-muted-foreground">
        {marked} of {rows.length} marked · self check-ins are overwritten by anything you save here.
      </p>
      <ul className="divide-y divide-border-soft">
        {rows.map((row) => {
          const editing = openId === row.userId;
          return (
            <li key={row.userId} className="py-3.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-heading">
                    {row.name}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {row.regId ? `${row.regId} · ` : ""}
                    {row.email}
                    {row.checkInAt ? ` · checked in ${formatWatShort(row.checkInAt)}` : ""}
                    {row.note && !editing ? ` · ${row.note}` : ""}
                  </span>
                </span>
                <Badge tone={MARK_TONE[row.status]}>
                  {row.status === "unrecorded" ? "Not marked" : row.status}
                </Badge>
                {!editing ? (
                  <button
                    type="button"
                    onClick={() => start(row)}
                    disabled={pending}
                    className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                    {row.status === "unrecorded" ? "Mark" : "Amend"}
                  </button>
                ) : null}
              </div>

              {editing ? (
                <div className="mt-3 rounded-2xl border border-border bg-surface-2 p-3.5">
                  <fieldset disabled={pending}>
                    <legend className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      Mark for {row.name}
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
                      <Label htmlFor={`roster-note-${row.userId}`}>Reason</Label>
                      <Textarea
                        id={`roster-note-${row.userId}`}
                        rows={3}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="e.g. Facilitator confirmed they presented the group exercise despite a failed check-in."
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
                        onClick={() => void save(row.userId, row.regId)}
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
    </div>
  );
}

/** Client-local formatter — no server module may cross into this boundary. */
function formatWatShort(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown time";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
