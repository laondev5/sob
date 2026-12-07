"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Award, CircleCheck, LoaderCircle, Mail, CirclePause, Send, UserCheck, CircleX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { decideApplicationAction } from "@/lib/actions/applications";
import { reportAction } from "@/lib/toast";

type Decision = "admitted" | "rejected" | "waitlisted" | "shortlisted" | "under_review";

const OPTIONS: { key: Decision; label: string; hint: string; icon: typeof Award; ring: string }[] = [
  { key: "admitted", label: "Admit", hint: "Mints a registration number and emails an activation link.", icon: UserCheck, ring: "border-success bg-success-soft" },
  { key: "shortlisted", label: "Shortlist", hint: "Keep it in front of the panel without deciding yet.", icon: Award, ring: "border-accent bg-accent-soft" },
  { key: "waitlisted", label: "Waitlist", hint: "Offer a place only if an admitted candidate declines.", icon: CirclePause, ring: "border-warning bg-warning-soft" },
  { key: "rejected", label: "Not selected", hint: "Sends the polite decline. Add a line — it is read.", icon: CircleX, ring: "border-danger bg-danger-soft" },
];

export function DecisionPanel({
  applicationId,
  refNumber,
  fullName,
  status,
  note,
  regId,
}: {
  applicationId: string;
  refNumber: string;
  fullName: string;
  status: string;
  note: string;
  regId: string | null;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<Decision | null>(null);
  const [message, setMessage] = useState(note);
  const [notify, setNotify] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ decision: Decision; regId: string | null } | null>(null);

  async function send() {
    if (!choice) {
      setError("Choose what you are deciding first.");
      return;
    }
    setError(null);
    setPending(true);
    const ok = await reportAction(
      decideApplicationAction({
        applicationId,
        decision: choice,
        note: message.trim() || undefined,
        notify,
      }),
      null,
    );
    setPending(false);
    if (ok) {
      setDone({ decision: choice, regId: choice === "admitted" ? "Minting…" : null });
      router.refresh();
    }
  }

  if (done) {
    return (
      <Card className="p-5">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-success-soft text-success">
          <CircleCheck className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <p className="mt-3 text-[13.5px] font-semibold text-heading">Recorded</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
          {fullName} is marked “{done.decision.replace("_", " ")}”.
          {done.decision === "admitted"
            ? " The activation link is on its way to their email address."
            : notify
              ? " They have been emailed."
              : " No email was sent."}
        </p>
        <button
          type="button"
          onClick={() => {
            setDone(null);
            setChoice(null);
          }}
          className="press mt-4 inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
        >
          Change the decision
        </button>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <CardHeader className="mb-4">
        <CardTitle>Decision</CardTitle>
        <Badge tone="neutral">Now: {status.replace("_", " ")}</Badge>
      </CardHeader>

      {regId ? (
        <p className="mb-3.5 rounded-xl bg-success-soft px-3 py-2 text-[12px] font-semibold text-success">
          Registration {regId} already issued
        </p>
      ) : null}

      <div className="space-y-2">
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = choice === option.key;
          return (
            <button
              key={option.key}
              type="button"
              onClick={() => setChoice(option.key)}
              aria-pressed={active}
              className={`press flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${
                active ? option.ring : "border-border bg-surface hover:border-accent"
              }`}
            >
              <span
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  active ? "bg-surface" : "bg-surface-2 text-muted-foreground"
                }`}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-heading">{option.label}</span>
                <span className="block text-[11.5px] leading-snug text-muted-foreground">{option.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        <Label htmlFor="note">Note to the applicant</Label>
        <Textarea
          id="note"
          rows={4}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Shown on their tracking page and included in the email."
          maxLength={1200}
        />
        <p className="mt-1 text-[11.5px] text-muted-foreground">{message.length}/1200</p>
      </div>

      <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5">
        <input
          type="checkbox"
          checked={notify}
          onChange={(event) => setNotify(event.target.checked)}
          className="h-4 w-4 shrink-0 accent-[color:var(--accent)]"
        />
        <span className="min-w-0 text-[12.5px] text-fg">
          <Mail className="mr-1.5 inline h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
          Email {refNumber}&rsquo;s applicant as well
        </span>
      </label>

      <FieldError>{error}</FieldError>

      <button
        type="button"
        onClick={() => void send()}
        disabled={pending || !choice}
        className="press mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
      >
        {pending ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        )}
        {pending ? "Recording…" : "Record this decision"}
      </button>
      <p className="mt-2 text-[11.5px] leading-snug text-muted-foreground">
        Every decision is written to the audit log with your name and the time.
      </p>
    </Card>
  );
}
