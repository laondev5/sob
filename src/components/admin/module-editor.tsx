"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  CircleExclamationPoint,
  CircleX,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
} from "lucide-react";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { ART_KEYS, ART_LABELS, isArtKey } from "@/components/illustration/registry";
import { Art } from "@/components/illustration";
import { saveModuleAction } from "@/lib/actions/modules";
import { reportAction } from "@/lib/toast";
import { moduleSchema } from "@/lib/validation/academic";

/**
 * The month editor. It posts through `saveModuleAction` rather than a route so the
 * zod schema, the duplicate-position check and the audit row all live on the same
 * side of the wire as the write.
 *
 * Fields are held in plain state (not react-hook-form) because there is one form on
 * the page, its shape is fixed, and the interesting validation — a position that is
 * already taken — can only be answered by the server anyway.
 */

export type ModuleDraft = {
  id?: string;
  cohortId: string;
  position: number;
  title: string;
  short: string;
  summary: string;
  facilitator: string;
  icon: string;
  topics: string[];
  outcomes: string[];
  /** Facilitator guide: what the session teaches, and the applied activity learners do. */
  teach: string[];
  activities: string[];
  /** The instructor account assigned this month; "" means unassigned. */
  instructorId: string;
  isAssessment: boolean;
};

const EMPTY: Omit<ModuleDraft, "cohortId"> = {
  position: 1,
  title: "",
  short: "",
  summary: "",
  facilitator: "",
  icon: "books",
  topics: [],
  outcomes: [],
  teach: [],
  activities: [],
  instructorId: "",
  isAssessment: false,
};

export type InstructorOption = { id: string; name: string; email: string };

/** Client-side mirror of `moduleSchema`, so an obvious miss never reaches the server. */
function validate(draft: ModuleDraft): Partial<Record<keyof ModuleDraft, string>> {
  const parsed = moduleSchema.safeParse({ ...draft });
  if (parsed.success) return {};
  const issues: Partial<Record<keyof ModuleDraft, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "") as keyof ModuleDraft;
    if (!issues[key]) issues[key] = issue.message;
  }
  return issues;
}

/**
 * Searchable combobox for the facilitator field. Typing filters the instructor
 * list; clicking an option fills in the name and assigns the account. Typing a
 * name that does not match any instructor clears the assignment — the facilitator
 * is still saved as free text.
 */
function InstructorCombobox({
  value,
  instructorId,
  options,
  onChange,
}: {
  value: string;
  instructorId: string;
  options: InstructorOption[];
  onChange: (name: string, instructorId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapperRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const needle = query.toLowerCase();
    if (!needle) return options;
    return options.filter(
      (p) => p.name.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle),
    );
  }, [query, options]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedName = instructorId ? options.find((p) => p.id === instructorId)?.name : null;
  const displayValue = open ? query : (value || "");

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <input
          id="m-facilitator"
          type="text"
          value={displayValue}
          onChange={(event) => {
            const text = event.target.value;
            setQuery(text);
            setOpen(true);
            const match = options.find(
              (p) => p.name.toLowerCase() === text.toLowerCase(),
            );
            onChange(text, match?.id ?? "");
          }}
          onFocus={() => {
            setQuery("");
            setOpen(true);
          }}
          placeholder="Type to search instructors, or enter a name"
          maxLength={120}
          className="h-11 w-full rounded-xl border border-border bg-surface px-3 pr-9 text-[14px] text-foreground outline-none transition focus:border-leaf focus:ring-3 focus:ring-accent/20"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
        />
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          strokeWidth={2}
          aria-hidden="true"
        />
      </div>
      {open ? (
        <ul
          role="listbox"
          className="absolute z-30 mt-1 max-h-52 w-full overflow-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-[12.5px] text-muted-foreground">
              No matching instructor — type a custom name above
            </li>
          ) : (
            filtered.map((person) => (
              <li
                key={person.id}
                role="option"
                aria-selected={person.id === instructorId}
                onClick={() => {
                  onChange(person.name, person.id);
                  setQuery("");
                  setOpen(false);
                }}
                className={`cursor-pointer rounded-lg px-3 py-2 text-[13px] transition-colors ${
                  person.id === instructorId
                    ? "bg-accent/10 text-heading"
                    : "text-foreground hover:bg-surface-2"
                }`}
              >
                <span className="block font-semibold">{person.name}</span>
                <span className="block text-[11.5px] text-muted-foreground">{person.email}</span>
              </li>
            ))
          )}
        </ul>
      ) : null}
      {selectedName && !open ? (
        <p className="mt-1 text-[11px] text-leaf">
          Linked to instructor account: {selectedName}
        </p>
      ) : null}
    </div>
  );
}

