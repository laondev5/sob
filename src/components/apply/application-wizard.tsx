"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CircleExclamationPoint,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  ClipboardList,
  LoaderCircle,
  MapPin,
  Save,
  ShieldCheck,
  Upload,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Art, Sparkle } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Reveal } from "@/components/ui/motion";
import { FileField } from "@/components/apply/file-field";
import { DocumentPreview } from "@/components/apply/document-preview";
import { submitApplicationAction } from "@/lib/actions/applications";
import { ERROR_DURATION } from "@/lib/toast";
import { QUALIFICATIONS, applicationSchema } from "@/lib/validation/application";
import type { z } from "zod";
import { useUploadToken } from "@/lib/use-upload-token";

type Values = Omit<z.infer<typeof applicationSchema>, "dob"> & {
  dob: string;
  idempotencyKey?: string;
};

type StoredAttachment = { key: string; filename: string; mime: string; bytes: number; uploadedAt: string };

const EMPTY_ATTACHMENT: StoredAttachment = { key: "", filename: "", mime: "", bytes: 0, uploadedAt: "" };

/**
 * A draft is JSON from localStorage, so every field is suspect. Only an object
 * that looks like a real uploaded file is restored; anything else is treated as
 * "no file yet" rather than being handed to the form as truth.
 */
function restorableAttachment(raw: unknown): StoredAttachment | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<StoredAttachment>;
  if (typeof row.key !== "string" || row.key.length < 20) return null;
  if (typeof row.filename !== "string" || !row.filename) return null;
  return {
    key: row.key,
    filename: row.filename,
    mime: typeof row.mime === "string" ? row.mime : "application/octet-stream",
    bytes: typeof row.bytes === "number" && row.bytes > 0 ? row.bytes : 0,
    uploadedAt: typeof row.uploadedAt === "string" ? row.uploadedAt : "",
  };
}

const DRAFT_KEY = "sob.apply.draft.v1";
const STEPS = [
  { id: 1, label: "About you", icon: UserRound, fields: ["fullName", "email", "phone", "whatsapp"] as const },
  { id: 2, label: "Where you are", icon: MapPin, fields: ["country", "city", "dob"] as const },
  { id: 3, label: "Your background", icon: ClipboardList, fields: ["qualification", "reason"] as const },
  { id: 4, label: "Documents", icon: Upload, fields: ["olevel", "photo"] as const },
  { id: 5, label: "Review", icon: ShieldCheck, fields: ["consent"] as const },
];

