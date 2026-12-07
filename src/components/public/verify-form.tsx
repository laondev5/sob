"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, LoaderCircle, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { FieldError, Input, Label } from "@/components/ui/input";
import { checkCertificateAction } from "@/lib/actions/verify";
import { ERROR_DURATION } from "@/lib/toast";
import { verifyLookupSchema } from "@/lib/validation/verify";
import { z } from "zod";

type Values = z.infer<typeof verifyLookupSchema>;

/** Mirrors `certificateCard()` so the server never has to hand a component over. */
export type VerifiedCertificate = {
  serial: string;
  holderName: string;
  programme: string;
  award: string | null;
  issuedAt: string;
  cohortName: string;
  verifyHref: string;
};

const EXAMPLE = "SOB/CERT/2026/0007";

export function VerifyForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<VerifiedCertificate | null>(null);
  const [rejected, setRejected] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(verifyLookupSchema),
    defaultValues: { code: initialCode },
  });

  const run = handleSubmit(async (values) => {
    setChecking(true);
    setResult(null);
    setRejected(null);
    try {
      const response = await checkCertificateAction(values);
      const payload = response?.data;
      if (payload?.ok && payload.data.found) {
        const certificate = payload.data.certificate as VerifiedCertificate;
        setResult(certificate);
        // A token is already an unguessable URL, so it renders here directly;
        // a serial only ever resolves to one, which keeps /verify/[token] the
        // single place a certificate face is drawn.
        setValue("code", "");
        return;
      }
      const message =
        payload && !payload.ok
          ? payload.message
          : "We could not reach the register. Check your connection and try again.";
      setRejected(message);
      if (!payload?.ok && payload?.code === "rate_limited") {
        toast.error(message, { duration: ERROR_DURATION });
      }
    } finally {
      setChecking(false);
    }
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
      <form
        onSubmit={run}
        className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel"
      >
        <p className="eyebrow">Verify an award</p>
        <h2 className="mt-1.5 text-[1.25rem] leading-snug">Serial number or verification link</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
          Type the serial exactly as it is printed on the certificate, or paste the whole
          verification link that the graduate shared with you.
        </p>

        <div className="mt-4">
          <Label htmlFor="code">Certificate reference</Label>
          <Input
            id="code"
            placeholder={EXAMPLE}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="verify-help"
            {...register("code")}
          />
          <FieldError>{errors.code?.message}</FieldError>
          <p id="verify-help" className="mt-1.5 text-[11.5px] text-muted-foreground">
            Looks like <b className="text-heading">{EXAMPLE}</b>, or a link ending in a long random
            code.
          </p>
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
          {checking ? "Checking…" : "Check certificate"}
        </button>

        {rejected ? (
          <div className="mt-4 rounded-2xl border border-danger/35 bg-danger-soft px-4 py-3.5">
            <p className="text-[13px] font-semibold text-heading">We cannot confirm this one</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-fg">{rejected}</p>
          </div>
        ) : null}
      </form>

      <div className="min-w-0">
        {!result && !rejected ? (
          <div className="flex h-full min-h-[16rem] flex-col items-center justify-center rounded-[24px] border border-dashed border-border bg-surface-2 p-6 text-center">
            <ShieldCheck className="h-7 w-7 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-[13.5px] font-semibold text-heading">Nothing checked yet</p>
            <p className="mx-auto mt-1 max-w-[40ch] text-[12.5px] leading-relaxed text-muted-foreground">
              The result appears here. Nothing you type is stored, and a failed check never reveals
              whether a similar serial exists.
            </p>
          </div>
        ) : null}

        {result ? (
          <div className="overflow-hidden rounded-[24px] border border-success/35 bg-surface p-5 shadow-panel sm:p-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge tone="success">Genuine record</Badge>
              <span className="min-w-0 truncate text-[12px] text-muted-foreground">{result.serial}</span>
            </div>
            <p className="mt-3 break-words font-display text-[1.3rem] leading-snug text-heading">
              {result.holderName}
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-fg">{result.programme}</p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-surface-2 px-3.5 py-3">
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Award
                </dt>
                <dd className="mt-0.5 truncate text-[13px] font-semibold text-heading">
                  {result.award ?? "Not stated on the award"}
                </dd>
              </div>
              <div className="rounded-2xl bg-surface-2 px-3.5 py-3">
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Issued
                </dt>
                <dd className="mt-0.5 truncate text-[13px] font-semibold text-heading">
                  {new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Africa/Lagos",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  }).format(new Date(result.issuedAt))}
                </dd>
              </div>
            </dl>
            <a
              href={result.verifyHref}
              onClick={(event) => {
                event.preventDefault();
                router.push(result.verifyHref);
              }}
              className="press mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast no-underline"
            >
              Open the certificate
              <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            </a>
            <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
              This confirms the school recorded the award. It does not release marks, attendance or
              contact details — request those from the graduate directly.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
