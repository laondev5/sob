import Link from "next/link";
import { ObjectId } from "mongodb";
import {
  ArrowRight,
  CircleExclamationPoint,
  GraduationCap,
  IdCard,
  LayoutGrid,
  MailExclamationPoint,
  Search,
  Table2,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { InvitationCancel } from "@/components/admin/people-delete";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import type { StudentDoc } from "@/lib/db/types";
import { requireStaff, roleOf } from "@/lib/session";
import { listRoster, rosterCohorts, type RosterRow, type RosterStatus } from "@/lib/services/roster";
import { cn, formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Students & roster" };

const PAGE_SIZE = 25;

const STATUS_FILTERS: Array<{ key: RosterStatus; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "graduated", label: "Graduated" },
  { key: "suspended", label: "Suspended" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "invited", label: "Invited" },
];

const STATUS_TONE: Record<StudentDoc["status"], "success" | "gold" | "danger" | "neutral"> = {
  active: "success",
  graduated: "gold",
  suspended: "danger",
  withdrawn: "neutral",
};

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; q?: string; status?: string; page?: string; view?: string }>;
}) {
  const session = await requireStaff();
  const canWrite = roleOf(session) === "admin" || roleOf(session) === "super_admin";
  const params = await searchParams;

  const statusParam = (params.status ?? "all") as RosterStatus;
  const status = STATUS_FILTERS.some((item) => item.key === statusParam) ? statusParam : "all";
  const q = params.q?.trim() ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const cohortParam = params.cohort?.trim() ?? "";
  const view = params.view === "cards" ? "cards" : "table";

  /* `resolveCohortId` deliberately falls back to the current cohort, which would
     silently rewrite an explicit "All cohorts" view. Only a well-formed id from
     the URL scopes the read; anything else stays unscoped and says so. */
  const cohortId = ObjectId.isValid(cohortParam) ? new ObjectId(cohortParam) : null;

  const [cohorts, roster] = await Promise.all([
    rosterCohorts(),
    listRoster({ cohortId, q, status, page, pageSize: PAGE_SIZE }),
  ]);

  const missingReg = Math.max(0, roster.counts.total - roster.counts.withRegId);
  const selectedName = cohorts.find((row) => row.id === String(cohortId))?.name ?? null;

  const filterHref = (over: {
    cohort?: string | null;
    status?: string | null;
    page?: number;
    view?: "table" | "cards";
  }) => {
    const next = new URLSearchParams();
    const cohort = over.cohort !== undefined ? over.cohort : cohortParam;
    const nextStatus = over.status !== undefined ? over.status : status === "all" ? "" : status;
    const nextPage = over.page !== undefined ? over.page : 1;
    const nextView = over.view !== undefined ? over.view : view;
    if (cohort) next.set("cohort", cohort);
    if (q) next.set("q", q);
    if (nextStatus && nextStatus !== "all") next.set("status", nextStatus);
    if (nextPage > 1) next.set("page", String(nextPage));
    if (nextView === "cards") next.set("view", "cards");
    const query = next.toString();
    return query ? `/admin/students?${query}` : "/admin/students";
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={status === "all" ? "Enrolled students" : "Students in this view"}
          value={roster.counts.total}
          foot={
            selectedName
              ? `${selectedName}${status === "all" ? "" : ` · ${status}`}`
              : status === "all"
                ? "Across every cohort"
                : `Filtered to ${status}, all cohorts`
          }
          tone="leaf"
          icon={Users}
        />
        <Stat
          label="Active this term"
          value={roster.counts.active}
          foot={roster.counts.active > 0 ? "On a cohort timetable and markable" : "Nobody is active yet"}
          tone="water"
          icon={UserRound}
          emphasis
        />
        <Stat
          label="Without a reg number"
          value={missingReg}
          foot={
            missingReg > 0
              ? "A data fault — admissions must reissue these"
              : roster.counts.total === 0
                ? "Nothing to check while the view is empty"
                : "Every student in this view carries a registration number"
          }
          tone={missingReg > 0 ? "clay" : "moss"}
          icon={IdCard}
        />
        <Stat
          label="Graduated"
          value={roster.counts.graduated}
          foot={
            roster.counts.withdrawn + roster.counts.suspended > 0
              ? `${roster.counts.withdrawn} withdrawn · ${roster.counts.suspended} suspended`
              : "No withdrawals or suspensions on file"
          }
          tone="gold"
          icon={GraduationCap}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Cohort roster</CardTitle>
          {canWrite ? (
            <Link
              href="/admin/students/invite"
              className="press ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast no-underline"
            >
              <UserPlus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              Invite a student
            </Link>
          ) : null}
          <form method="GET" action="/admin/students" className="relative w-full max-w-[17rem] md:ml-auto">
            {cohortParam ? <input type="hidden" name="cohort" value={cohortParam} /> : null}
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            {view === "cards" ? <input type="hidden" name="view" value="cards" /> : null}
            <label className="sr-only" htmlFor="roster-q">
              Search by name, email or registration number
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="roster-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Name, email or reg number"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
          <div
            role="group"
            aria-label="Roster layout"
            className="hidden items-center gap-1 rounded-xl border border-border bg-surface p-1 lg:flex"
          >
            {(
              [
                { key: "table", label: "Table", icon: Table2 },
                { key: "cards", label: "Cards", icon: LayoutGrid },
              ] as const
            ).map((option) => {
              const Icon = option.icon;
              const on = view === option.key;
              return (
                <Link
                  key={option.key}
                  href={filterHref({ view: option.key })}
                  aria-pressed={on}
                  className={`press inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold no-underline transition-colors ${
                    on ? "bg-accent text-accent-contrast" : "text-muted-foreground hover:text-heading"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  {option.label}
                </Link>
              );
            })}
          </div>
        </CardHeader>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Cohort
          </span>
          <Link
            href={filterHref({ cohort: null })}
            aria-current={cohortId === null ? "true" : undefined}
            className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
              cohortId === null
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
            }`}
          >
            All cohorts
          </Link>
          {cohorts.map((cohort) => {
            const active = cohort.id === cohortParam;
            return (
              <Link
                key={cohort.id}
                href={filterHref({ cohort: active ? null : cohort.id })}
                aria-current={active ? "true" : undefined}
                className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                <span className="min-w-0 truncate">{cohort.name}</span>
                <span className="shrink-0 text-[11px] opacity-80">{cohort.year}</span>
              </Link>
            );
          })}
          {cohorts.length === 0 ? (
            <Link href="/admin/cohorts" className="press inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-accent-strong no-underline hover:border-accent">
              No cohorts yet — create one
            </Link>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((chip) => {
            const active = chip.key === status;
            const count =
              chip.key === "all"
                ? roster.counts.total
                : chip.key === "invited"
                  ? roster.counts.invited
                  : roster.counts[chip.key as StudentDoc["status"]];
            return (
              <Link
                key={chip.key}
                href={filterHref({ status: active ? null : chip.key })}
                aria-pressed={active}
                className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {chip.label}
                <span className="text-[11px] opacity-80">{count ?? 0}</span>
              </Link>
            );
          })}
        </div>

        {(q || selectedName || status !== "all") && (
          <p className="mt-3 text-[12px] text-muted-foreground">
            {roster.total} student{roster.total === 1 ? "" : "es"} match
            {selectedName ? ` in ${selectedName}` : " across all cohorts"}
            {q ? ` for “${q}”` : ""}
            {status !== "all" ? ` · status: ${status}` : ""}.
            <Link href="/admin/students" className="ml-2 font-semibold text-accent-strong">
              Clear filters
            </Link>
          </p>
        )}

        {status === "invited" ? (
          <InvitedPanel invited={roster.invited} />
        ) : roster.rows.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<Users />}
            title={q ? "No student matches that search" : "The roster is empty"}
            hint={
              q
                ? "Try the registration number on its own, or the exact email address the applicant used. Names are matched as typed, including middle names."
                : "A row appears here the moment an application is admitted and a registration number is minted. Invites that were never accepted sit under the Invited filter instead."
            }
            action={
              q || status !== "all" || cohortParam ? (
                <Link
                  href="/admin/students"
                  className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
                >
                  Show everyone
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            {view === "cards" ? (
              <RosterCards
                rows={roster.rows}
                page={roster.page}
                pageSize={roster.pageSize}
                className="mt-4"
              />
            ) : (
              <>
                {/* Table by default on wide screens; seven columns cannot survive 390px,
                    so the same rows render as cards below lg. */}
                <div className="mt-4 hidden lg:block">
                  <RosterTable rows={roster.rows} page={roster.page} pageSize={roster.pageSize} />
                </div>
                <RosterCards
                  rows={roster.rows}
                  page={roster.page}
                  pageSize={roster.pageSize}
                  className="mt-4 lg:hidden"
                />
              </>
            )}
          </>
        )}

        {status !== "invited" && roster.pages > 1 ? (
          <nav
            className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
            aria-label="Pagination"
          >
            <p className="text-[12px] text-muted-foreground">
              Page {roster.page} of {roster.pages} · {roster.total} students
            </p>
            <div className="flex gap-2">
              <Link
                href={filterHref({ page: Math.max(1, roster.page - 1) })}
                aria-disabled={roster.page === 1}
                className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
                  roster.page === 1
                    ? "pointer-events-none border-border text-muted-foreground opacity-60"
                    : "border-border text-heading hover:border-accent"
                }`}
              >
                Previous
              </Link>
              <Link
                href={filterHref({ page: Math.min(roster.pages, roster.page + 1) })}
                aria-disabled={roster.page === roster.pages}
                className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
                  roster.page === roster.pages
                    ? "pointer-events-none border-border text-muted-foreground opacity-60"
                    : "border-border text-heading hover:border-accent"
                }`}
              >
                Next
              </Link>
            </div>
          </nav>
        ) : null}
      </Card>
    </div>
  );
}

function RosterTable({ rows, page, pageSize }: { rows: RosterRow[]; page: number; pageSize: number }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border-soft">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border bg-surface-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <th scope="col" className="w-12 px-3 py-2.5 font-bold">
              #
            </th>
            <th scope="col" className="min-w-[14rem] px-3 py-2.5 font-bold">
              Student
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              Reg number
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              Cohort
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              Status
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              Attendance
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              Last activity
            </th>
            <th scope="col" className="px-3 py-2.5">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-soft">
          {rows.map((row, index) => {
            const href = `/admin/students/${encodeURIComponent(row.userId)}`;
            return (
              <tr key={row.userId} className="transition-colors hover:bg-surface-2">
                <td className="px-3 py-2.5">
                  <span
                    style={toneStyle(toneFor(row.regId || row.userId, index))}
                    className="tint-chip inline-flex h-8 w-8 items-center justify-center rounded-lg text-[11px] font-bold"
                  >
                    {String(index + 1 + (page - 1) * pageSize).padStart(2, "0")}
                  </span>
                </td>
                <td className="max-w-[22rem] px-3 py-2.5">
                  <Link href={href} className="block min-w-0 no-underline">
                    <span className="block truncate text-[13px] font-semibold text-heading hover:underline">
                      {row.fullName}
                    </span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">{row.email}</span>
                  </Link>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[12px] font-semibold tracking-[0.03em] text-heading">
                  {row.regId ? (
                    row.regId
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-danger">
                      <CircleExclamationPoint className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                      Missing
                    </span>
                  )}
                </td>
                <td className="max-w-[14rem] truncate px-3 py-2.5 text-[12px] text-muted-foreground">
                  {row.cohortName}
                </td>
                <td className="px-3 py-2.5">
                  <Badge tone={STATUS_TONE[row.status]}>{row.status}</Badge>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[12px] font-semibold text-heading">
                  {row.attendancePercent === null ? (
                    <span className="font-normal text-muted-foreground">Not marked yet</span>
                  ) : (
                    `${row.attendancePercent}%`
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[11.5px] text-muted-foreground">
                  Admitted {formatWat(row.admittedAt, { day: "numeric", month: "short" })} ·{" "}
                  {relativeTime(row.admittedAt)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <Link
                    href={href}
                    aria-label={`Open ${row.fullName}`}
                    className="press inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground no-underline hover:bg-surface hover:text-heading"
                  >
                    <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RosterCards({
  rows,
  page,
  pageSize,
  className,
}: {
  rows: RosterRow[];
  page: number;
  pageSize: number;
  className?: string;
}) {
  return (
    <ul className={cn("space-y-2.5", className)}>
      {rows.map((row, index) => {
        const tone = toneFor(row.regId || row.userId, index);
        const href = `/admin/students/${encodeURIComponent(row.userId)}`;
        return (
          <li key={row.userId}>
            <Link
              href={href}
              style={toneStyle(tone)}
              className="lift tint-card press block p-3.5 no-underline"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="tint-chip inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11.5px] font-bold">
                  {String(index + 1 + (page - 1) * pageSize).padStart(2, "0")}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-semibold">{row.fullName}</span>
                  <span className="block truncate text-[11.5px]">{row.email}</span>
                </span>
              </span>
              <span className="mt-2 block text-[12px] font-semibold tracking-[0.03em]">
                {row.regId ? (
                  row.regId
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-bold">
                    <CircleExclamationPoint className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                    Missing
                  </span>
                )}
              </span>
              <span className="tint-muted mt-1 block truncate text-[12px]">{row.cohortName}</span>
              <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Badge tone={STATUS_TONE[row.status]}>{row.status}</Badge>
                <span className="text-[12px] font-semibold">
                  {row.attendancePercent === null ? "Not marked yet" : `${row.attendancePercent}% attendance`}
                </span>
              </span>
              <span className="tint-muted mt-1.5 block truncate text-[11.5px]">
                Admitted {formatWat(row.admittedAt, { day: "numeric", month: "short" })} ·{" "}
                {relativeTime(row.admittedAt)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * An invitation is not a student: there is no userId, no cohort row, nothing to
 * mark. It gets its own panel so the roster counts stay honest about who is
 * actually enrolled.
 */
function InvitedPanel({ invited }: { invited: Awaited<ReturnType<typeof listRoster>>["invited"] }) {  if (invited.length === 0) {
    return (
      <Empty
        className="mt-4"
        icon={<MailExclamationPoint />}
        title="No invitations waiting on an answer"
        hint="When the office admits a candidate, an activation link is emailed. Until it is accepted the person sits here, with a registration number reserved but no portal account."
      />
    );
  }
  return (
    <ul className="mt-4 space-y-2.5">
      {invited.map((row, index) => (
        <li
          key={row.id}
          style={toneStyle(toneFor(row.regId || row.email, index))}
          className="tint-card p-3.5"
        >
          <div className="flex flex-wrap items-start gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold">{row.name}</p>
              <p className="truncate text-[11.5px]">{row.email}</p>
            </div>
            <span className="tint-chip shrink-0 rounded-lg px-2 py-0.5 text-[11.5px] font-bold tracking-[0.03em]">
              {row.regId}
            </span>
          </div>
          <p className="tint-muted mt-2 text-[11.5px]">
            Invited {relativeTime(row.invitedAt)} · link expires{" "}
            {formatWat(row.expiresAt, { day: "numeric", month: "short" })}
          </p>
          <InvitationCancel id={row.id} name={row.name} />
        </li>
      ))}
      <li className="flex items-start gap-2.5 rounded-2xl bg-surface-2 px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
        <Art art="policy" className="h-8 w-8 shrink-0" />
        These people have no portal account yet, so they carry no attendance, marks or results. Cancelling
        one closes its emailed link; to try again, invite the same address afresh.
      </li>
    </ul>
  );
}
