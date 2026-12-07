"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import {
  ArrowLeft,
  CalendarClock,
  CircleExclamationPoint,
  Info,
  LoaderCircle,
  Save,
  TriangleAlert,
} from "lucide-react";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { saveCohortAction } from "@/lib/actions/cohorts";
import { renderId } from "@/lib/id-template";
import { reportAction, warnToast } from "@/lib/toast";

/**
 * The cohort form, used by `/admin/cohorts/new` and `/admin/cohorts/[id]`.
 *
 * Fields mirror `cohortSchema` (validation/academic.ts) exactly, including the rule that
 * a deadline carries a clock: applications are split into a date input for the opening
 * day and a date **plus time** pair for the closing instant, because "closes on the 15th"
 * is the sentence that turns into an argument. Everything else is a calendar day and is
 * stored as 00:00 in Lagos, the same way `scripts/bootstrap-cohort.ts` stores it.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const STATUSES = [
  { key: "draft", label: "Draft", blurb: "Nothing is public. /apply stays closed and says so." },
  { key: "open", label: "Open", blurb: "The public form accepts applications on the dates below." },
  { key: "active", label: "Active", blurb: "Classes are running. Applications still follow the window." },
  { key: "completed", label: "Completed", blurb: "Closed for good. Every record stays readable." },
] as const;

export type CohortStatusKey = (typeof STATUSES)[number]["key"];

export type CohortDraft = {
  id?: string;
  name: string;
  year: number;
  status: CohortStatusKey;
  /** ISO instants from the server, shown back as the Lagos day the portal prints. */
  startsAt: string;
  endsAt: string;
  regOpenAt: string;
  regCloseAt: string;
  idFormat: string;
  certSerialFormat: string;
};

type FormState = {
  name: string;
  year: string;
  startsAt: string;
  endsAt: string;
  regOpenAt: string;
  regCloseDay: string;
  regCloseTime: string;
  idFormat: string;
  certSerialFormat: string;
  status: CohortStatusKey;
  confirmOpen: boolean;
};

/** Lagos is UTC+1 all year, so a wall-clock reading is one hour ahead of the ISO string. */
function lagosParts(iso: string): { day: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: "", time: "00:00" };
  const local = new Date(date.getTime() + 3_600_000);
  return { day: local.toISOString().slice(0, 10), time: local.toISOString().slice(11, 16) };
}

function toState(draft: CohortDraft): FormState {
  const close = lagosParts(draft.regCloseAt);
  return {
    name: draft.name,
    year: String(draft.year),
    startsAt: lagosParts(draft.startsAt).day,
    endsAt: lagosParts(draft.endsAt).day,
    regOpenAt: lagosParts(draft.regOpenAt).day,
    regCloseDay: close.day,
    regCloseTime: close.time,
    idFormat: draft.idFormat,
    certSerialFormat: draft.certSerialFormat,
    status: draft.status,
    confirmOpen: false,
  };
}

const formSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "A cohort needs a name of at least two characters — applicants see it on the form.")
      .max(80, "Keep it under 80 characters so it survives the mobile card layout."),
    year: z.coerce
      .number()
      .int("The academic year is a whole number, e.g. 2027.")
      .min(2020, "That year looks too early.")
      .max(2100, "That year looks like a typo."),
    startsAt: z.string().regex(DAY, "Pick the day the cohort begins."),
    endsAt: z.string().regex(DAY, "Pick the day the cohort ends."),
    regOpenAt: z.string().regex(DAY, "Pick the day applications open."),
    regCloseDay: z.string().regex(DAY, "Pick the day applications close."),
    regCloseTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick the time applications close."),
    idFormat: z
      .string()
      .trim()
      .min(4, "That template is too short to produce a unique number.")
      .max(60, "Registration id templates are capped at 60 characters.")
      .regex(/^[A-Za-z0-9{][A-Za-z0-9{}_/:\-.]*$/, "Letters, numbers, / - _ . : and tokens like {cohort} or {seq:3}.")
      .refine((v) => /\{seq(?::\d{1,2})?\}/.test(v), "Include {seq}, or two students share a registration number."),
    certSerialFormat: z
      .string()
      .trim()
      .max(60, "Certificate serial templates are capped at 60 characters.")
      .refine(
        (v) => v === "" || /^[A-Za-z0-9{][A-Za-z0-9{}_/:\-.]*$/.test(v),
        "Letters, numbers, / - _ . : and tokens like {cohort} or {seq:4}. Leave empty to derive it from the year.",
      )
      .refine(
        (v) => v === "" || /\{seq(?::\d{1,2})?\}/.test(v),
        "Include {seq}, or two graduates share one certificate number.",
      ),
    status: z.enum(["draft", "open", "active", "completed"]),
    confirmOpen: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.endsAt && value.startsAt && value.endsAt <= value.startsAt) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "The end day must be after the start day." });
    }
    const opens = value.regOpenAt;
    const closes = `${value.regCloseDay}T${value.regCloseTime}`;
    if (opens && closes <= opens) {
      ctx.addIssue({
        code: "custom",
        path: ["regCloseDay"],
        message: "Applications must close after they open, not on the same minute.",
      });
    }
    const startYear = value.startsAt.slice(0, 4);
    const endYear = value.endsAt.slice(0, 4);
    if (value.year && Number(startYear) !== value.year && Number(endYear) !== value.year) {
      ctx.addIssue({
        code: "custom",
        path: ["year"],
        message: `Neither the start nor the end day falls in ${value.year}.`,
      });
    }
    if (value.status === "open" && !value.confirmOpen) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmOpen"],
        message: "Tick the box: this publishes /apply to the public on these dates.",
      });
    }
  });

type Errors = Partial<Record<keyof FormState, string>>;

function firstIssue(issues: z.ZodIssue[]): Errors {
  const out: Errors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "") as keyof FormState;
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

/** Plain-text compare of the fields that matter, so a re-save writes nothing. */
function sameState(a: FormState, b: FormState) {
  return (
    a.name.trim() === b.name.trim() &&
    a.year === b.year &&
    a.startsAt === b.startsAt &&
    a.endsAt === b.endsAt &&
    a.regOpenAt === b.regOpenAt &&
    a.regCloseDay === b.regCloseDay &&
    a.regCloseTime === b.regCloseTime &&
    a.idFormat.trim() === b.idFormat.trim() &&
    a.certSerialFormat.trim() === b.certSerialFormat.trim() &&
    a.status === b.status &&
    a.confirmOpen === b.confirmOpen
  );
}

const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  hour: "2-digit",
  minute: "2-digit",
});

function dayText(day: string) {
  if (!DAY.test(day)) return "—";
  return LONG_DATE.format(new Date(`${day}T12:00:00+01:00`));
}

