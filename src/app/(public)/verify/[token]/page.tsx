import Link from "next/link";
import type { Metadata } from "next";
import { CircleCheck, MailWarning, ShieldCheck } from "lucide-react";
import { BrandLockup, BrandMark } from "@/components/brand";
import { PrintButton } from "@/components/public/print-button";
import { programmeSetting } from "@/lib/services/programme";
import { verifyCertificate } from "@/lib/services/certificates";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * The document behind every "Open the certificate" link in the portal, the admin
 * register and the verification form. The token in the URL is the whole credential,
 * so this page is public — and shows only what is printed on the face of the
 * certificate, never a mark, a grade breakdown or a contact address.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const result = await verifyCertificate({ token });
  return {
    title: result.valid ? `Certificate ${result.serial}` : "Certificate not found",
    // A bearer link must not be crawled: an index would turn it into a directory.
    robots: { index: false, follow: false },
  };
}

export default async function CertificatePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [result, settings] = await Promise.all([verifyCertificate({ token }), programmeSetting()]);

  if (!result.valid) {
    return (
      <div className="wrap py-10 lg:py-16">
        <div className="mx-auto max-w-[52ch] rounded-[24px] border border-border bg-surface p-6 text-center shadow-panel sm:p-8">
          <BrandMark size={56} className="mx-auto" />
          <h1 className="display-2 mt-4">
            {result.reason === "revoked"
              ? "This certificate was withdrawn"
              : "We cannot confirm this certificate"}
          </h1>
          <p className="mt-3 text-[13.5px] leading-relaxed text-fg">
            {result.reason === "revoked"
              ? "The programme office has withdrawn this document, so it no longer evidences an award."
              : "Nothing on our register matches the address you opened. That is usually a link retyped by hand — the serial can be checked on the verification page instead."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/verify"
              className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast no-underline"
            >
              Check a serial number
              <ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            </Link>
            <a
              href={`mailto:${settings.contactEmail}`}
              className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
            >
              <MailWarning className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Ask the office
            </a>
          </div>
        </div>
      </div>
    );
  }

  const issued = formatWat(result.issuedAt, { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="wrap py-8 lg:py-12">
      <p className="eyebrow eyebrow-line">Certificate of completion</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[62ch] text-[13px] text-muted-foreground">
          Issued by {settings.name} · Serial {result.serial}
        </p>
        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <Link
            href="/verify"
            className="press inline-flex h-11 items-center rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            Verify another
          </Link>
          <PrintButton />
        </div>
      </div>

      {/* Plain text in nested boxes rather than a rendered image: it selects, it
          prints, and a long name wraps instead of clipping at 200% zoom. */}
      <article className="cert-doc mx-auto mt-5 max-w-[52rem] rounded-[28px] border border-accent/30 bg-surface p-2.5 shadow-lift sm:p-4">
        <div className="relative overflow-hidden rounded-[22px] border border-border bg-surface-2 px-5 py-8 text-center sm:px-10 sm:py-12">
          <span aria-hidden="true" className="cert-rule pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-accent" />
          <div className="flex justify-center">
            <BrandLockup height={44} />
          </div>

          <p className="mt-7 text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">
            This certifies that
          </p>
          <h1 className="mt-2.5 break-words font-display text-[clamp(1.7rem,5vw,2.6rem)] font-semibold leading-tight text-heading">
            {result.holderName}
          </h1>
          <p className="mx-auto mt-3 max-w-[46ch] text-[14px] leading-relaxed text-fg">
            has completed the requirements of the{" "}
            <span className="font-semibold text-heading">{result.programme}</span>
            {result.cohortName ? (
              <>
                {" "}
                for cohort <span className="font-semibold text-heading">{result.cohortName}</span>
              </>
            ) : null}
          </p>
          <p className="mt-4 font-display text-[1.25rem] font-semibold text-accent-strong">
            {result.award ?? "Certificate of Completion"}
          </p>

          <dl className="mx-auto mt-8 grid max-w-[34rem] gap-4 border-t border-border pt-6 text-left sm:grid-cols-2">
            <div>
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Serial
              </dt>
              <dd className="mt-1 break-words text-[13px] font-semibold tabular-nums tracking-[0.03em] text-heading">
                {result.serial}
              </dd>
            </div>
            <div>
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Date of issue
              </dt>
              <dd className="mt-1 text-[13px] font-semibold text-heading">{issued}</dd>
            </div>
            {result.cohortName ? (
              <div>
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  Cohort
                </dt>
                <dd className="mt-1 break-words text-[13px] font-semibold text-heading">
                  {result.cohortName}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Awarded by
              </dt>
              <dd className="mt-1 break-words text-[13px] font-semibold text-heading">{settings.name}</dd>
            </div>
          </dl>

          <p className="mt-7 flex flex-wrap items-center justify-center gap-2 text-[11.5px] text-muted-foreground">
            <CircleCheck className="h-4 w-4 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
            Confirmed against the school register on {issued}
          </p>
        </div>
      </article>

      <div className="mx-auto mt-5 flex max-w-[52rem] flex-wrap items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.9} aria-hidden="true" />
        <p className="min-w-0">
          This page proves the school issued the serial to this person on this date, and that the
          document has not been withdrawn. It does not disclose marks, attendance or contact details —
          an employer who needs those asks the graduate. If anything on the face of the certificate
          looks wrong, write to{" "}
          <a
            href={`mailto:${settings.contactEmail}`}
            className="font-semibold text-accent-strong underline underline-offset-4"
          >
            {settings.contactEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
