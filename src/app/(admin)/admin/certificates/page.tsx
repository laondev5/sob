import Link from "next/link";
import { BadgeCheck, Check, PenLine, ScrollText, ShieldX, UserRoundX } from "lucide-react";
import { Art } from "@/components/illustration";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import {
  IssueCertificatesButton,
  RevokeCertificateButton,
} from "@/components/admin/certificate-actions";
import { requireStaff } from "@/lib/session";
import { listCohorts, resolveCohortId } from "@/lib/services/admin-cohorts";
import { listCertificates } from "@/lib/services/certificates";
import { cohortResults } from "@/lib/services/results";
import { listRoster } from "@/lib/services/roster";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Certificates" };

const FILTERS = [
  { key: "all", label: "All serials" },
  { key: "issued", label: "Valid" },
  { key: "revoked", label: "Withdrawn" },
] as const;

export default async function AdminCertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; view?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const [cohorts, cohortId] = [await listCohorts(), await resolveCohortId(params.cohort)];
  const view = FILTERS.some((item) => item.key === params.view) ? params.view! : "all";

  if (!cohortId) {
    return (
      <Empty
        icon={<ScrollText />}
        title="No cohort to certify"
        hint="A serial is minted per cohort, from the cohort's own numbering format. Create a cohort and attach released results, then certificates can be issued."
        action={
          <Link
            href="/admin/cohorts/new"
            className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
          >
            Create a cohort
          </Link>
        }
      />
    );
  }

  const [certs, results, roster] = await Promise.all([
    listCertificates(cohortId),
    cohortResults(cohortId),
    listRoster({ cohortId, page: 1, pageSize: 5 }),
  ]);
  const cohort = cohorts.find((row) => String(row._id) === String(cohortId));
  const cohortName = cohort?.name ?? "this cohort";

  const issued = certs.filter((row) => row.status === "issued");
  const revoked = certs.filter((row) => row.status === "revoked");
  const heldBy = new Set(certs.map((row) => row.regId));
  /* Eligible means the same thing the student-facing gate means: a released row
     that passed with the final exam actually sat. Anything else has no serial to
     issue, however much the office would like to hand one out. */
  const waiting = results.filter((row) => row.published && row.view.certificateEligible && !heldBy.has(row.regId));
  const visible = view === "issued" ? issued : view === "revoked" ? revoked : certs;
  const serialFormat = cohort?.certSerialFormat ?? "SOB/CERT/{year}/{seq:4}";

  const hrefFor = (over: { view?: string | null }) => {
    const next = new URLSearchParams();
    next.set("cohort", cohortId.toHexString());
    const wanted = over.view !== undefined ? over.view : view === "all" ? null : view;
    if (wanted && wanted !== "all") next.set("view", wanted);
    return `/admin/certificates?${next.toString()}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link
          href="/admin/certificates/design"
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-semibold text-heading no-underline transition-colors hover:border-accent"
        >
          <PenLine className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
          Logo, signatures &amp; wording
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Serials issued"
          value={issued.length}
          foot={
            issued.length === 0
              ? `Nothing minted for ${cohortName} yet`
              : `Numbered from ${serialFormat}`
          }
          tone="gold"
          icon={ScrollText}
        />
        <Stat
          label="Eligible, not yet issued"
          value={waiting.length}
          foot={
            waiting.length === 0
              ? results.some((row) => row.published && row.view.certificateEligible)
                ? "Every qualifying student holds a serial"
                : "No released, passing record with the final exam sat"
              : "Press issue once — a student already holding one is skipped"
          }
          tone={waiting.length > 0 ? "clay" : "moss"}
          icon={UserRoundX}
          emphasis={waiting.length > 0}
        />
        <Stat
          label="Withdrawn"
          value={revoked.length}
          foot={
            revoked.length === 0
              ? "A withdrawn serial stops verifying and notifies the holder"
              : "Withdrawal keeps the record and flips verification to refusal"
          }
          tone={revoked.length > 0 ? "berry" : "leaf"}
          icon={ShieldX}
        />
        <Stat
          label="Graduated on the register"
          value={roster.counts.graduated}
          foot={
            roster.counts.graduated > 0
              ? `${issued.length} of ${roster.counts.graduated} hold a certificate`
              : "Nobody is marked graduated yet — issuing does not change that status"
          }
          tone="water"
          icon={Check}
        />
      </div>

      <IssueCertificatesButton
        cohortId={cohortId.toHexString()}
        cohortName={cohortName}
        eligible={waiting.length}
        alreadyIssued={issued.length}
      />

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Register of serials</CardTitle>
          <div className="flex flex-wrap gap-1.5 md:ml-auto">
            {FILTERS.map((chip) => {
              const active = chip.key === view;
              const count = chip.key === "issued" ? issued.length : chip.key === "revoked" ? revoked.length : certs.length;
              return (
                <Link
                  key={chip.key}
                  href={hrefFor({ view: active ? null : chip.key })}
                  aria-pressed={active}
                  className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  {chip.label}
                  <span className="text-[11px] opacity-80">{count}</span>
                </Link>
              );
            })}
          </div>
        </CardHeader>

        {cohort && cohorts.length > 1 ? (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Cohort
            </span>
            {cohorts.map((row) => {
              const active = String(row._id) === String(cohortId);
              return (
                <Link
                  key={String(row._id)}
                  href={`/admin/certificates?cohort=${String(row._id)}`}
                  aria-current={active ? "true" : undefined}
                  className={`press inline-flex h-8 max-w-full min-w-0 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  <span className="min-w-0 truncate">{row.name}</span>
                </Link>
              );
            })}
          </div>
        ) : null}

        {visible.length === 0 ? (
          <Empty
            icon={view === "revoked" ? <ShieldX /> : <ScrollText />}
            title={
              view === "revoked"
                ? "Nothing has been withdrawn"
                : view === "issued"
                  ? "No valid serials in this cohort"
                  : "No certificates minted yet"
            }
            hint={
              view === "revoked"
                ? "A withdrawal is permanent: the serial stays on the register so an old copy still resolves, and verification answers that it was withdrawn."
                : waiting.length > 0
                  ? `${waiting.length} student${waiting.length === 1 ? "" : "s"} in ${cohortName} has a released, passing record with the final exam sat. Use the issue control above.`
                  : "A serial needs a published result at or above the pass mark with the final exam actually sat. Marks alone are not enough."
            }
          />
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_6rem_7.5rem_9rem_minmax(0,1fr)] gap-3 border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>Serial</span>
              <span>Holder</span>
              <span>Award</span>
              <span>Issued</span>
              <span>Verification</span>
              <span>Action</span>
            </div>
            <ul className="space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {visible.map((row, index) => {
                const tone = toneFor(row.serial, index);
                const dead = row.status === "revoked";
                return (
                  <li
                    key={row.id}
                    style={toneStyle(tone)}
                    className="tint-card grid gap-2 p-3.5 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] sm:items-center lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_6rem_7.5rem_9rem_minmax(0,1fr)]"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="tint-chip min-w-0 truncate text-[12.5px] font-bold tracking-[0.02em]">
                          {row.serial}
                        </span>
                        {dead ? (
                          <span className="tint-solid shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                            Withdrawn
                          </span>
                        ) : null}
                      </span>
                      <span className="tint-muted mt-1 block truncate text-[11.5px]">{row.regId}</span>
                    </span>
                    <span className="min-w-0 truncate text-[12.5px] font-semibold">
                      {row.holderName}
                    </span>
                    <span className="lg:justify-self-start">
                      {row.award ? (
                        <span className="tint-chip inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold">
                          {row.award}
                        </span>
                      ) : (
                        <span className="tint-muted text-[11.5px]">No award class</span>
                      )}
                    </span>
                    <span className="tint-muted order-last block text-[11.5px] sm:order-none">
                      {formatWat(row.issuedAt, { day: "numeric", month: "short", year: "numeric" })}
                      <span className="block text-[10.5px]">{relativeTime(row.issuedAt)}</span>
                    </span>
                    <span className="order-first justify-self-end sm:order-none sm:justify-self-auto lg:justify-self-start">
                      <Link
                        href={row.verifyHref}
                        className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading transition-colors hover:border-accent"
                      >
                        <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                        {dead ? "Refusal" : "Proof"}
                        <span className="sr-only"> page for certificate {row.serial}</span>
                      </Link>
                    </span>
                    <span className="sm:justify-self-end">
                      <span className="flex flex-wrap items-center justify-end gap-1.5">
                        {dead ? (
                          <span className="tint-muted block max-w-[14rem] text-[11px] leading-snug">
                            Record kept so printed copies still resolve
                          </span>
                        ) : (
                          <>
                            <Link
                              href={`/admin/certificates/${row.id}`}
                              className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading transition-colors hover:border-accent"
                            >
                              <PenLine className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                              Edit
                              <span className="sr-only"> certificate {row.serial}</span>
                            </Link>
                            <RevokeCertificateButton id={row.id} serial={row.serial} />
                          </>
                        )}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
        <Art art="certificate" className="h-9 w-9 shrink-0" />
        <p className="min-w-0">
          Each serial carries its own random verification token, which is what the public
          certificate check reads. Withdrawing flips that check to a refusal and tells the holder;
          it never deletes the row, because a graduate may still be holding a printed copy that has
          to resolve to the truth.
        </p>
      </div>
    </div>
  );
}
