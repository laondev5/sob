import Link from "next/link";
import { ArrowRight, CircleCheck, CircleX, Hourglass, Inbox, Plus, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Reveal } from "@/components/ui/motion";
import { Stat } from "@/components/ui/stat";
import { applicationCounts, listApplications, registrationState } from "@/lib/services/applications";
import { requireStaff, roleOf } from "@/lib/session";
import type { ApplicationStatus } from "@/lib/db/types";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Application review" };

const FILTERS: { key: ApplicationStatus | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "submitted", label: "Awaiting review" },
  { key: "under_review", label: "In review" },
  { key: "shortlisted", label: "Shortlisted" },
  { key: "admitted", label: "Admitted" },
  { key: "waitlisted", label: "Waitlisted" },
  { key: "rejected", label: "Not selected" },
];

const STATUS_TONE: Record<ApplicationStatus, "success" | "warn" | "danger" | "neutral" | "info"> = {
  submitted: "neutral",
  under_review: "info",
  shortlisted: "warn",
  admitted: "success",
  waitlisted: "warn",
  rejected: "danger",
};

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const session = await requireStaff();
  const canWrite = roleOf(session) === "admin" || roleOf(session) === "super_admin";
  const params = await searchParams;
  const status = (params.status ?? "all") as ApplicationStatus | "all";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const q = params.q?.trim() ?? "";

  const [state, counts] = await Promise.all([registrationState(), applicationCounts()]);
  const list = await listApplications({
    status,
    q,
    page,
    perPage: 20,
    cohortId: state.cohort?._id?.toHexString(),
  });

  const waiting = (counts.submitted ?? 0) + (counts.under_review ?? 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Applications" value={counts.all} foot={state.cohort?.name ?? "All cohorts"} tone="leaf" icon={Inbox} />
        <Stat label="Awaiting a first read" value={waiting} foot={waiting > 0 ? "Oldest first in the queue" : "The queue is clear"} tone="gold" icon={Hourglass} emphasis />
        <Stat label="Admitted" value={counts.admitted ?? 0} foot={counts.admitted ? "Activation links are live" : "No decisions recorded yet"} tone="moss" icon={CircleCheck} />
        <Stat label="Not selected" value={counts.rejected ?? 0} foot="Candidates were written to individually" tone="clay" icon={CircleX} />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Review queue</CardTitle>
          {canWrite ? (
            <Link
              href="/admin/applications/new"
              className="press ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast no-underline"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              Record an application
            </Link>
          ) : null}
          <form method="GET" className="relative w-full max-w-[17rem] md:ml-auto">
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Reference, name or email"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
        </CardHeader>

        <div className="-mx-1 flex flex-wrap gap-1.5 px-1">
          {FILTERS.map((filter) => {
            const active = filter.key === status;
            const href = filter.key === "all" ? "/admin/applications" : `/admin/applications?status=${filter.key}`;
            return (
              <Link
                key={filter.key}
                href={active ? "/admin/applications" : href}
                className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {filter.label}
                <span className="text-[11px] opacity-80">{counts[filter.key] ?? 0}</span>
              </Link>
            );
          })}
        </div>

        {q ? (
          <p className="mt-3 text-[12px] text-muted-foreground">
            {list.total} match{list.total === 1 ? "" : "es"} for “{q}”.
            <Link href="/admin/applications" className="ml-2 font-semibold text-accent-strong">
              Clear
            </Link>
          </p>
        ) : null}

        {list.rows.length === 0 ? (
          <EmptyQueue status={status} q={q} />
        ) : (
          <>
            {/* Table on wide screens, cards below 900px — a 7-column grid is unreadable at 390px. */}
            <table className="mt-4 hidden w-full border-collapse text-left md:table">
              <thead>
                <tr className="border-b border-border text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="py-2 pr-3 font-bold">Applicant</th>
                  <th className="py-2 pr-3 font-bold">Reference</th>
                  <th className="py-2 pr-3 font-bold">From</th>
                  <th className="py-2 pr-3 font-bold">Received</th>
                  <th className="py-2 pr-3 font-bold">Status</th>
                  <th className="py-2 font-bold">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((row, i) => (
                  <tr key={row.id} className="border-b border-border/60 last:border-0 hover:bg-surface-2">
                    <td className="max-w-[16rem] py-2.5 pr-3">
                      <Reveal delay={i * 0.02}>
                        <Link href={`/admin/applications/${row.id}`} className="block min-w-0">
                          <span className="block truncate text-[13.5px] font-semibold text-heading hover:underline">
                            {row.fullName}
                          </span>
                          <span className="block truncate text-[12px] text-muted-foreground">{row.email}</span>
                        </Link>
                      </Reveal>
                    </td>
                    <td className="py-2.5 pr-3 align-top text-[12.5px] font-semibold tracking-[0.03em] text-heading">
                      {row.ref}
                    </td>
                    <td className="max-w-[10rem] py-2.5 pr-3 align-top">
                      <span className="block truncate text-[12.5px] text-fg">{row.city}</span>
                      <span className="block truncate text-[11.5px] text-muted-foreground">{row.country}</span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 align-top text-[12.5px] text-muted-foreground">
                      {formatWat(row.submittedAt, { day: "numeric", month: "short" })}
                    </td>
                    <td className="py-2.5 pr-3 align-top">
                      <Badge tone={STATUS_TONE[row.status]}>{row.status.replace("_", " ")}</Badge>
                    </td>
                    <td className="py-2.5 text-right align-top">
                      <Link
                        href={`/admin/applications/${row.id}`}
                        className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
                      >
                        Open
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="mt-4 space-y-2.5 md:hidden">
              {list.rows.map((row) => (
                <li key={row.id}>
                  <Link
                    href={`/admin/applications/${row.id}`}
                    className="press block rounded-2xl border border-border bg-surface-2 p-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-heading">{row.fullName}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{row.email}</p>
                      </div>
                      <Badge tone={STATUS_TONE[row.status]}>{row.status.replace("_", " ")}</Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3 text-[11.5px] text-muted-foreground">
                      <span className="min-w-0 truncate font-semibold tracking-[0.03em] text-heading">{row.ref}</span>
                      <span className="shrink-0">
                        {formatWat(row.submittedAt, { day: "numeric", month: "short" })} · {row.city}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {list.pages > 1 ? <Pager page={list.page} pages={list.pages} status={status} q={q} /> : null}
      </Card>
    </div>
  );
}

function EmptyQueue({ status, q }: { status: string; q: string }) {
  return (
    <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-2 px-5 py-10 text-center">
      <Inbox className="h-7 w-7 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
      <p className="mt-2.5 text-[13.5px] font-semibold text-heading">
        {q ? "No application matches that search" : status === "admitted" ? "Nobody has been admitted yet" : "Nothing in this part of the queue"}
      </p>
      <p className="mt-1 max-w-[38ch] text-[12.5px] leading-relaxed text-muted-foreground">
        {q
          ? "Try the reference number on its own, or the exact email address."
          : "Applications appear here the moment an applicant presses submit on the public form."}
      </p>
    </div>
  );
}

function Pager({ page, pages, status, q }: { page: number; pages: number; status: string; q: string }) {
  const href = (n: number) => {
    const params = new URLSearchParams();
    if (status !== "all") params.set("status", status);
    if (q) params.set("q", q);
    params.set("page", String(n));
    return `/admin/applications?${params.toString()}`;
  };
  return (
    <nav className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4" aria-label="Pagination">
      <p className="text-[12px] text-muted-foreground">
        Page {page} of {pages}
      </p>
      <div className="flex gap-2">
        <Link
          href={href(Math.max(1, page - 1))}
          aria-disabled={page === 1}
          className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
            page === 1 ? "pointer-events-none border-border text-muted-foreground opacity-60" : "border-border text-heading hover:border-accent"
          }`}
        >
          Previous
        </Link>
        <Link
          href={href(Math.min(pages, page + 1))}
          aria-disabled={page === pages}
          className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
            page === pages ? "pointer-events-none border-border text-muted-foreground opacity-60" : "border-border text-heading hover:border-accent"
          }`}
        >
          Next
        </Link>
      </div>
    </nav>
  );
}
