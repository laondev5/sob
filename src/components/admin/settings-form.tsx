"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { CircleExclamationPoint, LoaderCircle, Save } from "lucide-react";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { saveSettingsAction } from "@/lib/actions/settings";
import { reportAction } from "@/lib/toast";

/**
 * The programme switches. Fields are rendered from `fields` — the same descriptor
 * list the server page reads out of `services/settings.ts` — so a setting added
 * there appears here with its label, hint and downstream effect instead of being
 * hand-written a second time.
 *
 * The zod object mirrors `settingsSchema` (validation/academic.ts). The numbers
 * arrive from `<input type=number>` as strings, hence the coercion.
 */
const formSchema = z.object({
  name: z.string().trim().min(3, "The programme needs a name of at least three characters.").max(120),
  timezone: z.string().trim().min(3, "Name a timezone, e.g. Africa/Lagos.").max(60),
  contactEmail: z
    .string()
    .trim()
    .email("That is not an email address.")
    // The server's cap on this field is 160; the other strings are shorter.
    .max(160, "Contact addresses are capped at 160 characters."),
  checkInOpenMinutes: z.coerce
    .number()
    .int("Whole minutes only.")
    .min(0, "Check-in cannot open before the class by a negative amount.")
    .max(120, "The window is capped at two hours before class."),
  checkInCloseMinutes: z.coerce
    .number()
    .int("Whole minutes only.")
    .min(0, "Check-in cannot close before the class ends by a negative amount.")
    .max(240, "The window is capped at four hours after class."),
});

type Values = z.infer<typeof formSchema>;
type Draft = Record<keyof Values, string>;

/** Same ceilings as `settingsSchema`, applied per key rather than per input kind. */
const MAX_LENGTH: Record<keyof Values, number> = {
  name: 120,
  timezone: 60,
  contactEmail: 160,
  checkInOpenMinutes: 4,
  checkInCloseMinutes: 4,
};

export type SettingFieldInput = {
  key: keyof Values;
  label: string;
  hint: string;
  kind: "text" | "email" | "number" | "timezone";
  effects: string[];
};

/** Field order and string-only values are fixed here; the draft is what the inputs hold. */
function toDraft(v: Values): Draft {
  return {
    name: v.name,
    timezone: v.timezone,
    contactEmail: v.contactEmail,
    checkInOpenMinutes: String(v.checkInOpenMinutes),
    checkInCloseMinutes: String(v.checkInCloseMinutes),
  };
}

/** Numbers compare by value, so `10` and `10.0` are the same window. */
function sameDraft(a: Draft, b: Draft) {
  return (Object.keys(b) as Array<keyof Values>).every((key) => {
    const current = b[key].trim();
    if (key === "checkInOpenMinutes" || key === "checkInCloseMinutes") return Number(current) === Number(a[key]);
    return current === a[key];
  });
}

export function SettingsForm({ initial, fields }: { initial: Values; fields: SettingFieldInput[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  /* Re-seed when the page re-renders with saved values (router.refresh after a
     successful save), otherwise the form stays dirty against a stale baseline and
     invites a second identical write. */
  const saved = toDraft(initial);
  const [baseline, setBaseline] = useState<Draft>(saved);
  if (!sameDraft(baseline, saved)) {
    setBaseline(saved);
    setDraft(saved);
    setTouched(false);
  }

  const parsed = formSchema.safeParse(draft);

  /* Compared against the values the page was rendered with, so a second press of
     save cannot write an identical document and add a noise row to the audit log. */
  const dirty = !sameDraft(baseline, draft);

  const errors: Record<string, string> = {};
  if (touched && !parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !errors[key]) errors[key] = issue.message;
    }
  }

  function set(key: keyof Values, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    setServerError(null);
    if (!parsed.success) return;
    if (!dirty) {
      setServerError("Nothing has changed since the last save, so nothing was written.");
      return;
    }

    setPending(true);
    const payload: Values = {
      name: draft.name.trim(),
      timezone: draft.timezone.trim(),
      contactEmail: draft.contactEmail.trim(),
      checkInOpenMinutes: Number(draft.checkInOpenMinutes),
      checkInCloseMinutes: Number(draft.checkInCloseMinutes),
    };
    const envelope = await saveSettingsAction(payload).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), "Programme settings saved.");
    setPending(false);
    if (!ok) {
      const message =
        (envelope?.data && !envelope.data.ok && envelope.data.message) ||
        "The save did not go through. Nothing you typed is lost — press save again.";
      setServerError(message);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="grid gap-3.5 sm:grid-cols-2">
        {fields.map((field) => {
          const id = `setting-${field.key}`;
          const inputType = field.kind === "number" ? "number" : field.kind === "email" ? "email" : "text";
          return (
            <div key={field.key} className="min-w-0">
              <Label htmlFor={id}>{field.label}</Label>
              <Input
                id={id}
                name={field.key}
                type={inputType}
                value={draft[field.key]}
                onChange={(event) => set(field.key, event.target.value)}
                onBlur={() => setTouched(true)}
                maxLength={MAX_LENGTH[field.key]}
                inputMode={field.kind === "number" ? "numeric" : field.kind === "email" ? "email" : undefined}
                step={field.kind === "number" ? 1 : undefined}
                min={field.kind === "number" ? 0 : undefined}
                aria-invalid={Boolean(errors[field.key])}
                aria-describedby={`${id}-hint`}
                className={field.kind === "number" ? "max-w-[10rem]" : undefined}
              />
              <FieldError>{errors[field.key]}</FieldError>
              <p id={`${id}-hint`} className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                {field.hint}
              </p>
              {field.effects.length > 0 ? (
                <ul className="mt-1 space-y-0.5">
                  {field.effects.map((effect) => (
                    <li
                      key={effect}
                      className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground"
                    >
                      <span aria-hidden="true" className="mt-1 h-1 w-1 shrink-0 rounded-full bg-current" />
                      <span className="min-w-0">{effect}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>

      {serverError ? (
        <Note tone="danger" icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          {serverError}
        </Note>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={pending || !dirty}
          className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {pending ? "Saving…" : "Save settings"}
        </button>
        <span className="text-[11.5px] text-muted-foreground">
          {pending
            ? "Sending…"
            : dirty
              ? "Every change is audited with the value it replaced."
              : "No changes to save."}
        </span>
      </div>
    </form>
  );
}