export function CohortEditor({
  initial,
  mode,
  backHref,
  locks = {},
}: {
  initial: CohortDraft;
  mode: "create" | "edit";
  backHref: string;
  /**
   * Fields the server will refuse to change because records already depend on them. The
   * page computes these from the same counts the delete guard uses; the action refuses
   * again regardless, because a count read a minute ago is not a lock.
   */
  locks?: { idFormat?: boolean; name?: boolean };
}) {
  const router = useRouter();
  const saved = useMemo(() => toState(initial), [initial]);
  const [state, setState] = useState<FormState>(saved);
  const [baseline, setBaseline] = useState<FormState>(saved);
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedOnce, setSavedOnce] = useState(false);

  /* Re-seed when the page re-renders with stored values (router.refresh after a save),
     otherwise the form stays dirty against a stale baseline and invites an identical
     second write. Same contract as `settings-form.tsx`. */
  if (!sameState(baseline, saved)) {
    setBaseline(saved);
    setState(saved);
    setTouched(false);
  }

  const parsed = formSchema.safeParse(state);
  const errors: Errors = touched && !parsed.success ? firstIssue(parsed.error.issues) : {};
  const dirty = !sameState(baseline, state);

  /* Not an error the server would refuse: a cohort whose applications close after classes
     begin is a promise nobody can keep, and the office needs to see it before it is public. */
  const closesAfterStart =
    DAY.test(state.startsAt) &&
    DAY.test(state.regCloseDay) &&
    `${state.regCloseDay}T${state.regCloseTime}` > `${state.startsAt}T00:00`;

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setState((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    setServerError(null);
    if (!parsed.success) {
      warnToast("Check the highlighted fields before saving.");
      return;
    }
    if (!dirty) {
      setServerError("Nothing has changed since the last save, so nothing was written.");
      return;
    }

    const close = `${state.regCloseDay}T${state.regCloseTime}`;
    setPending(true);
    /* Kept as a promise instead of awaited inline because `reportAction` is the one place
       a failed mutation becomes a toast, and this still needs the new id to redirect to.
       The `catch` makes a transport rejection settle to `null` so the second await,
       after `reportAction` has already swallowed it, cannot throw. */
    const run = saveCohortAction({
      id: initial.id,
      name: state.name.trim(),
      year: Number(state.year),
      startsAt: state.startsAt,
      endsAt: state.endsAt,
      regOpenAt: state.regOpenAt,
      regCloseAt: close,
      status: state.status,
      idFormat: state.idFormat.trim(),
      certSerialFormat: state.certSerialFormat.trim(),
      confirmOpen: state.confirmOpen,
    }).catch(() => null);

    const ok = await reportAction(run, (data) =>
      data.created
        ? `Cohort “${data.name}” created${data.openedApplications ? " — applications are open to the public" : ""}.`
        : `Cohort “${data.name}” saved${data.openedApplications ? " and applications are now open" : ""}.`,
    );
    setPending(false);

    const envelope = await run;
    if (!ok) {
      const result = envelope?.data;
      /* A schema rejection arrives as flattened field errors, not as `message`, and it is
         the one failure a retry cannot fix. Showing "press save again" for it would send
         the admin round in circles, so the server's own sentence goes in the banner. */
      const rejected = envelope?.validationErrors as
        | { formErrors?: string[]; fieldErrors?: Record<string, string[]> }
        | undefined;
      setServerError(
        (result && !result.ok && result.message) ||
          rejected?.formErrors?.[0] ||
          Object.values(rejected?.fieldErrors ?? {})[0]?.[0] ||
          "The save did not go through. Nothing you typed is lost — press save again.",
      );
      return;
    }

    setSavedOnce(true);
    setBaseline({ ...state, confirmOpen: false });
    setState((current) => ({ ...current, confirmOpen: false }));
    if (mode === "create" && envelope?.data?.ok) {
      router.push(`/admin/cohorts/${envelope.data.data.id}`);
      return;
    }
    router.refresh();
  }

  const statusBlurb = STATUSES.find((item) => item.key === state.status)?.blurb ?? "";

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <Label htmlFor="cohort-name">Cohort name</Label>
          <Input
            id="cohort-name"
            value={state.name}
            onChange={(event) => set("name", event.target.value)}
            onBlur={() => setTouched(true)}
            maxLength={90}
            disabled={locks.name}
            placeholder="Cohort C2027"
            aria-invalid={Boolean(errors.name)}
            aria-describedby="cohort-name-hint"
          />
          <FieldError>{errors.name}</FieldError>
          <p id="cohort-name-hint" className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
            {locks.name
              ? "Locked: certificates have been numbered under this name, so renaming it would start a second serial series."
              : "Printed at the top of the application form and in every admission email."}
          </p>
        </div>

        <div className="min-w-0">
          <Label htmlFor="cohort-year">Academic year</Label>
          <Input
            id="cohort-year"
            value={state.year}
            onChange={(event) => set("year", event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
            onBlur={() => setTouched(true)}
            inputMode="numeric"
            maxLength={4}
            className="max-w-[9rem]"
            aria-invalid={Boolean(errors.year)}
            aria-describedby="cohort-year-hint"
          />
          <FieldError>{errors.year}</FieldError>
          <p id="cohort-year-hint" className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
            One cohort per year — the database enforces it, so a second {state.year || "…"} is refused.
          </p>
        </div>

        <div className="min-w-0">
          <Label htmlFor="cohort-starts">Classes begin</Label>
          <Input
            id="cohort-starts"
            type="date"
            value={state.startsAt}
            onChange={(event) => set("startsAt", event.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={Boolean(errors.startsAt)}
          />
          <FieldError>{errors.startsAt}</FieldError>
        </div>

        <div className="min-w-0">
          <Label htmlFor="cohort-ends">Classes end</Label>
          <Input
            id="cohort-ends"
            type="date"
            value={state.endsAt}
            onChange={(event) => set("endsAt", event.target.value)}
            onBlur={() => setTouched(true)}
            min={state.startsAt || undefined}
            aria-invalid={Boolean(errors.endsAt)}
          />
          <FieldError>{errors.endsAt}</FieldError>
          <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
            A calendar day, read as the last day of the programme in Lagos time.
          </p>
        </div>
      </div>

      <fieldset className="rounded-2xl border border-border-soft bg-surface-2 p-4">
        <legend className="px-1 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          Application window
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <Label htmlFor="cohort-reg-open">Applications open on</Label>
            <Input
              id="cohort-reg-open"
              type="date"
              value={state.regOpenAt}
              onChange={(event) => set("regOpenAt", event.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={Boolean(errors.regOpenAt)}
            />
            <FieldError>{errors.regOpenAt}</FieldError>
          </div>
          <div className="min-w-0">
            <Label htmlFor="cohort-reg-close">Applications close at</Label>
            <div className="flex flex-wrap items-start gap-2">
              <Input
                id="cohort-reg-close"
                type="date"
                value={state.regCloseDay}
                onChange={(event) => set("regCloseDay", event.target.value)}
                onBlur={() => setTouched(true)}
                className="min-w-[11rem] flex-1"
                aria-invalid={Boolean(errors.regCloseDay)}
                aria-describedby="cohort-reg-close-time-label"
              />
              <div>
                <Label htmlFor="cohort-reg-close-time" className="sr-only">
                  Closing time
                </Label>
                <Input
                  id="cohort-reg-close-time"
                  type="time"
                  value={state.regCloseTime}
                  onChange={(event) => set("regCloseTime", event.target.value)}
                  onBlur={() => setTouched(true)}
                  className="max-w-[8.5rem]"
                  aria-invalid={Boolean(errors.regCloseTime)}
                />
              </div>
            </div>
            <FieldError>{errors.regCloseDay ?? errors.regCloseTime}</FieldError>
            <p
              id="cohort-reg-close-time-label"
              className="mt-1 flex items-start gap-1.5 text-[11.5px] leading-snug text-muted-foreground"
            >
              <CalendarClock className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span className="min-w-0">
                A deadline always carries a clock. The default is 23:59 in Lagos, which is what
                “closes on the 15th” means to the person reading it.
              </span>
            </p>
          </div>
        </div>

        <p className="mt-3 text-[12.5px] font-semibold text-heading">
          {dayText(state.regOpenAt)} 00:00 → {dayText(state.regCloseDay)} {state.regCloseTime || "…"} WAT
        </p>
        {closesAfterStart ? (
          <Note
            tone="warn"
            icon={<TriangleAlert className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
          >
            Applications close <strong>after</strong> the first class ({dayText(state.startsAt)}). Saving is
            allowed — late admissions happen — but this is the combination that produces a cohort whose
            published deadline has already passed its own start.
          </Note>
        ) : null}
      </fieldset>

      <div>
        <Label id="cohort-status-label">Status</Label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="cohort-status-label">
          {STATUSES.map((item) => {
            const active = item.key === state.status;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => set("status", item.key)}
                aria-pressed={active}
                className={`press inline-flex h-9 items-center rounded-xl border px-3 text-[12.5px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <FieldError>{errors.status}</FieldError>
        <p className="mt-1.5 text-[11.5px] leading-snug text-muted-foreground">
          {statusBlurb}
          {state.status === "open" || state.status === "active"
            ? " Note that /apply reads the newest cohort only, so if a later year exists in any status, opening this one does not make it the live form."
            : ""}
        </p>
      </div>

      {state.status === "open" && initial.status !== "open" ? (
        <label className="flex items-start gap-2.5 rounded-2xl border border-warning/35 bg-warning-soft px-4 py-3.5">
          <input
            type="checkbox"
            checked={state.confirmOpen}
            onChange={(event) => set("confirmOpen", event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-leaf"
            aria-invalid={Boolean(errors.confirmOpen)}
          />
          <span className="min-w-0 text-[13px] leading-relaxed text-heading">
            Open the public application form on these dates. Anyone can then submit an
            application, upload documents and be emailed a reference number.
            {errors.confirmOpen ? (
              <span className="mt-1 block text-[12px] font-semibold text-danger">{errors.confirmOpen}</span>
            ) : null}
          </span>
        </label>
      ) : null}

      <details className="rounded-2xl border border-border-soft p-4">
        <summary className="cursor-pointer text-[13px] font-semibold text-heading">
          Numbering formats
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <Label htmlFor="cohort-id-format">Registration id template</Label>
            <Input
              id="cohort-id-format"
              value={state.idFormat}
              onChange={(event) => set("idFormat", event.target.value)}
              onBlur={() => setTouched(true)}
              maxLength={60}
              disabled={locks.idFormat}
              className="font-mono text-[13px]"
              aria-invalid={Boolean(errors.idFormat)}
              aria-describedby="cohort-id-format-hint"
            />
            <FieldError>{errors.idFormat}</FieldError>
            <p id="cohort-id-format-hint" className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
              Tokens: <code className="font-mono">{"{cohort}"}</code>,{" "}
              <code className="font-mono">{"{year}"}</code>,{" "}
              <code className="font-mono">{"{seq:3}"}</code>.{" "}
              {locks.idFormat ? (
                <>
                  Locked: students in this cohort already have registration numbers, and a
                  second format in one cohort cannot be reconciled later.
                </>
              ) : (
                <>
                  {state.idFormat || "…"} →{" "}
                  <strong className="font-mono">
                    {renderId(state.idFormat || "SOB/C{year}/{seq:3}", 1, {
                      cohort: `C${state.year || "—"}`,
                      year: state.year || "—",
                    })}
                  </strong>{" "}
                  for the first student.
                </>
              )}
            </p>
          </div>
          <div className="min-w-0">
            <Label htmlFor="cohort-cert-format">Certificate serial template</Label>
            <Input
              id="cohort-cert-format"
              value={state.certSerialFormat}
              onChange={(event) => set("certSerialFormat", event.target.value)}
              onBlur={() => setTouched(true)}
              maxLength={60}
              placeholder={`SOB-${state.year || "{year}"}-{seq:3}`}
              className="font-mono text-[13px]"
              aria-invalid={Boolean(errors.certSerialFormat)}
              aria-describedby="cohort-cert-format-hint"
            />
            <FieldError>{errors.certSerialFormat}</FieldError>
            <p id="cohort-cert-format-hint" className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
              Printed on the certificate and typed into <code className="font-mono">/verify</code>. Empty
              derives it from the year.
            </p>
          </div>
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-snug text-muted-foreground">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span className="min-w-0">
            Once students exist, the registration template is locked: changing it would leave one cohort
            carrying two numbering schemes.
          </span>
        </p>
      </details>

      {serverError ? (
        <Note
          tone="danger"
          icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
        >
          {serverError}
        </Note>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={pending || (mode === "edit" && !dirty)}
          className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Saving…" : mode === "create" ? "Create cohort" : "Save changes"}
        </button>
        <a
          href={backHref}
          className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading no-underline hover:border-accent"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Back to cohorts
        </a>
        <span className="text-[11.5px] text-muted-foreground">
          {pending
            ? "Sending…"
            : mode === "create"
              ? "Created as saved — pick Draft to keep it off the public form."
              : dirty
                ? "Every change is audited with the value it replaced."
                : savedOnce
                  ? "Saved."
                  : "No changes to save."}
        </span>
      </div>
    </form>
  );
}
