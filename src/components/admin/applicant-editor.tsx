"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle, Save } from "lucide-react";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { FileField } from "@/components/apply/file-field";
import { createApplicationAction, updateApplicationAction } from "@/lib/actions/admin-people";
import type { Attachment } from "@/lib/storage/upload-client";
import { useUploadToken } from "@/lib/use-upload-token";
import { QUALIFICATIONS } from "@/lib/validation/application";
import { reportAction } from "@/lib/toast";

/**
 * The office's view of the application form. It records a walk-in or telephone
 * application into the same collection the public wizard writes to, so the
 * review queue, tracking and admission behave identically. Documents are
 * optional here — an applicant at the counter may not have the certificate with
 * them, and the file can be attached later from the edit screen.
 */

export type ApplicantFormValues = {
  id: string;
  ref: string;
  cohortName: string;
  fullName: string;
  email: string;
  phone: string;
  whatsapp: string;
  country: string;
  city: string;
  dob: string;
  qualification: string;
  reason: string;
  note: string;
  olevel: Attachment | null;
  photo: Attachment | null;
};

export type CohortOption = { id: string; name: string; year: number };

export function ApplicantEditor({
  cohorts,
  existing,
}: {
  cohorts: CohortOption[];
  existing?: ApplicantFormValues;
}) {
  const router = useRouter();
  const applicantToken = useUploadToken();
  const [form, setForm] = useState<Omit<ApplicantFormValues, "id" | "ref" | "cohortName">>({
    fullName: existing?.fullName ?? "",
    email: existing?.email ?? "",
    phone: existing?.phone ?? "",
    whatsapp: existing?.whatsapp ?? "",
    country: existing?.country ?? "",
    city: existing?.city ?? "",
    dob: existing?.dob ?? "",
    qualification: existing?.qualification ?? QUALIFICATIONS[0],
    reason: existing?.reason ?? "",
    note: existing?.note ?? "",
    olevel: existing?.olevel ?? null,
    photo: existing?.photo ?? null,
  });
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!existing && !cohortId) {
      setError("Create a cohort first — an application has to belong to one.");
      return;
    }
    setPending(true);
    const payload = { ...form, olevel: strip(form.olevel), photo: strip(form.photo) };
    const envelope = existing
      ? await updateApplicationAction({ ...payload, id: existing.id }).catch(() => null)
      : await createApplicationAction({ ...payload, cohortId }).catch(() => null);
    const result = envelope?.data;
    const ok = await reportAction(
      Promise.resolve(envelope),
      result?.ok && result.data.created ? `Application ${result.data.ref} recorded.` : "Applicant details saved.",
    );
    setPending(false);
    if (!ok || !result?.ok) {
      setError((result && !result.ok && result.message) || "That did not save. Nothing was changed.");
      return;
    }
    router.push(`/admin/applications/${result.data.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {existing ? (
          <div className="sm:col-span-2 rounded-2xl border border-border bg-surface-2 px-3.5 py-2.5 text-[12.5px] text-muted-foreground">
            Reference <b className="text-heading">{existing.ref}</b> · {existing.cohortName}. The cohort and
            reference cannot change after the application exists.
          </div>
        ) : (
          <div className="sm:col-span-2">
            <Label htmlFor="applicant-cohort">Cohort</Label>
            <Select
              id="applicant-cohort"
              value={cohortId}
              onChange={(event) => setCohortId(event.target.value)}
              required
            >
              {cohorts.map((cohort) => (
                <option key={cohort.id} value={cohort.id}>
                  {cohort.name} · {cohort.year}
                </option>
              ))}
            </Select>
            {cohorts.length === 0 ? (
              <FieldError>No cohort exists yet. Create one on the cohorts screen first.</FieldError>
            ) : null}
          </div>
        )}

        <Field label="Full name" htmlFor="applicant-name">
          <Input
            id="applicant-name"
            value={form.fullName}
            onChange={(event) => set("fullName", event.target.value)}
            autoComplete="name"
            required
            maxLength={120}
          />
        </Field>
        <Field label="Email" htmlFor="applicant-email">
          <Input
            id="applicant-email"
            type="email"
            value={form.email}
            onChange={(event) => set("email", event.target.value)}
            autoComplete="email"
            required
            maxLength={160}
          />
        </Field>
        <Field label="Phone" htmlFor="applicant-phone">
          <Input
            id="applicant-phone"
            value={form.phone}
            onChange={(event) => set("phone", event.target.value)}
            placeholder="+234 803 000 0000"
            autoComplete="tel"
            required
          />
        </Field>
        <Field label="WhatsApp (optional)" htmlFor="applicant-whatsapp">
          <Input
            id="applicant-whatsapp"
            value={form.whatsapp}
            onChange={(event) => set("whatsapp", event.target.value)}
            placeholder="+234 803 000 0000"
          />
        </Field>
        <Field label="Country" htmlFor="applicant-country">
          <Input
            id="applicant-country"
            value={form.country}
            onChange={(event) => set("country", event.target.value)}
            autoComplete="country-name"
            required
            maxLength={60}
          />
        </Field>
        <Field label="City" htmlFor="applicant-city">
          <Input
            id="applicant-city"
            value={form.city}
            onChange={(event) => set("city", event.target.value)}
            autoComplete="address-level2"
            required
            maxLength={60}
          />
        </Field>
        <Field label="Date of birth" htmlFor="applicant-dob">
          <Input
            id="applicant-dob"
            type="date"
            value={form.dob}
            onChange={(event) => set("dob", event.target.value)}
            required
          />
        </Field>
        <Field label="Highest qualification" htmlFor="applicant-qualification">
          <Select
            id="applicant-qualification"
            value={form.qualification}
            onChange={(event) => set("qualification", event.target.value)}
          >
            {QUALIFICATIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Label htmlFor="applicant-reason">Why they want to study biodiversity</Label>
          <Textarea
            id="applicant-reason"
            value={form.reason}
            onChange={(event) => set("reason", event.target.value)}
            minLength={80}
            maxLength={2000}
            required
            className="min-h-36"
          />
          <p className="mt-1.5 text-[11.5px] text-muted-foreground">
            Take this down in their own words. At least 80 characters — the panel reads it as written.
          </p>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="applicant-note">Office note (optional)</Label>
          <Input
            id="applicant-note"
            value={form.note}
            onChange={(event) => set("note", event.target.value)}
            maxLength={600}
            placeholder="Recorded from the paper form received at the office"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FileField
          name="admin-olevel"
          label="Secondary school certificate"
          kind="olevel"
          hint="Optional at the counter — it can be attached before or after saving."
          applicantToken={applicantToken}
          value={form.olevel}
          onChange={(next) => set("olevel", next)}
        />
        <FileField
          name="admin-photo"
          label="Passport photograph"
          kind="passport"
          hint="Optional at the counter — a clear passport photograph."
          applicantToken={applicantToken}
          value={form.photo}
          onChange={(next) => set("photo", next)}
        />
      </div>

      {error ? <Note tone="danger">{error}</Note> : null}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={pending}
          className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
          {pending ? "Saving…" : existing ? "Save changes" : "Record application"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Cancel
        </button>
      </div>
    </form>
  );
}

function strip(attachment: Attachment | null) {
  if (!attachment?.key) return null;
  return {
    key: attachment.key,
    filename: attachment.filename,
    mime: attachment.mime,
    bytes: attachment.bytes,
  };
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}
