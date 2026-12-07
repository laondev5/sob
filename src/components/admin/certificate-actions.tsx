"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LoaderCircle, ScrollText, ShieldX } from "lucide-react";
import { issueCertificatesAction, revokeCertificateAction } from "@/lib/actions/certificates";
import { reportAction } from "@/lib/toast";
import { toneStyle } from "@/components/ui/tint";

/**
 * Issuing is cohort-wide and skipping is the normal outcome: the service walks
 * released, eligible results and leaves anyone who already has a serial alone, so
 * a second press reports "skipped" instead of minting a second number for the
 * same graduate.
 */
export function IssueCertificatesButton({
  cohortId,
  cohortName,
  eligible,
  alreadyIssued,
}: {
  cohortId: string;
  cohortName: string;
  eligible: number;
  alreadyIssued: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function issue() {
    start(async () => {
      const done = await reportAction(
        issueCertificatesAction({ cohortId }),
        (data) =>
          data.issued === 0
            ? `No new serials — ${data.skipped} eligible student${data.skipped === 1 ? "" : "s"} already hold${data.skipped === 1 ? "s" : ""} one.`
            : `Issued ${data.issued} certificate${data.issued === 1 ? "" : "s"}${data.skipped ? ` · ${data.skipped} already had one` : ""}.`,
      );
      if (done) router.refresh();
    });
  }

  const blocked = eligible === 0;

  return (
    <section className="tint-card p-4" style={toneStyle("gold")}>
      <h2 className="tint-chip flex items-center gap-2 text-[12.5px] font-bold">
        <ScrollText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        Issue for {cohortName}
      </h2>
      <p className="tint-muted mt-1.5 text-[11.5px] leading-relaxed">
        {blocked
          ? "Nobody qualifies yet. A student needs a released result at or above the pass mark with the final exam actually sat."
          : `${eligible} student${eligible === 1 ? "" : "s"} qualify and do not hold a serial. ${alreadyIssued} already ${alreadyIssued === 1 ? "holds one" : "hold one or more"}.`}
      </p>
      <button
        type="button"
        onClick={issue}
        disabled={pending || blocked}
        className="press mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} aria-hidden="true" /> : null}
        Issue certificates
      </button>
      {blocked ? (
        <p className="mt-2 text-[11px] font-semibold">
          Compute and release results first — this only reads rows a student can already see.
        </p>
      ) : null}
    </section>
  );
}

/**
 * A withdrawal has to carry a written reason: it is the one action here that a
 * graduate can be refused a job over, and it goes into the audit log with the
 * holder notified. The reason is asked for before the button can be pressed.
 */
export function RevokeCertificateButton({ id, serial }: { id: string; serial: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  const tooShort = reason.trim().length < 5;

  function confirm() {
    if (tooShort) return;
    start(async () => {
      const done = await reportAction(
        revokeCertificateAction({ id, reason: reason.trim() }),
        () => `Serial ${serial} is withdrawn. The holder has been notified.`,
      );
      setReason("");
      setOpen(false);
      if (done) router.refresh();
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[11.5px] font-semibold text-heading transition-colors hover:border-danger hover:text-danger"
      >
        <ShieldX className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        Withdraw
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-danger/40 bg-danger-soft p-3">
      <label htmlFor={`revoke-${id}`} className="block text-[11.5px] font-bold text-danger">
        Why is {serial} being withdrawn?
      </label>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Written in the audit log and sent to the holder. Five characters minimum.
      </p>
      <textarea
        id={`revoke-${id}`}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        rows={2}
        placeholder="Result reversed after a marking review"
        className="mt-2 w-full resize-y rounded-lg border border-border bg-surface px-2.5 py-2 text-[12.5px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={confirm}
          disabled={pending || tooShort}
          className="press inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-3 text-[12px] font-semibold text-danger-contrast disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} aria-hidden="true" />
          ) : null}
          Confirm withdrawal
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setReason("");
          }}
          disabled={pending}
          className="press inline-flex h-8 items-center rounded-lg border border-border px-3 text-[12px] font-semibold text-heading disabled:opacity-60"
        >
          Keep it valid
        </button>
      </div>
    </div>
  );
}