export function ApplicationWizard({ closesOn }: { closesOn: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const applicantToken = useUploadToken();
  const [step, setStep] = useState(() => {
    const raw = Number(params.get("step"));
    return Number.isFinite(raw) && raw >= 1 && raw <= STEPS.length ? raw : 1;
  });
  const [hadDraft, setHadDraft] = useState(false);
  const [draftRead, setDraftRead] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ ref: string } | null>(null);
  const [olvel, setOlevel] = useState<StoredAttachment | null>(null);
  const [photo, setPhoto] = useState<StoredAttachment | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    register,
    handleSubmit,
    trigger,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(applicationSchema) as never,
    mode: "onBlur",
    defaultValues: { consent: undefined as never },
  });

  const values = watch();

  // Restoring the draft happens in an effect, never in the initial state, so the
  // first render is identical on server and client.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<Values>;
      const { olevel: o, photo: p, ...rest } = draft;
      // An upload is content: someone who attached their certificate and was
      // interrupted typed nothing, and discarding that draft threw the documents away.
      const hasContent = Boolean(draft.fullName || draft.email || draft.reason || o?.key || p?.key);
      if (!hasContent) return;
      // The attachments live in their own state — that is what the review step and
      // the step gate read — so restoring the form values alone left a reloaded
      // wizard claiming both documents were missing while the draft held their keys.
      const restoredOlevel = restorableAttachment(o);
      const restoredPhoto = restorableAttachment(p);
      setOlevel(restoredOlevel);
      setPhoto(restoredPhoto);
      setValue("olevel", (restoredOlevel ?? EMPTY_ATTACHMENT) as never);
      setValue("photo", (restoredPhoto ?? EMPTY_ATTACHMENT) as never);
      for (const [key, value] of Object.entries(rest)) {
        if (value !== undefined) setValue(key as keyof Values, value as never, { shouldDirty: false });
      }
      setHadDraft(true);
    } catch {
      /* A corrupt draft is not worth an error banner — start clean. */
    } finally {
      // Until the draft has been read, the autosave would write the empty initial
      // form over it on the first debounce — which is how a reload erased uploads.
      setDraftRead(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Both effects run on null too: removing a file has to clear the form value as
  // well as the state, or the form keeps submitting a key the applicant deleted.
  useEffect(() => {
    setValue("olevel", (olvel ?? EMPTY_ATTACHMENT) as never, { shouldValidate: true });
  }, [olvel, setValue]);
  useEffect(() => {
    setValue("photo", (photo ?? EMPTY_ATTACHMENT) as never, { shouldValidate: true });
  }, [photo, setValue]);

  // Autosave, debounced: typing a 400-word answer should not write on every key.
  useEffect(() => {
    if (!applicantToken || !draftRead) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ ...getValues(), olevel: olvel, photo }),
        );
      } catch {
        /* quota or private mode */
      }
    }, 600);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [values, olvel, photo, applicantToken, getValues, draftRead]);

  useEffect(() => {
    const url = step === 1 ? "?" : `?step=${step}`;
    window.history.replaceState(null, "", url);
  }, [step]);

  const current = STEPS[step - 1];

  const next = useCallback(async () => {
    const fields = [...current.fields, ...(step === 4 ? [] : [])] as (keyof Values)[];
    const valid = await trigger(fields, { shouldFocus: true });
    if (!valid) return;
    if (step === 4 && (!olvel?.key || !photo?.key)) {
      toast.error("Both documents are required before you can continue.", { duration: ERROR_DURATION });
      return;
    }
    setStep((s) => Math.min(STEPS.length, s + 1));
    router.refresh();
  }, [current.fields, step, olvel, photo, trigger, router]);

  const back = () => setStep((s) => Math.max(1, s - 1));

  const onSubmit = handleSubmit(async (formValues) => {
    setSubmitting(true);
    try {
      const result = await submitApplicationAction({
        ...formValues,
        whatsapp: formValues.whatsapp || "",
        olevel: (olvel ?? formValues.olevel) as never,
        photo: (photo ?? formValues.photo) as never,
        consent: true,
        idempotencyKey: crypto.randomUUID?.() ?? String(Date.now()),
        applicantToken,
      } as never);
      const payload = result?.data;
      if (payload?.ok) {
        setSubmitted({ ref: payload.data.ref });
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          /* ignore */
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      toast.error(payload && !payload.ok ? payload.message : "Your application did not reach us.", {
        duration: ERROR_DURATION,
      });
    } finally {
      setSubmitting(false);
    }
  });

  if (submitted) return <Submitted ref={submitted.ref} />;

  return (
    <div className="grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="relative overflow-hidden rounded-[22px] border border-border bg-surface p-4 shadow-panel">
          <Sparkle className="right-4 top-4 h-4 w-4" />
          <p className="eyebrow">Application</p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Closes {closesOn}. Your answers save themselves as you type.
          </p>
          <ol className="mt-4 space-y-1">
            {STEPS.map((item) => {
              const done = item.id < step;
              const active = item.id === step;
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={item.id > step}
                    onClick={() => setStep(item.id)}
                    className={`press flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors ${
                      active
                        ? "bg-accent-soft font-semibold text-heading"
                        : done
                          ? "text-heading hover:bg-surface-2"
                          : "text-muted-foreground"
                    } ${item.id > step ? "cursor-not-allowed opacity-60" : ""}`}
                    aria-current={active ? "step" : undefined}
                  >
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                        done ? "bg-success text-success-contrast" : active ? "bg-accent text-accent-contrast" : "bg-surface-2"
                      }`}
                      aria-hidden="true"
                    >
                      {done ? <Check className="h-4 w-4" strokeWidth={2.4} /> : <Icon className="h-4 w-4" strokeWidth={1.9} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {hadDraft ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[11.5px] text-muted-foreground">
              <Save className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              We restored what you had already typed.
            </p>
          ) : null}
        </div>
      </aside>

      <form onSubmit={onSubmit} className="min-w-0">
        <Reveal>
          <div className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-7">
            <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 text-chroma-leaf-soft opacity-60">
              <Art art="books" />
            </span>
            <div className="relative z-10">
              <Badge tone="neutral">Step {step} of {STEPS.length}</Badge>
              <h2 className="mt-2.5 text-[1.45rem] leading-tight">{heading(step)}</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">{subheading(step)}</p>

              <div className="mt-5 space-y-4">
                {step === 1 ? (
                  <>
                    <Text name="fullName" label="Full name" hint="Exactly as it appears on your O'Level certificate." register={register} error={errors.fullName?.message} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Text name="email" label="Email address" type="email" autoComplete="email" register={register} error={errors.email?.message} />
                      <Text name="phone" label="Phone" placeholder="+234 803 000 0000" register={register} error={errors.phone?.message} />
                    </div>
                    <Text name="whatsapp" label="WhatsApp number" hint="Optional — we use it only for class reminders." placeholder="+234 803 000 0000" register={register} error={errors.whatsapp?.message} />
                  </>
                ) : null}

                {step === 2 ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Text name="country" label="Country" register={register} error={errors.country?.message} />
                    <Text name="city" label="City" register={register} error={errors.city?.message} />
                    <Text name="dob" label="Date of birth" type="date" register={register} error={errors.dob?.message} />
                  </div>
                ) : null}

                {step === 3 ? (
                  <>
                    <div>
                      <Label htmlFor="qualification">Highest qualification</Label>
                      <select
                        id="qualification"
                        {...register("qualification")}
                        className="mt-1.5 h-11 w-full rounded-xl border border-border bg-surface px-3 text-[13.5px] text-fg focus:border-accent focus:outline-none"
                      >
                        <option value="">Select one…</option>
                        {QUALIFICATIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                      <FieldError>{errors.qualification?.message}</FieldError>
                    </div>
                    <div>
                      <Label htmlFor="reason">Why do you want to study biodiversity?</Label>
                      <Textarea
                        id="reason"
                        rows={7}
                        {...register("reason")}
                        placeholder="What you have done, what you want to do with this, and what drawn you to the School."
                      />
                      <div className="mt-1 flex items-center justify-between gap-3">
                        <FieldError>{errors.reason?.message}</FieldError>
                        <span className="shrink-0 text-[11.5px] text-muted-foreground">
                          {(values.reason ?? "").length}/2000
                        </span>
                      </div>
                    </div>
                  </>
                ) : null}

                {step === 4 ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FileField
                      name="olevel"
                      label="O'Level certificate"
                      kind="olevel"
                      hint="PDF or a clear photo of the certificate or result slip"
                      applicantToken={applicantToken}
                      value={olvel}
                      onChange={setOlevel}
                    />
                    <FileField
                      name="photo"
                      label="Passport photograph"
                      kind="passport"
                      hint="Plain background, face clearly visible"
                      applicantToken={applicantToken}
                      value={photo}
                      onChange={setPhoto}
                    />
                  </div>
                ) : null}

                {step === 5 ? (
                  <Review
                    values={values}
                    documents={[
                      { label: "O'Level certificate", doc: olvel },
                      { label: "Passport photograph", doc: photo },
                    ]}
                    applicantToken={applicantToken}
                    consentError={errors.consent?.message}
                    register={register}
                  />
                ) : null}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-5">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={back}
                    className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
                  >
                    <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    Back
                  </button>
                ) : null}
                {step < STEPS.length ? (
                  <button
                    type="button"
                    onClick={() => void next()}
                    className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast transition-transform hover:-translate-y-px"
                  >
                    Continue
                    <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast transition-transform hover:-translate-y-px disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                        Sending…
                      </>
                    ) : (
                      <>
                        <BadgeCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                        Submit application
                      </>
                    )}
                  </button>
                )}
                <p className="min-w-0 flex-1 text-[11.5px] leading-snug text-muted-foreground">
                  Step {step} of {STEPS.length} · you can leave this page and come back
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </form>
    </div>
  );
}

function Text({
  name,
  label,
  hint,
  error,
  register,
  type = "text",
  placeholder,
  autoComplete,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  register: ReturnType<typeof useForm<Values>>["register"];
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      {hint ? <p className="mt-0.5 text-[11.5px] text-muted-foreground">{hint}</p> : null}
      <Input id={name} type={type} placeholder={placeholder} autoComplete={autoComplete} {...(register(name as keyof Values) as object)} />
      <FieldError>{error}</FieldError>
    </div>
  );
}

function Review({
  values,
  documents,
  applicantToken,
  consentError,
  register,
}: {
  values: Values;
  documents: { label: string; doc: StoredAttachment | null }[];
  applicantToken: string;
  consentError?: string;
  register: ReturnType<typeof useForm<Values>>["register"];
}) {
  const rows = [
    ["Name", values.fullName],
    ["Email", values.email],
    ["Phone", values.phone],
    ["Where", [values.city, values.country].filter(Boolean).join(", ")],
    ["Born", values.dob],
    ["Qualification", values.qualification],
  ] as const;
  return (
    <div className="space-y-4">
      <dl className="grid gap-x-5 gap-y-2.5 rounded-2xl border border-border bg-surface-2 p-4 sm:grid-cols-2">
        {rows.map(([key, value]) => (
          <div key={key} className="min-w-0">
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{key}</dt>
            <dd className="truncate text-[13px] font-semibold text-heading">{value || "—"}</dd>
          </div>
        ))}
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Your answer</dt>
          <dd className="mt-0.5 line-clamp-4 text-[12.5px] leading-relaxed text-fg">{values.reason || "—"}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Documents</dt>
          <dd className="mt-1.5 space-y-1.5">
            {documents.map(({ label, doc }) =>
              doc ? (
                <div key={label} className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="min-w-[8.5rem] text-muted-foreground">{label}</span>
                  <DocumentPreview attachment={doc} applicantToken={applicantToken} variant="chip" />
                  <span className="text-[11.5px] text-muted-foreground">— check it opens</span>
                </div>
              ) : (
                <div key={label} className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="min-w-[8.5rem] text-muted-foreground">{label}</span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-danger-soft px-2.5 py-1 text-[12px] text-danger">
                    <CircleExclamationPoint className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    Missing
                  </span>
                </div>
              ),
            )}
          </dd>
        </div>
      </dl>
      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-surface p-4">
        <input
          type="checkbox"
          className="mt-0.5 h-4.5 w-4.5 shrink-0 accent-[color:var(--accent)]"
          {...(register("consent") as object)}
        />
        <span className="min-w-0 text-[12.5px] leading-relaxed text-fg">
          I confirm the details above are accurate and I give PIGD permission to process this
          application and the documents attached to it.
        </span>
      </label>
      {/* Outside the <label> deliberately: a link inside a label activates the control it
          wraps, so an applicant opening the policy would have ticked their own consent. */}
      <p className="text-[12px] leading-relaxed text-muted-foreground">
        Processing works exactly as set out in our{" "}
        <Link
          href="/privacy"
          className="font-semibold text-accent-strong underline underline-offset-4"
        >
          privacy notice
        </Link>
        , and the application is governed by the{" "}
        <Link
          href="/terms"
          className="font-semibold text-accent-strong underline underline-offset-4"
        >
          terms of use
        </Link>
        .
      </p>
      <FieldError>{consentError}</FieldError>
    </div>
  );
}

function Submitted({ ref }: { ref: string }) {
  return (
    <Reveal>
      <div className="relative mx-auto max-w-[46rem] overflow-hidden rounded-[24px] border border-border bg-surface p-6 text-center shadow-panel sm:p-9">
        <Sparkle className="left-[12%] top-8 h-4 w-4" />
        <Sparkle className="right-[16%] top-16 h-6 w-6" style={{ animationDelay: "0.9s" }} />
        <span className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-success-soft text-success">
          <BadgeCheck className="h-8 w-8" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-[1.6rem] leading-tight">Your application is with the panel</h2>
        <p className="mx-auto mt-2 max-w-[42ch] text-[13.5px] leading-relaxed text-muted-foreground">
          Keep this reference. We emailed it to you as well, and you will need it — together with your
          email address — to check your status.
        </p>
        <p className="mx-auto mt-4 w-fit rounded-2xl border border-border bg-surface-2 px-5 py-3 font-display text-[1.5rem] tracking-[0.06em] text-heading">
          {ref}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={`/track?ref=${encodeURIComponent(ref)}`}
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
          >
            Track this application
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </Link>
          <Link
            href="/programme"
            className="press inline-flex h-11 items-center rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            Read the curriculum
          </Link>
        </div>
      </div>
    </Reveal>
  );
}

function heading(step: number) {
  return (
    ["Tell us who is applying", "Where you are writing from", "Your background and intent", "Your documents", "Check and send"][step - 1]
  );
}

function subheading(step: number) {
  return useMemo(
    () =>
      [
        "We write back to this address, so check it twice.",
        "Classes are live and online, and we plan the calendar around where our students are.",
        "There is no wrong answer here — the panel reads these before it reads your certificate.",
        "Both are required. A clear photograph of the original is acceptable.",
        "Nothing is sent until you press the button, and everything is saved on this page until then.",
      ][step - 1],
    [step],
  );
}
