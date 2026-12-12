"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CircleCheck, Clock3, LoaderCircle, Mail, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { FieldError, Input, Label } from "@/components/ui/input";
import { trackApplicationAction } from "@/lib/actions/applications";
import { ERROR_DURATION } from "@/lib/toast";
import { trackSchema } from "@/lib/validation/application";
import { formatWat } from "@/lib/utils";
import { z } from "zod";

type Values = z.infer<typeof trackSchema>;

type Found = {
  ref: string;
  fullName: string;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
  decisionNote: string | null;
};

const STAGES = [
  { key: "submitted", label: "Received" },
  { key: "under_review", label: "Under review" },
  { key: "shortlisted", label: "Shortlisted" },
  { key: "decided", label: "Decision" },
] as const;

const OUTCOME: Record<string, { label: string; tone: "success" | "warn" | "danger" | "neutral"; note: string }> = {
  admitted: { label: "Admitted", tone: "success", note: "Check your email for the activation link — it is the fastest way into the portal." },
  rejected: { label: "Not selected this cycle", tone: "danger", note: "The panel reads every application against the places available in the cohort." },
  waitlisted: { label: "Waitlisted", tone: "warn", note: "Places open as admitted students decline. You are contacted in order." },
  shortlisted: { label: "Shortlisted", tone: "warn", note: "Your file is with the panel for a second reading." },
  under_review: { label: "Under review", tone: "neutral", note: "A reviewer is looking at your application now." },
  submitted: { label: "Received", tone: "neutral", note: "Queued for review. Most decisions land within fourteen days." },
};

export function TrackForm({ initialRef, initialEmail }: { initialRef: string; initialEmail: string }) {
  const [result, setResult] = useState<Found | null>(null);
  const [checking, setChecking] = useState(false);

  const {
    register,
    handleSubmit,
    setValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(trackSchema),
    defaultValues: { ref: initialRef, email: initialEmail },
  });

  useEffect(() => {
    if (initialEmail) {
      setValues({ ref: initialRef, email: initialEmail });
    }
  }, [initialEmail, initialRef, setValues]);

  const run = handleSubmit(async (values) => {
    setChecking(true);
    setResult(null);
    try {
      const response = await trackApplicationAction(values);
      const payload = response?.data;
      if (payload?.ok) {
        setResult(payload.data as Found);
        return;
      }
      toast.error(payload && !payload.ok ? payload.message : "That lookup failed.", {
        duration: ERROR_DURATION,
      });
    } catch {
      toast.error("We could not check that reference. Try again in a moment.", {
        duration: ERROR_DURATION,
      });
    } finally {
      setChecking(false);
    }
  });

  const outcome = result ? (OUTCOME[result.status] ?? OUTCOME.submitted) : null;
  const stageIndex = result
    ? result.status === "admitted" || result.status === "rejected" || result.status === "waitlisted"
      ? 3
      : result.status === "shortlisted"
        ? 2
        : result.status === "under_review"
          ? 1
          : 0
    : -1;

  return (
    <div className="grid gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <form onSubmit={run} className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel">
        <p className="eyebrow">Find your file</p>
        <h2 className="mt-1.5 text-[1.25rem] leading-snug">Both details are needed</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
          Your reference number and the email address you applied with. The pair is what keeps other
          people&rsquo;s outcomes private.
        </p>
        <div className="mt-4 space-y-3.5">
          <div>
            <Label htmlFor="ref">Reference number</Label>
            <Input id="ref" placeholder="Cohort2027/A014" autoComplete="off" {...register("ref")} />
            <FieldError>{errors.ref?.message}</FieldError>
          </div>
          <div>
            <Label htmlFor="email">Email address</Label>
            <Input id="email" type="email" placeholder="you@example.com" autoComplete="email" {...register("email")} />
            <FieldError>{errors.email?.message}</FieldError>
          </div>
        </div>
        <button
          type="submit"
          disabled={checking}
          className="press mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-60"
        >
          {checking ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          {checking ? "Looking…" : "Check status"}
        </button>
      </form>

      <div className="min-w-0">
        {!result ? (
          <div className="flex h-full min-h-[16rem] flex-col items-center justify-center rounded-[24px] border border-dashed border-border bg-surface-2 p-6 text-center">
            <Mail className="h-7 w-7 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-[13.5px] font-semibold text-heading">Nothing to show yet</p>
            <p className="mt-1 max-w-[38ch] text-[12.5px] leading-relaxed text-muted-foreground">
              Enter a reference and email and the panel&rsquo;s progress on your application appears here.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={outcome?.tone ?? "neutral"}>{outcome?.label}</Badge>
              <p className="min-w-0 text-[13px] font-semibold text-heading">{result.fullName}</p>
              <p className="ml-auto min-w-0 truncate text-[12px] text-muted-foreground">{result.ref}</p>
            </div>

            <ol className="mt-5 grid gap-2 sm:grid-cols-4">
              {STAGES.map((stage, i) => {
                const reached = i <= stageIndex;
                return (
                  <li key={stage.key} className="min-w-0">
                    <div
                      className={`h-1.5 rounded-full ${reached ? "bg-accent" : "bg-border"}`}
                      aria-hidden="true"
                    />
                    <p
                      className={`mt-1.5 flex items-center gap-1.5 truncate text-[12px] ${
                        reached ? "font-semibold text-heading" : "text-muted-foreground"
                      }`}
                    >
                      {reached ? (
                        <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Clock3 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      {stage.label}
                    </p>
                  </li>
                );
              })}
            </ol>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-surface-2 px-3.5 py-3">
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Submitted</dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-heading">
                  {formatWat(new Date(result.submittedAt), { day: "numeric", month: "short", year: "numeric" })}
                </dd>
              </div>
              <div className="rounded-2xl bg-surface-2 px-3.5 py-3">
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Last update</dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-heading">
                  {result.reviewedAt
                    ? formatWat(new Date(result.reviewedAt), { day: "numeric", month: "short", year: "numeric" })
                    : "Awaiting review"}
                </dd>
              </div>
            </dl>

            {outcome?.note ? (
              <p className="mt-4 rounded-2xl bg-surface-2 px-4 py-3 text-[13px] leading-relaxed text-fg">
                {outcome.note}
              </p>
            ) : null}
            {result.decisionNote ? (
              <blockquote className="mt-3 border-l-2 border-accent pl-3.5 text-[13px] leading-relaxed text-fg">
                {result.decisionNote}
              </blockquote>
            ) : null}

            {result.status === "admitted" ? (
              <a
                href="/sign-in"
                className="press mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
              >
                Go to your portal
                <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