export function ModuleEditor({
  initial,
  nextPosition,
  defaultCohortId = "",
  defaultInstructorId = "",
  instructorOptions,
  onCancel,
}: {
  initial: ModuleDraft | null;
  nextPosition: number;
  defaultCohortId?: string;
  /** Pre-selects an instructor on a new month (staff acting as that instructor). */
  defaultInstructorId?: string;
  /** Present for staff: lets the office assign the month to an instructor. */
  instructorOptions?: InstructorOption[];
  onCancel: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<ModuleDraft>(
    () =>
      initial ?? {
        cohortId: defaultCohortId,
        ...EMPTY,
        position: nextPosition,
        instructorId: defaultInstructorId,
      },
  );
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  // The message the action already put on screen as a toast. Kept out of state on
  // purpose: `reportAction` resolves to a boolean, so the text has to be read from
  // the envelope before it is handed over.
  const lastFailure = useRef<string | null>(null);

  useEffect(() => {
    firstField.current?.focus();
  }, []);

  // Draft work survives an accidental reload: a half-written syllabus entry is
  // exactly the kind of thing the "save is lost" failure mode is about.
  const storageKey = `sob:module-draft:${draft.id ?? "new"}`;
  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      /* private mode: the form still works, it just cannot recover */
    }
  }, [draft, storageKey]);

  const listErrors = useMemo(() => validate(draft), [draft]);

  function set<K extends keyof ModuleDraft>(key: K, value: ModuleDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function submit() {
    const local = validate(draft);
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }
    setErrors({});
    setPending(true);
    setServerError(null);
    lastFailure.current = null;

    const payload = {
      id: draft.id,
      cohortId: draft.cohortId || undefined,
      position: Number(draft.position),
      title: draft.title.trim(),
      short: draft.short.trim(),
      summary: draft.summary.trim(),
      facilitator: draft.facilitator.trim(),
      icon: draft.icon,
      topics: draft.topics.map((line) => line.trim()).filter(Boolean),
      outcomes: draft.outcomes.map((line) => line.trim()).filter(Boolean),
      teach: draft.teach.map((line) => line.trim()).filter(Boolean),
      activities: draft.activities.map((line) => line.trim()).filter(Boolean),
      // `""` is a real value: it unassigns the month. Leaving it out would mean "keep".
      instructorId: draft.instructorId,
      isAssessment: draft.isAssessment,
    };

    // `position_taken` and `inherited` are the two failures an editor can act on,
    // so they also land inline under the field, not only in a toast that expires.
    const envelope = await saveModuleAction(payload).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), null);
    if (envelope?.data && !envelope.data.ok) lastFailure.current = envelope.data.message;
    setPending(false);

    if (!ok) {
      const message = lastFailure.current ?? "The save did not go through. Check your connection and press save again.";
      if (/position/i.test(message)) setErrors((current) => ({ ...current, position: message }));
      setServerError(message);
      return;
    }
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      /* nothing to clean up */
    }
    onCancel();
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-heading">
            {draft.id ? `Edit module ${String(draft.position).padStart(2, "0")}` : "New month"}
          </h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Position decides where it sits in the nine-month track. Saving reorders the student view.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
          aria-label="Close the editor"
        >
          <CircleX className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
        <div>
          <Label htmlFor="m-position">Position</Label>
          <Input
            id="m-position"
            ref={firstField}
            type="number"
            min={1}
            max={24}
            inputMode="numeric"
            value={draft.position}
            onChange={(event) => set("position", Number(event.target.value) || 1)}
            aria-invalid={Boolean(errors.position || serverError)}
          />
          <FieldError>{errors.position}</FieldError>
        </div>
        <div>
          <Label htmlFor="m-title">Title</Label>
          <Input
            id="m-title"
            value={draft.title}
            onChange={(event) => set("title", event.target.value)}
            placeholder="Biodiversity data &amp; collection management"
            maxLength={140}
          />
          <FieldError>{errors.title}</FieldError>
        </div>
      </div>

      <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2">
        <div>
          <Label htmlFor="m-short">Short label</Label>
          <Input
            id="m-short"
            value={draft.short}
            onChange={(event) => set("short", event.target.value)}
            placeholder="Data management"
            maxLength={40}
          />
          <FieldError>{errors.short}</FieldError>
        </div>
        <div>
          <Label htmlFor="m-facilitator">Facilitator</Label>
          {instructorOptions && instructorOptions.length > 0 ? (
            <InstructorCombobox
              value={draft.facilitator}
              instructorId={draft.instructorId}
              options={instructorOptions}
              onChange={(name, id) => {
                set("facilitator", name);
                set("instructorId", id);
              }}
            />
          ) : (
            <Input
              id="m-facilitator"
              value={draft.facilitator}
              onChange={(event) => set("facilitator", event.target.value)}
              placeholder="Dr Amara Okonkwo"
              maxLength={120}
            />
          )}
          <FieldError>{errors.facilitator}</FieldError>
        </div>
      </div>

      <div className="mt-3.5">
        <Label htmlFor="m-summary">Summary</Label>
        <Textarea
          id="m-summary"
          rows={4}
          value={draft.summary}
          onChange={(event) => set("summary", event.target.value)}
          placeholder="What the month covers and what a student leaves it able to do."
          maxLength={1200}
        />
        <p className="mt-1 text-[11.5px] text-muted-foreground">{draft.summary.length}/1200</p>
        <FieldError>{errors.summary}</FieldError>
      </div>

      <IconPicker value={draft.icon} onChange={(icon) => set("icon", icon)} />

      {instructorOptions && instructorOptions.length > 0 ? (
        <p className="mt-2 text-[11.5px] text-muted-foreground">
          {draft.instructorId
            ? `Assigned to ${instructorOptions.find((p) => p.id === draft.instructorId)?.name ?? "an instructor"} — they can edit this month from the instructor workspace.`
            : "Pick an instructor from the list above to give them edit access, or type a custom facilitator name."}
        </p>
      ) : null}

      <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
        <LineList
          id="m-topics"
          label="Topics"
          hint="One per line. Up to 20."
          values={draft.topics}
          max={20}
          onChange={(topics) => set("topics", topics)}
        />
        <LineList
          id="m-outcomes"
          label="Learning outcomes"
          hint="One per line, written as something a student can do. Up to 12."
          values={draft.outcomes}
          max={12}
          onChange={(outcomes) => set("outcomes", outcomes)}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
        <LineList
          id="m-teach"
          label="What you teach"
          hint="Facilitator guide: the content of the session. One point per line."
          values={draft.teach}
          max={12}
          onChange={(teach) => set("teach", teach)}
        />
        <LineList
          id="m-activities"
          label="Applied activity"
          hint="Facilitator guide: what learners do in the second hour. One per line."
          values={draft.activities}
          max={12}
          onChange={(activities) => set("activities", activities)}
        />
      </div>

      <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 rounded-xl bg-surface px-3 py-2.5">
        <input
          type="checkbox"
          checked={draft.isAssessment}
          onChange={(event) => set("isAssessment", event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--accent)]"
        />
        <span className="min-w-0 text-[12.5px] leading-snug text-fg">
          This is an assessment month
          <span className="block text-[11.5px] text-muted-foreground">
            Shown as “Assessment 1/2” or “Final exam” rather than a module number.
          </span>
        </span>
      </label>

      {serverError ? (
        <Note tone="danger" icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          {serverError}
        </Note>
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
          {pending ? "Saving…" : draft.id ? "Save the month" : "Add this month"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="press inline-flex h-11 items-center rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
        >
          Cancel
        </button>
        {draft.id ? null : (
          <span className="text-[11.5px] text-muted-foreground">Nothing is written until you press save.</span>
        )}
      </div>
    </div>
  );
}

/**
 * The picker lists registry keys, not components. A Server Component cannot hand a
 * function to a Client Component, and the stored field is a string for the same
 * reason — so the chip resolves the key here, where rendering is allowed.
 */
function IconPicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const active = isArtKey(value) ? value : "books";
  return (
    <fieldset className="mt-4">
      <legend className="text-[12px] font-semibold text-heading">Illustration</legend>
      <p className="mt-0.5 text-[11.5px] text-muted-foreground">
        Drawn inline, so it recolours with the card and scales with the text.
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ART_KEYS.map((key) => {
          const selected = key === active;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-pressed={selected}
              className={`press inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11.5px] font-semibold transition-colors ${
                selected
                  ? "border-accent bg-accent text-accent-contrast"
                  : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
              }`}
            >
              <span className={selected ? "h-4 w-4 shrink-0" : "h-4 w-4 shrink-0 text-[color:var(--tint,var(--accent))]"} aria-hidden="true">
                <Art art={key} />
              </span>
              {ART_LABELS[key]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function LineList({
  id,
  label,
  hint,
  values,
  max,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  values: string[];
  max: number;
  onChange: (values: string[]) => void;
}) {
  const text = values.join("\n");
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={5}
        value={text}
        onChange={(event) => onChange(event.target.value.split("\n").slice(0, max))}
        placeholder={hint}
      />
      <p className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
        <span>{hint}</span>
        <span className="shrink-0 tabular-nums">
          {values.filter((line) => line.trim()).length}/{max}
        </span>
      </p>
    </div>
  );
}

export function NewMonthButton({
  cohortId,
  nextPosition,
  instructorOptions,
}: {
  cohortId: string;
  nextPosition: number;
  instructorOptions?: InstructorOption[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast"
      >
        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Add a month
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        className="w-full max-w-[42rem] max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-0 shadow-2xl backdrop:bg-black/45"
      >
        <ModuleEditor
          initial={{ cohortId, ...EMPTY, position: nextPosition }}
          nextPosition={nextPosition}
          instructorOptions={instructorOptions}
          onCancel={() => setOpen(false)}
        />
      </dialog>
    </>
  );
}

export function EditModuleButton({
  draft,
  instructorOptions,
}: {
  draft: ModuleDraft;
  instructorOptions?: InstructorOption[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
      >
        <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        Edit month
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        className="w-full max-w-[42rem] max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-0 shadow-2xl backdrop:bg-black/45"
      >
        <ModuleEditor
          initial={draft}
          nextPosition={draft.position}
          instructorOptions={instructorOptions}
          onCancel={() => setOpen(false)}
        />
      </dialog>
    </>
  );
}
