import { CircleCheck } from "lucide-react";
import { BrandLockup } from "@/components/brand";

/**
 * The certificate itself. One component so the public verification page, the
 * admin's live preview while editing the design, and the per-certificate edit
 * screen cannot drift into three different documents that claim to be the same
 * credential.
 *
 * Written as a plain function with no hooks and no server-only imports, so a
 * client component can render it too. Every value arrives already formatted:
 * the date is a Lagos string from the caller, not a `Date` the server might
 * format in its own zone.
 */

export type CertificateDesignView = {
  title: string;
  certifies: string;
  logoUrl: string | null;
  signatories: Array<{ name: string; title: string; signatureUrl: string | null }>;
};

export type CertificateDocumentProps = {
  design: CertificateDesignView;
  holderName: string;
  programme: string;
  cohortName?: string;
  serial: string;
  award: string | null;
  issuedAtLabel: string;
  awardedBy: string;
};

const SIGNATORY_COLS: Record<number, string> = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
};

export function CertificateDocument({
  design,
  holderName,
  programme,
  cohortName,
  serial,
  award,
  issuedAtLabel,
  awardedBy,
}: CertificateDocumentProps) {
  const cols = SIGNATORY_COLS[design.signatories.length] ?? "sm:grid-cols-3";

  return (
    <article className="cert-doc mx-auto max-w-[52rem] rounded-[28px] border border-accent/30 bg-surface p-2.5 shadow-lift sm:p-4">
      <div className="relative overflow-hidden rounded-[22px] border border-border bg-surface-2 px-5 py-8 text-center sm:px-10 sm:py-12">
        <span aria-hidden="true" className="cert-rule absolute inset-x-0 top-0 h-1.5 bg-accent" />

        <div className="flex justify-center">
          {design.logoUrl ? (
            // The office's own uploaded mark. `alt` is empty because the lockup's
            // next sibling states the school name; a logo that repeats the title
            // is noise to a screen reader, not information.
            <img
              src={design.logoUrl}
              alt=""
              className="h-14 w-auto max-w-[16rem] object-contain sm:h-16"
            />
          ) : (
            <BrandLockup height={44} />
          )}
        </div>

        <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.24em] text-accent-strong">
          {design.title}
        </p>

        <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">
          {design.certifies}
        </p>
        <h1 className="mt-2.5 break-words font-display text-[clamp(1.7rem,5vw,2.6rem)] font-semibold leading-tight text-heading">
          {holderName}
        </h1>
        <p className="mx-auto mt-3 max-w-[46ch] text-[14px] leading-relaxed text-fg">
          has completed the requirements of the{" "}
          <span className="font-semibold text-heading">{programme}</span>
          {cohortName ? (
            <>
              {" "}
              for cohort <span className="font-semibold text-heading">{cohortName}</span>
            </>
          ) : null}
        </p>
        {award ? (
          <p className="mt-4 font-display text-[1.25rem] font-semibold text-accent-strong">{award}</p>
        ) : null}

        <dl className="mx-auto mt-8 grid max-w-[34rem] gap-4 border-t border-border pt-6 text-left sm:grid-cols-2">
          <div>
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Serial
            </dt>
            <dd className="mt-1 break-words text-[13px] font-semibold tabular-nums tracking-[0.03em] text-heading">
              {serial}
            </dd>
          </div>
          <div>
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Date of issue
            </dt>
            <dd className="mt-1 text-[13px] font-semibold text-heading">{issuedAtLabel}</dd>
          </div>
          {cohortName ? (
            <div>
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Cohort
              </dt>
              <dd className="mt-1 break-words text-[13px] font-semibold text-heading">{cohortName}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Awarded by
            </dt>
            <dd className="mt-1 break-words text-[13px] font-semibold text-heading">{awardedBy}</dd>
          </div>
        </dl>

        {design.signatories.length > 0 ? (
          <div className={`mx-auto mt-8 grid max-w-[40rem] gap-6 border-t border-border pt-6 ${cols}`}>
            {design.signatories.map((row, index) => (
              <div key={`${row.name}-${index}`} className="min-w-0">
                {/* An empty box of the same height, so a signatory without a
                    scanned signature still lines its rule up with the others. */}
                <div className="flex h-12 items-end justify-center">
                  {row.signatureUrl ? (
                    <img
                      src={row.signatureUrl}
                      alt=""
                      className="max-h-12 max-w-full object-contain"
                    />
                  ) : null}
                </div>
                <div className="mx-auto mt-1.5 h-px w-full max-w-[13rem] bg-border" />
                <p className="mt-2 break-words text-[12.5px] font-semibold text-heading">{row.name}</p>
                <p className="break-words text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                  {row.title}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        <p className="mt-7 flex flex-wrap items-center justify-center gap-2 text-[11.5px] text-muted-foreground">
          <CircleCheck className="h-4 w-4 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
          Confirmed against the school register on {issuedAtLabel}
        </p>
      </div>
    </article>
  );
}
