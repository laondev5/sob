"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import {
  CircleExclamationPoint,
  CircleX,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
} from "lucide-react";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { upsertSessionAction } from "@/lib/actions/timetable";
import { isGoogleMeetUrl } from "@/lib/google/url-rules";
import { reportAction, successToast, warnToast } from "@/lib/toast";

/**
 * The class editor: publish a session, move it, or flip its status. It posts
 * through `upsertSessionAction` so the position-clash check, the audit row and
 * the student announcement all stay on the server side of the wire.
 *
 * Fields mirror `sessionSchema` (validation/academic.ts) exactly. Dates are
 * entered as a UTC+1 date + time pair and sent back as `YYYY-MM-DDTHH:mm`, which
 * is the shape the action converts into the programme instant — the same contract
 * the action's own `splitStamp`/`watInstant` pair implements.
 */

const STATUS_LABELS = [
  { key: "scheduled", label: "Scheduled" },
  { key: "live", label: "Live now" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
] as const;

type SessionStatus = (typeof STATUS_LABELS)[number]["key"];

/** Client mirror of the action-level input (sessionSchema + meetUrl). */
const formSchema = z
  .object({
    cohortId: z.string().regex(/^[a-f0-9]{24}$/i, "Pick a cohort first."),
    modulePosition: z.coerce.number().int().min(1, "Positions run from 1.").max(24, "The programme has 24 module slots."),
    title: z.string().trim().min(3, "A class needs a title of at least three characters.").max(140),
    facilitator: z.string().trim().min(3, "Name the facilitator — students see this on every reminder.").max(120),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the day this class runs."),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick the start time."),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the day the class ends."),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick the end time."),
    status: z.enum(["scheduled", "live", "completed", "cancelled"]),
    createMeet: z.boolean(),
    // Same allow-list the server applies (`lib/google/url-rules`), so a pasted link
    // is never accepted here and rejected there.
    meetUrl: z
      .string()
      .trim()
      .max(300)
      .refine(
        (value) => value === "" || isGoogleMeetUrl(value),
        "Paste a full Google link — https://meet.google.com/abc-defg-hij, or the https://calendar.google.com entry. Empty means Google makes the room on save.",
      ),
  })
  .superRefine((value, ctx) => {
    const start = `${value.startDate}T${value.startTime}`;
    const end = `${value.endDate}T${value.endTime}`;
    if (end <= start) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "A class cannot end before it starts." });
    }
  });

export type SessionDraft = {
  id?: string;
  cohortId: string;
  modulePosition: number;
  title: string;
  facilitator: string;
  /** ISO instants; split back into a UTC+1 date+time pair for the inputs. */
  startsAt: string;
  endsAt: string;
  status: SessionStatus;
  createMeet: boolean;
  meetUrl: string;
  /** Whose Gmail hosts the class. Staff pick; instructors are always themselves. */
  hostUserId?: string;
};

/** A person who can host a class: a teaching account and whether Google is linked. */
export type HostOption = {
  id: string;
  name: string;
  email: string;
  role: string;
  connected: boolean;
  googleEmail: string | null;
};

/** The UTC+1 calendar day/time an ISO instant lands on — the programme clock has no DST. */
function watParts(iso: string): { date: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { date: "", time: "" };
  const lagos = new Date(date.getTime() + 60 * 60_000);
  return {
    date: lagos.toISOString().slice(0, 10),
    time: lagos.toISOString().slice(11, 16),
  };
}

