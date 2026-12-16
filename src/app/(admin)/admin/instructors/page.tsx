import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CircleCheck,
  ShieldCheck,
  UserCog,
  UserPlus,
  Video,
} from "lucide-react";
import { InstructorCreateDialog, InstructorRowActions } from "@/components/admin/instructor-manager";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStaff, roleOf } from "@/lib/session";
import { instructorsSnapshot, type InstructorAdminRow } from "@/lib/services/admin-instructors";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Instructors & teaching" };

const PAGE_SIZE = 20;

function InstructorBadges({ row }: { row: InstructorAdminRow }) {
  return (
    <>
      {row.connected ? (
        <Badge tone="success">
          <CircleCheck className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
          Google · {row.googleEmail}
        </Badge>
      ) : (
        <Badge tone="neutral">Google not connected</Badge>
      )}
      {row.needsAttention ? <Badge tone="warn">Needs reconnect</Badge> : null}
      {row.courses === 0 ? <Badge tone="warn">No month assigned</Badge> : null}
      {row.mustChangePassword ? <Badge tone="gold">Password change pending</Badge> : null}
    </>
  );
}

function OpenWorkspaceLink({ id }: { id: string }) {
  return (
    <Link
      href={`/instructor?as=${id}`}
      className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading no-underline transition-colors hover:border-accent"
    >
      Open their workspace
      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
    </Link>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function AdminInstructorsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; view?: string }>;
}) {
  const session = await requireStaff();
  const role = roleOf(session);
  const canWrite = role === "admin" || role === "super_admin";
  const canDelete = role === "super_admin";
  const params = await searchParams;
  const view = viewOf(params.view);
  const snapshot = await instructorsSnapshot();
  const { rows: allRows, totals } = snapshot;
  const paged = paginate(allRows, pageOf(params.page), PAGE_SIZE);
  const rows = paged.rows;

  const hrefFor = (over: { page?: number; view?: ViewMode }) => {
    const next = new URLSearchParams();
    const nextPage = over.page ?? 1;
    const nextView = over.view ?? view;
    if (nextPage > 1) next.set("page", String(nextPage));
    if (nextView === "cards") next.set("view", "cards");
    const query = next.toString();
    return query ? `/admin/instructors?${query}` : "/admin/instructors";
  };

  return (
    <div className="space-y-5">
      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-[56ch]">
            <p className="eyebrow">Programme administration</p>
            <h1 className="mt-1.5 text-[1.6rem] leading-tight">Instructors &amp; teaching</h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
              Instructor accounts sign in at their own door — <code className="font-mono">/instructor/sign-in</code>{" "}
              — and manage the course months assigned to them: plan, materials, classes, rosters and
              their own Google connection. You can open any instructor’s workspace to see it as they do,
              or enter it as yourself to work on any course with your own admin account.
            </p>
          </div>
          <Link
            href="/instructor"
            className="press inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
          >
            <BookOpen className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Open instructor workspace
          </Link>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Instructors"
          value={totals.instructors}
          foot="Accounts with the instructor role"
          tone="leaf"
          icon={UserCog}
        />
        <Stat
          label="Google connected"
          value={`${totals.connected}/${totals.instructors}`}
          foot={
            totals.instructors === 0
              ? "No instructor accounts yet"
              : totals.connected === totals.instructors
                ? "Every instructor can host a Meet room"
                : "Not everyone can host a Meet room yet"
          }
          tone="water"
          icon={Video}
          emphasis
        />
        <Stat
          label="Months assigned"
          value={totals.courses}
          foot="Course months owned by instructors"
          tone="gold"
          icon={BookOpen}
        />
        <Stat
          label="Classes they host"
          value={totals.classesAhead}
          foot="Upcoming classes on instructor Google accounts"
          tone="moss"
          icon={CalendarClock}
        />
      </div>

      {canWrite ? null : (
        <Note tone="info" icon={<ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          Reviewers can see the teaching roster but only an admin or super admin can create or edit
          instructor accounts.
        </Note>
      )}

      <Card className="min-w-0 p-5">
        <CardHeader className="mb-3 flex-wrap gap-3">
          <div className="min-w-0">
            <CardTitle>Instructor accounts</CardTitle>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {paged.total} {paged.total === 1 ? "account" : "accounts"}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={view} hrefFor={(next) => hrefFor({ view: next })} label="Instructor accounts layout" />
            {canWrite ? <InstructorCreateDialog /> : null}
          </div>
        </CardHeader>

        {rows.length === 0 ? (
          <Empty
            icon={<UserPlus />}
            title="No instructor accounts yet"
            hint="Use New instructor above to give a teacher their own sign-in. Until then, the programme team can still teach any month themselves — every staff account has the instructor workspace — and instructors can be added at any time."
            action={
              <Link
                href="/instructor"
                className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
              >
                <BookOpen className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                Enter the workspace as programme team
              </Link>
            }
          />
        ) : view === "cards" ? (
          <ul className="space-y-2.5">
            {rows.map((row, index) => (
              <li key={row.id}>
                <div style={toneStyle(toneFor(row.id, index))} className="tint-card p-3.5">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5">
                    <span className="tint-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[12px] font-bold">
                      {initials(row.name) || "IN"}
                    </span>
                    <div className="min-w-0 flex-1 basis-[14rem]">
                      <p className="truncate text-[13.5px] font-semibold text-heading">{row.name}</p>
                      <p className="truncate text-[12px] text-muted-foreground">{row.email}</p>
                      <p className="tint-muted mt-1 truncate text-[11.5px]">
                        {row.courses} month{row.courses === 1 ? "" : "s"} assigned · {row.classesHosted}{" "}
                        class{row.classesHosted === 1 ? "" : "es"} hosted
                        {row.classesAhead > 0 ? ` · ${row.classesAhead} ahead` : ""} · added{" "}
                        {formatWat(row.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <InstructorBadges row={row} />
                      </div>
                      {row.needsAttention ? (
                        <p className="tint-muted mt-1.5 break-words text-[11.5px] leading-snug">
                          {row.needsAttention}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <InstructorRowActions
                          instructor={{ id: row.id, name: row.name, email: row.email }}
                          canDelete={canDelete}
                        />
                      </div>
                      <OpenWorkspaceLink id={row.id} />
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <DataTable
            label="Instructor accounts"
            columns={[
              { label: "Instructor", className: "min-w-[14rem]" },
              { label: "Months" },
              { label: "Classes" },
              { label: "Added" },
              { label: "Standing", className: "min-w-[11rem]" },
              { label: <span className="sr-only">Actions</span>, className: "text-right" },
            ]}
            rows={rows.map((row) => ({
              cells: [
                {
                  node: (
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="tint-chip inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-[11px] font-bold text-muted-foreground">
                        {initials(row.name) || "IN"}
                      </span>
                      <div className="min-w-0">
                        <p className="max-w-[16rem] truncate text-[13px] font-semibold text-heading">{row.name}</p>
                        <p className="max-w-[16rem] truncate text-[11.5px] text-muted-foreground">{row.email}</p>
                      </div>
                    </div>
                  ),
                },
                {
                  node: <span className="whitespace-nowrap text-[12.5px] font-semibold text-heading">{row.courses}</span>,
                },
                {
                  node: (
                    <span className="whitespace-nowrap text-[12.5px] text-heading">
                      {row.classesHosted}
                      {row.classesAhead > 0 ? (
                        <span className="block text-[11px] text-muted-foreground">{row.classesAhead} ahead</span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  node: (
                    <span className="whitespace-nowrap text-[11.5px] text-muted-foreground">
                      {formatWat(row.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  ),
                },
                {
                  node: (
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <InstructorBadges row={row} />
                      </div>
                      {row.needsAttention ? (
                        <p className="mt-1 max-w-[16rem] break-words text-[11px] leading-snug text-muted-foreground">
                          {row.needsAttention}
                        </p>
                      ) : null}
                    </div>
                  ),
                },
                {
                  className: "text-right",
                  node: (
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <InstructorRowActions
                        instructor={{ id: row.id, name: row.name, email: row.email }}
                        canDelete={canDelete}
                      />
                      <OpenWorkspaceLink id={row.id} />
                    </div>
                  ),
                },
              ],
            }))}
          />
        )}

        <Pager
          page={paged.page}
          pages={paged.pages}
          total={paged.total}
          noun={paged.total === 1 ? "account" : "accounts"}
          hrefFor={(next) => hrefFor({ page: next })}
        />
      </Card>

      <Note tone="info" icon={<ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
        <p className="min-w-0 break-words">
          <strong className="font-semibold">Staff teach too.</strong> {snapshot.staffCount} staff account
          {snapshot.staffCount === 1 ? " also has" : "s also have"} the instructor workspace: open{" "}
          <Link href="/instructor" className="font-semibold underline underline-offset-4">
            /instructor
          </Link>{" "}
          to run courses and host classes on your own admin Google account, or use “Viewing as” there to
          work as any instructor above. Staff changes made on an instructor’s behalf are recorded against
          the staff actor in the audit log.
        </p>
      </Note>
    </div>
  );
}
