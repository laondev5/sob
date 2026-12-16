import Link from "next/link";
import { BadgeCheck, Check, PenLine, ScrollText, ShieldX, UserRoundX } from "lucide-react";
import { Art } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import {
  IssueCertificatesButton,
  RevokeCertificateButton,
} from "@/components/admin/certificate-actions";
import { pageOf, paginate } from "@/lib/pagination";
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

const PAGE_SIZE = 15;

export default async function AdminCertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; view?: string; layout?: string; page?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const layout = viewOf(params.layout);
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
  const paged = paginate(visible, pageOf(params.page), PAGE_SIZE);
  const serialFormat = cohort?.certSerialFormat ?? "SOB/CERT/{year}/{seq:4}";

  const hrefFor = (over: { view?: string | null; layout?: ViewMode; page?: number | null }) => {
    const next = new URLSearchParams();
    next.set("cohort", cohortId.toHexString());
    const wanted = over.view !== undefined ? over.view : view === "all" ? null : view;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : pageOf(params.page);
    if (wanted && wanted !== "all") next.set("view", wanted);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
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
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle
              view={layout}
              hrefFor={(next) => hrefFor({ layout: next, page: null })}
              label="Serials layout"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((chip) => {
              const active = chip.key === view;
              const count = chip.key === "issued" ? issued.length : chip.key === "revoked" ? revoked.length : certs.length;
              return (
                <Link
                  key={chip.key}
                  href={hrefFor({ view: active ? null : chip.key, page: null })}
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
                  href={`/admin/certificates?cohort=${String(row._id)}${layout === "cards" ? "&layout=cards" : ""}`}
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
        ) : layout === "cards" ? (
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {paged.rows.map((row, index) => {
              const tone = toneFor(row.serial, index);
              const dead = row.status === "revoked";
              return (
                <li key={row.id} style={toneStyle(tone)} className="tint-card p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tint-chip min-w-0 truncate text-[12.5px] font-bold tracking-[0.02em]">
                      {row.serial}
                    </span>
                    {dead ? (
                      <span className="tint-solid shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                        Withdrawn
                      </span>
                    ) : null}
                    <Link
                      href={row.verifyHref}
                      className="press tint-chip ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold no-underline"
                    >
                      <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                      {dead ? "Refusal" : "Proof"}
                      <span className="sr-only"> page for certificate {row.serial}</span>
                    </Link>
                  </div>
                  <p className="tint-muted mt-1 truncate text-[11.5px]">{row.regId}</p>
                  <p className="mt-1.5 truncate text-[12.5px] font-semibold">{row.holderName}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {row.award ? (
                      <span className="tint-chip inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold">
                        {row.award}
                      </span>
                    ) : (
                      <span className="tint-muted text-[11.5px]">No award class</span>
                    )}
                    <span className="tint-muted text-[11.5px]">
                      {formatWat(row.issuedAt, { day: "numeric", month: "short", year: "numeric" })} ·{" "}
                      {relativeTime(row.issuedAt)}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {dead ? (
                      <span className="tint-muted block max-w-[18rem] text-[11px] leading-snug">
                        Record kept so printed copies still resolve
                      </span>
                    ) : (
                      <>
                        <Link
                          href={`/admin/certificates/${row.id}`}
                          className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                        >
                          <PenLine className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                          Edit
                          <span className="sr-only"> certificate {row.serial}</span>
                        </Link>
                        <RevokeCertificateButton id={row.id} serial={row.serial} />
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <DataTable
            label="Register of certificate serials"
            columns={[
              { label: "Serial", className: "min-w-[11rem]" },
              { label: "Holder", className: "min-w-[10rem]" },
              { label: "Award" },
              { label: "Issued" },
              { label: "Verification" },
              { label: "Action", className: "text-right" },
            ]}
            rows={paged.rows.map((row) => {
              const dead = row.status === "revoked";
              return {
                cells: [
                  {
                    node: (
                      <span className="min-w-0">
                        <span className="block max-w-[14rem] truncate text-[12.5px] font-bold tracking-[0.02em] text-heading">
                          {row.serial}
                        </span>
                        <span className="block truncate text-[11.5px] text-muted-foreground">{row.regId}</span>
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="min-w-0">
                        <span className="block max-w-[14rem] truncate text-[12.5px] font-semibold text-heading">
                          {row.holderName}
                        </span>
                        {dead ? <Badge tone="danger" className="mt-1">Withdrawn</Badge> : null}
                      </span>
                    ),
                  },
                  {
                    node: row.award ? (
                      <span className="inline-flex rounded-full bg-neutral-soft px-2 py-0.5 text-[11px] font-bold text-heading">
                        {row.award}
                      </span>
                    ) : (
                      <span className="text-[11.5px] text-muted-foreground">No award class</span>
                    ),
                  },
                  {
                    node: (
                      <span className="whitespace-nowrap text-[12px] text-heading">
                        {formatWat(row.issuedAt, { day: "numeric", month: "short", year: "numeric" })}
                        <span className="block text-[11px] text-muted-foreground">{relativeTime(row.issuedAt)}</span>
                      </span>
                    ),
                  },
                  {
                    node: (
                      <Link
                        href={row.verifyHref}
                        className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                      >
                        <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                        {dead ? "Refusal" : "Proof"}
                        <span className="sr-only"> page for certificate {row.serial}</span>
                      </Link>
                    ),
                  },
                  {
                    className: "text-right",
                    node: dead ? (
                      <span className="inline-block max-w-[14rem] text-right text-[11px] leading-snug text-muted-foreground">
                        Record kept so printed copies still resolve
                      </span>
                    ) : (
                      <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Link
                          href={`/admin/certificates/${row.id}`}
                          className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                        >
                          <PenLine className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                          Edit
                          <span className="sr-only"> certificate {row.serial}</span>
                        </Link>
                        <RevokeCertificateButton id={row.id} serial={row.serial} />
                      </span>
                    ),
                  },
                ],
              };
            })}
          />
        )}

        <Pager
          page={paged.page}
          pages={paged.pages}
          total={paged.total}
          noun={paged.total === 1 ? "serial" : "serials"}
          hrefFor={(next) => hrefFor({ page: next })}
        />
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
