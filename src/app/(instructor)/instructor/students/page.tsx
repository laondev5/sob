import Link from "next/link";
import {
  BookOpen,
  CalendarClock,
  GraduationCap,
  Search,
  Users,
} from "lucide-react";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { InstructorTabs } from "@/components/instructor/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { pageOf, paginate } from "@/lib/pagination";
import type { StudentDoc } from "@/lib/db/types";
import { instructorRoster, type InstructorStudentRow } from "@/lib/services/instructor";
import {
  instructorOptions,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "My students" };

const PAGE_SIZE = 20;

const STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "graduated", label: "Graduated" },
  { key: "suspended", label: "Suspended" },
  { key: "withdrawn", label: "Withdrawn" },
];

const STATUS_TONE: Record<StudentDoc["status"], "success" | "gold" | "danger" | "neutral"> = {
  active: "success",
  graduated: "gold",
  suspended: "danger",
  withdrawn: "neutral",
};

export default async function InstructorStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string; q?: string; status?: string; page?: string; layout?: string }>;
}) {
  const session = await requireTeaching();
  const params = await searchParams;
  const scope = await teachingScope(session, params.as);
  const layout = viewOf(params.layout);
  const page = pageOf(params.page);
  const q = params.q?.trim() ?? "";
  const status = STATUS_FILTERS.some((f) => f.key === params.status) ? params.status! : "all";
  const instructors = scope.isStaff ? await instructorOptions() : [];

  const roster = await instructorRoster(scope, { q, status, page, pageSize: PAGE_SIZE });

  const activeCount = roster.rows.filter((r) => r.status === "active").length;
  const avgAttendance =
    roster.rows.length > 0
      ? Math.round(
          roster.rows.reduce((sum, r) => sum + (r.attendancePercent ?? 0), 0) /
            Math.max(1, roster.rows.filter((r) => r.attendancePercent !== null).length),
        )
      : 0;

  const basePath = withAs("/instructor/students", scope);

  const hrefFor = (over: { q?: string; status?: string; page?: number; layout?: ViewMode }) => {
    const next = new URLSearchParams();
    const nextQ = over.q !== undefined ? over.q : q;
    const nextStatus = over.status !== undefined ? over.status : status;
    const nextPage = over.page !== undefined ? over.page : page;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    if (scope.actingAs) next.set("as", scope.ownerId);
    if (nextQ) next.set("q", nextQ);
    if (nextStatus && nextStatus !== "all") next.set("status", nextStatus);
    if (nextPage > 1) next.set("page", String(nextPage));
    if (nextLayout === "cards") next.set("layout", "cards");
    const query = next.toString();
    return query ? `/instructor/students?${query}` : basePath;
  };

  const paged = paginate(roster.rows, page, PAGE_SIZE);

  return (
    <div className="space-y-5">
      <ScopeBar scope={scope} instructors={instructors} basePath={withAs("/instructor", scope)} />
      <InstructorTabs active="students" basePath={withAs("/instructor", scope)} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Students in my cohorts"
          value={roster.total}
          foot={status === "all" ? "Across every cohort I teach" : `Filtered to ${status}`}
          tone="leaf"
          icon={Users}
        />
        <Stat
          label="Active right now"
          value={activeCount}
          foot={activeCount > 0 ? "On a timetable and markable" : "Nobody is active yet"}
          tone="water"
          icon={GraduationCap}
          emphasis
        />
        <Stat
          label="Average attendance"
          value={roster.rows.length > 0 ? `${avgAttendance}%` : "—"}
          foot={roster.rows.length > 0 ? "Across students with attendance records" : "No attendance data yet"}
          tone="gold"
          icon={CalendarClock}
        />
        <Stat
          label="Cohorts I teach"
          value={roster.cohortIds.length}
          foot={
            roster.cohortIds.length > 0
              ? Array.from(roster.cohortNames.values()).slice(0, 2).join(", ")
              : "No cohort-specific modules assigned"
          }
          tone="berry"
          icon={BookOpen}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Students in my cohorts</CardTitle>
          <ViewToggle view={layout} hrefFor={(v) => hrefFor({ layout: v })} />
          <form method="GET" action="/instructor/students" className="relative w-full max-w-[17rem] md:ml-auto">
            {scope.actingAs ? <input type="hidden" name="as" value={scope.ownerId} /> : null}
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            {layout === "cards" ? <input type="hidden" name="layout" value="cards" /> : null}
            <label className="sr-only" htmlFor="students-q">
              Search by name, email or registration number
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="students-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Name, email or reg number"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
        </CardHeader>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((chip) => {
            const active = chip.key === status;
            return (
              <Link
                key={chip.key}
                href={hrefFor({ status: active ? "all" : chip.key, page: 1 })}
                aria-pressed={active}
                className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors no-underline ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {chip.label}
              </Link>
            );
          })}
        </div>

        {roster.rows.length === 0 ? (
          <Empty
            icon={<Users />}
            title={q ? "No students match this search" : "No students in your cohorts yet"}
            hint={
              q
                ? "Try a different name, email or registration number."
                : "Students appear here once they are admitted to a cohort where you teach a module."
            }
          />
        ) : layout === "cards" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {paged.rows.map((student) => (
              <StudentCard key={student.userId} student={student} />
            ))}
          </div>
        ) : (
          <DataTable
            label="Students in my cohorts"
            className="mt-4"
            columns={[
              { label: "Student" },
              { label: "Reg number" },
              { label: "Cohort" },
              { label: "Status" },
              { label: "Attendance" },
              { label: "Admitted" },
            ]}
            rows={paged.rows.map((row) => ({
              cells: [
                <div className="min-w-0" key="name">
                  <p className="truncate text-[13px] font-semibold text-heading">{row.fullName}</p>
                  <p className="truncate text-[11.5px] text-muted-foreground">{row.email}</p>
                </div>,
                <span className="font-mono text-[12px] text-heading" key="reg">
                  {row.regId || "—"}
                </span>,
                <span className="text-[12.5px] text-heading" key="cohort">
                  {row.cohortName}
                </span>,
                <Badge key="status" tone={STATUS_TONE[row.status]}>
                  {row.status}
                </Badge>,
                row.attendancePercent !== null ? (
                  <span className="text-[12.5px] text-heading" key="att">
                    {row.attendancePercent}%
                  </span>
                ) : (
                  <span className="text-[12px] text-muted-foreground" key="att">
                    No data
                  </span>
                ),
                <span className="text-[12px] text-muted-foreground" key="adm">
                  {formatWat(row.admittedAt, { day: "numeric", month: "short" })}
                </span>,
              ],
            }))}
          />
        )}

        {paged.pages > 1 ? (
          <Pager
            page={paged.page}
            pages={paged.pages}
            total={roster.total}
            noun="students"
            hrefFor={(p) => hrefFor({ page: p })}
          />
        ) : null}
      </Card>
    </div>
  );
}

function StudentCard({ student }: { student: InstructorStudentRow }) {
  return (
    <div className="lift rounded-2xl border border-border bg-surface p-4 shadow-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-heading">{student.fullName}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{student.email}</p>
        </div>
        <Badge tone={STATUS_TONE[student.status]}>{student.status}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
        <div>
          <p className="text-muted-foreground">Reg number</p>
          <p className="font-mono text-heading">{student.regId || "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Attendance</p>
          <p className="text-heading">
            {student.attendancePercent !== null ? `${student.attendancePercent}%` : "No data"}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-[11.5px]">
        <span className="text-muted-foreground">{student.cohortName}</span>
        <span className="text-muted-foreground">
          {formatWat(student.admittedAt, { day: "numeric", month: "short", year: "numeric" })}
        </span>
      </div>
    </div>
  );
}