export function SessionEditor({
  initial,
  nextPosition,
  hostOptions,
  defaultHostId,
  onCancel,
}: {
  initial: SessionDraft | null;
  nextPosition: number;
  /** Staff only: the list of accounts that may host the class. Omitted for instructors. */
  hostOptions?: HostOption[];
  /** Staff only: the account pre-selected for a new class (their own, or the instructor they act as). */
  defaultHostId?: string;
  onCancel: () => void;
}) {
  const router = useRouter();

  const [draft, setDraft] = useState(() => {
    if (!initial) {
      return {
        cohortId: "",
        modulePosition: nextPosition,
        title: "",
        facilitator: "",
        startDate: "",
        startTime: "18:00",
        endDate: "",
        endTime: "20:00",
        status: "scheduled" as SessionStatus,
        createMeet: true,
        meetUrl: "",
        hostUserId: defaultHostId ?? "",
      };
    }
    const start = watParts(initial.startsAt);
    const end = watParts(initial.endsAt);
    return {
      cohortId: initial.cohortId,
      modulePosition: initial.modulePosition,
      title: initial.title,
      facilitator: initial.facilitator,
      startDate: start.date,
      startTime: start.time,
      endDate: end.date,
      endTime: end.time,
      status: initial.status,
      createMeet: initial.createMeet,
      meetUrl: initial.meetUrl,
      hostUserId: initial.hostUserId ?? "",
    };
  });
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  // Editing an existing class keeps its own end time; a new one follows the start.
  const endTouched = useRef(Boolean(initial));

  useEffect(() => {
    firstField.current?.focus();
  }, []);

  const parsed = formSchema.safeParse(draft);
  const errors: Record<string, string> = {};
  if (touched && !parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !errors[key]) errors[key] = issue.message;
    }
  }

  function set<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      // Typing the start carries the end along until the editor touches it:
      // a two-hour evening class is the overwhelmingly common case.
      if (key === "startDate" && !endTouched.current) next.endDate = String(value);
      return next;
    });
  }

  async function submit() {
    setTouched(true);
    if (!parsed.success) return;
    setPending(true);
    setServerError(null);

    const payload = {
      ...(initial?.id ? { id: initial.id } : {}),
      cohortId: draft.cohortId,
      modulePosition: Number(draft.modulePosition),
      title: draft.title.trim(),
      facilitator: draft.facilitator.trim(),
      startsAt: `${draft.startDate}T${draft.startTime}`,
      endsAt: `${draft.endDate}T${draft.endTime}`,
      timezone: "Africa/Lagos",
      status: draft.status,
      createMeet: draft.createMeet,
      meetUrl: draft.meetUrl.trim(),
      ...(hostOptions && draft.hostUserId ? { hostUserId: draft.hostUserId } : {}),
    };

    const run = upsertSessionAction(payload).catch(() => null);
    const ok = await reportAction(run, null);
    const envelope = await run;
    setPending(false);
    if (!ok) {
      const result = envelope?.data;
      /* A schema rejection arrives as flattened field errors, not as `message`, and it is
         the one failure a retry cannot fix. Showing "press save again" for it would send
         the instructor round in circles, so the server's own sentence goes in the banner. */
      const rejected = envelope?.validationErrors as
        | { formErrors?: string[]; fieldErrors?: Record<string, string[]> }
        | undefined;
      const message =
        (result && !result.ok && result.message) ||
        rejected?.formErrors?.[0] ||
        Object.values(rejected?.fieldErrors ?? {})[0]?.[0] ||
        "The save did not go through. Nothing you typed is lost — press save again.";
      setServerError(message);
      return;
    }

    /*
     * The class is saved at this point no matter what Google said, so the Meet result
     * is reported as its own line. A refused room is a warning rather than an error:
     * treating it as a failed save would invite a repeat press that duplicates the
     * cohort announcement.
     */
    const result = envelope?.data?.ok ? envelope.data.data : null;
    const published = initial?.id ? "Class saved" : "Class published — the cohort has been notified";
    if (result?.meet && !result.meet.ok) {
      warnToast(`${published}, but Google did not make the room. ${result.meet.message}`);
    } else if (result?.meet?.ok) {
      successToast(`${published} with a Meet room on ${result.meet.hostEmail}.`);
    } else {
      successToast(`${published}.`);
    }

    onCancel();
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-heading">
            {initial?.id ? `Edit class ${String(draft.modulePosition).padStart(2, "0")}` : "New class"}
          </h2>
          <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
            Times are UTC+1. Saving notifies the cohort when the class is scheduled or live.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
          aria-label="Close the editor"
        >
          <CircleX className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
        <div>
          <Label htmlFor="s-position">Module</Label>
          <Input
            id="s-position"
            ref={firstField}
            type="number"
            min={1}
            max={24}
            inputMode="numeric"
            value={draft.modulePosition}
            onChange={(event) => set("modulePosition", Number(event.target.value) || 1)}
            aria-invalid={Boolean(errors.modulePosition)}
          />
          <FieldError>{errors.modulePosition}</FieldError>
        </div>
        <div>
          <Label htmlFor="s-title">Title</Label>
          <Input
            id="s-title"
            value={draft.title}
            onChange={(event) => set("title", event.target.value)}
            placeholder="Foundations of biodiversity & ecosystem services"
            maxLength={140}
            aria-invalid={Boolean(errors.title)}
          />
          <FieldError>{errors.title}</FieldError>
        </div>
      </div>

      <div className="mt-3.5">
        <Label htmlFor="s-facilitator">Facilitator</Label>
        <Input
          id="s-facilitator"
          value={draft.facilitator}
          onChange={(event) => set("facilitator", event.target.value)}
          placeholder="Dr Priya Raman"
          maxLength={120}
          aria-invalid={Boolean(errors.facilitator)}
        />
        <FieldError>{errors.facilitator}</FieldError>
      </div>

      <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2">
        <div>
          <Label htmlFor="s-start-date">Starts (UTC+1)</Label>
          <div className="grid grid-cols-2 gap-2">
            <Input
              id="s-start-date"
              type="date"
              value={draft.startDate}
              onChange={(event) => set("startDate", event.target.value)}
              aria-invalid={Boolean(errors.startDate)}
            />
            <Input
              id="s-start-time"
              type="time"
              value={draft.startTime}
              onChange={(event) => set("startTime", event.target.value)}
              aria-invalid={Boolean(errors.startTime)}
            />
          </div>
          <FieldError>{errors.startDate || errors.startTime}</FieldError>
        </div>
        <div>
          <Label htmlFor="s-end-date">Ends (UTC+1)</Label>
          <div className="grid grid-cols-2 gap-2">
            <Input
              id="s-end-date"
              type="date"
              value={draft.endDate}
              onChange={(event) => {
                endTouched.current = true;
                set("endDate", event.target.value);
              }}
              aria-invalid={Boolean(errors.endDate)}
            />
            <Input
              id="s-end-time"
              type="time"
              value={draft.endTime}
              onChange={(event) => {
                endTouched.current = true;
                set("endTime", event.target.value);
              }}
              aria-invalid={Boolean(errors.endTime)}
            />
          </div>
          <FieldError>{errors.endDate || errors.endTime}</FieldError>
        </div>
      </div>

      <fieldset className="mt-3.5">
        <legend className="mb-1.5 text-[12px] font-semibold text-heading">Status</legend>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_LABELS.map((option) => {
            const active = option.key === draft.status;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => set("status", option.key)}
                aria-pressed={active}
                className={`press inline-flex h-10 items-center rounded-lg border px-3 text-[12.5px] font-semibold transition-colors ${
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
      </fieldset>

      {hostOptions ? (
        <div className="mt-3.5">
          <Label htmlFor="s-host">Hosted on whose Google account</Label>
          <select
            id="s-host"
            value={draft.hostUserId}
            onChange={(event) => set("hostUserId", event.target.value)}
            className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-[14px] text-foreground outline-none transition focus:border-leaf focus:ring-3 focus:ring-accent/20"
          >
            <option value="">Myself (my connected Gmail)</option>
            {hostOptions.map((host) => (
              <option key={host.id} value={host.id}>
                {host.name} · {host.email}
                {host.connected ? ` (Google: ${host.googleEmail ?? "linked"})` : " (Google not linked)"}
              </option>
            ))}
            {draft.hostUserId && !hostOptions.some((host) => host.id === draft.hostUserId) ? (
              <option value={draft.hostUserId}>Current host account</option>
            ) : null}
          </select>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            The Meet room is created on this person’s calendar. Once a room exists, cancelling and
            re-scheduling is the way to move it to someone else.
          </p>
        </div>
      ) : null}

      <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 rounded-xl bg-surface px-3 py-2.5">
        <input
          type="checkbox"
          checked={draft.createMeet}
          onChange={(event) => set("createMeet", event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--accent)]"
        />
        <span className="min-w-0 text-[12.5px] leading-snug text-fg">
          Create a Google Meet room for this class
          <span className="block text-[11.5px] text-muted-foreground">
            Saving makes the room on the Gmail connected above and writes its link onto the class. Move the class
            later and the same room moves with it. Leave this off to use a link you already have.
          </span>
        </span>
      </label>

      <div className="mt-3.5">
        <Label htmlFor="s-meet">Meet link — only to override (optional)</Label>
        <Input
          id="s-meet"
          value={draft.meetUrl}
          onChange={(event) => set("meetUrl", event.target.value)}
          placeholder="Leave empty to get a room from Google"
          maxLength={300}
          inputMode="url"
          aria-invalid={Boolean(errors.meetUrl)}
        />
        <FieldError>{errors.meetUrl}</FieldError>
        {!draft.meetUrl.trim() && initial?.id ? (
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            Empty keeps the link this class already has; it is not cleared by saving.
          </p>
        ) : null}
      </div>

      {serverError ? (
        <div className="mt-3.5">
          <Note
            tone="danger"
            icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
          >
            {serverError}
          </Note>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={pending}
          className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Saving…" : initial?.id ? "Save the class" : "Publish this class"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="press inline-flex h-11 items-center rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
        >
          Cancel
        </button>
        <span className="text-[11.5px] text-muted-foreground">
          {pending ? "Sending…" : "Nothing is written until you press save."}
        </span>
      </div>
    </div>
  );
}

/** Opens the editor in place on a timetable row. */
export function EditSessionButton({
  draft,
  hostOptions,
  defaultHostId,
}: {
  draft: SessionDraft;
  hostOptions?: HostOption[];
  defaultHostId?: string;
}) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <SessionEditor
        initial={draft}
        nextPosition={draft.modulePosition}
        hostOptions={hostOptions}
        defaultHostId={defaultHostId}
        onCancel={() => setOpen(false)}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
    >
      <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      Edit
    </button>
  );
}

/** The header affordance: opens a blank editor for the selected cohort. */
export function NewClassButton({
  cohortId,
  nextPosition,
  hostOptions,
  defaultHostId,
  defaultFacilitator,
}: {
  cohortId: string;
  nextPosition: number;
  hostOptions?: HostOption[];
  defaultHostId?: string;
  defaultFacilitator?: string;
}) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <SessionEditor
        initial={{
          cohortId,
          modulePosition: nextPosition,
          title: "",
          facilitator: defaultFacilitator ?? "",
          startsAt: "",
          endsAt: "",
          status: "scheduled",
          createMeet: true,
          meetUrl: "",
          hostUserId: defaultHostId ?? "",
        }}
        nextPosition={nextPosition}
        hostOptions={hostOptions}
        defaultHostId={defaultHostId}
        onCancel={() => setOpen(false)}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      disabled={!cohortId}
      className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
    >
      <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      New class
    </button>
  );
}
