"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle, Save, Send } from "lucide-react";
import { Input, Label, Select } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import { inviteStudentAction, updateStudentAction } from "@/lib/actions/admin-people";
import type { StudentDoc } from "@/lib/db/types";
import { reportAction } from "@/lib/toast";
import type { CohortOption } from "@/components/admin/applicant-editor";

/**
 * Editing an enrolled student and inviting a new one. The two are separate
 * because they are different operations: an edit writes to a row that exists,
 * while an invitation mints a registration number and waits for the person to
 * choose a password. Nothing here can create a student row directly — activation
 * does that, from the session the student creates themselves.
 */

const STATUSES: Array<{ key: StudentDoc["status"]; label: string; blurb: string }> = [
  { key: "active", label: "Active", blurb: "On the timetable, markable, portal open." },
  { key: "suspended", label: "Suspended", blurb: "Kept on file, removed from active rosters and reminders." },
  { key: "withdrawn", label: "Withdrawn", blurb: "Left the programme. The record and results stay readable." },
  { key: "graduated", label: "Graduated", blurb: "Completed. Results and certificate are final." },
];

export function StudentEditor({
  userId,
  regId: initialRegId,
  fullName: initialName,
  email: initialEmail,
  cohortId: initialCohort,
  status: initialStatus,
  cohorts,
}: {
  userId: string;
  regId: string;
  fullName: string;
  email: string;
  cohortId: string;
  status: StudentDoc["status"];
  cohorts: CohortOption[];
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [regId, setRegId] = useState(initialRegId);
  const [cohortId, setCohortId] = useState(initialCohort);
  const [status, setStatus] = useState<StudentDoc["status"]>(initialStatus);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusCopy = STATUSES.find((row) => row.key === status)?.blurb ?? "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const envelope = await updateStudentAction({
      userId,
      fullName,
      email,
      regId,
      cohortId,
      status,
    }).catch(() => null);
    const result = envelope?.data;
    const ok = await reportAction(Promise.resolve(envelope), "Student record saved.");
    setPending(false);
    if (!ok || !result?.ok) {
      setError((result && !result.ok && result.message) || "That did not save. Nothing was changed.");
      return;
    }
    router.push(`/admin/students/${userId}`);
    router.refresh();
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="student-name">
          <Input id="student-name" value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={120} />
        </Field>
        <Field label="Email (sign-in address)" htmlFor="student-email">
          <Input
            id="student-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            maxLength={160}
          />
        </Field>
        <Field label="Registration number" htmlFor="student-reg">
          <Input id="student-reg" value={regId} onChange={(event) => setRegId(event.target.value)} required maxLength={60} />
        </Field>
        <Field label="Cohort" htmlFor="student-cohort">
          <Select id="student-cohort" value={cohortId} onChange={(event) => setCohortId(event.target.value)}>
            {cohorts.map((cohort) => (
              <option key={cohort.id} value={cohort.id}>
                {cohort.name} · {cohort.year}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Label htmlFor="student-status">Status</Label>
          <Select
            id="student-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as StudentDoc["status"])}
          >
            {STATUSES.map((row) => (
              <option key={row.key} value={row.key}>
                {row.label}
              </option>
            ))}
          </Select>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{statusCopy}</p>
        </div>
      </div>

      <Note tone="info">
        The email is the address the student signs in with, so changing it updates the account and every roster.
        Attendance, submissions and results are not touched. A registration number printed on an issued
        certificate cannot be changed until that certificate is revoked.
      </Note>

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
          {pending ? "Saving…" : "Save changes"}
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

export function StudentInvite({
  cohorts,
  defaultCohortId,
}: {
  cohorts: CohortOption[];
  defaultCohortId?: string;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [cohortId, setCohortId] = useState(defaultCohortId ?? cohorts[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ regId: string; email: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!cohortId) {
      setError("Create a cohort first — a student has to belong to one.");
      return;
    }
    setPending(true);
    const envelope = await inviteStudentAction({ fullName, email, cohortId }).catch(() => null);
    const result = envelope?.data;
    const ok = await reportAction(
      Promise.resolve(envelope),
      result?.ok ? `Invitation sent to ${email}.` : "Invitation sent.",
    );
    setPending(false);
    if (!ok || !result?.ok) {
      setError((result && !result.ok && result.message) || "That did not send. Nothing was created.");
      return;
    }
    setSent({ regId: result.data.regId, email });
    router.refresh();
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <Note tone="success">
          <b>{sent.regId}</b> was reserved and an activation link was emailed to {sent.email}. The student
          appears under <b>Invited</b> on the roster until they choose a password; the link expires in 14 days.
        </Note>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => router.push("/admin/students?status=invited")}
            className="press inline-flex h-11 items-center rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
          >
            See invitations
          </button>
          <button
            type="button"
            onClick={() => {
              setSent(null);
              setFullName("");
              setEmail("");
            }}
            className="press inline-flex h-11 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading"
          >
            Invite another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="invite-name">
          <Input id="invite-name" value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={120} />
        </Field>
        <Field label="Email" htmlFor="invite-email">
          <Input
            id="invite-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            maxLength={160}
          />
        </Field>
        <div className="sm:col-span-2">
          <Label htmlFor="invite-cohort">Cohort</Label>
          <Select id="invite-cohort" value={cohortId} onChange={(event) => setCohortId(event.target.value)}>
            {cohorts.map((cohort) => (
              <option key={cohort.id} value={cohort.id}>
                {cohort.name} · {cohort.year}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <Note tone="info">
        This does not create a student record. It reserves a registration number and emails a single-use
        activation link; the student chooses their own password, and the roster row appears when they do.
      </Note>

      {error ? <Note tone="danger">{error}</Note> : null}

      <button
        type="submit"
        disabled={pending}
        className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-60"
      >
        {pending ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        )}
        {pending ? "Sending…" : "Send invitation"}
      </button>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}
