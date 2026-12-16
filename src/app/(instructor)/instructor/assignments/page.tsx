import Link from "next/link";
import { FileText, Inbox, Search } from "lucide-react";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { InstructorTabs } from "@/components/instructor/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { pageOf, paginate } from "@/lib/pagination";
import {
  instructorAssignments,
  type InstructorAssignmentRow,
} from "@/lib/services/instructor";
import {
  instructorOptions,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assignment marking" };

const PAGE_SIZE = 15;

const STATUS_TONE: Record<string, "success" | "info" | "neutral"> = {
  draft: "neutral",
  published: "info",
  closed: "success",
};

export default async function InstructorAssignmentsPage({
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
  const status = params.status ?? "all";
  const instructors = scope.isStaff ? await instructorOptions() : [];

  const result = await instructorAssignments(scope, { q, status, page, pageSize: PAGE_SIZE });

  const totalSubmitted = result.rows.reduce((sum, r) => sum + r.submitted, 0);
  const totalGraded = result.rows.reduce((sum, r) => sum + r.graded, 0);
  const awaitingMark = totalSubmitted - totalGraded;

  const basePath = withAs("/instructor/assignments", scope);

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
    return query ? `/instructor/assignments?${query}` : basePath;
  };

  return (
    <div className="space-y-5">
      <ScopeBar scope={scope} instructors={instructors} basePath={withAs("/instructor", scope)} />
      <InstructorTabs active="assignments" basePath={withAs("/instructor", scope)} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Assignments"
          value={result.total}
          foot="In the cohorts I teach"
          tone="leaf"
          icon={FileText}
        />
        <Stat
          label="Submissions"
          value={totalSubmitted}
          foot="Students have turned these in"
          tone="water"
          icon={Inbox}
          emphasis
        />
        <Stat
          label="Awaiting a mark"
          value={awaitingMark}
          foot={awaitingMark > 0 ? "Still need grading" : "Everything is graded"}
          tone={awaitingMark > 0 ? "clay" : "leaf"}
          icon={FileText}
        />
        <Stat
          label="Graded"
          value={totalGraded}
          foot="Returned to students"
          tone="gold"
          icon={FileText}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Assignment marking</CardTitle>
          <ViewToggle view={layout} hrefFor={(v) => hrefFor({ layout: v })} />
          <form method="GET" action="/instructor/assignments" className="relative w-full max-w-[17rem] md:ml-auto">
            {scope.actingAs ? <input type="hidden" name="as" value={scope.ownerId} /> : null}
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            {layout === "cards" ? <input type="hidden" name="layout" value="cards" /> : null}
            <label className="sr-only" htmlFor="assignments-q">
              Search by assignment title
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="assignments-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search assignments"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
        </CardHeader>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "published", "closed"] as const).map((chip) => {
            const active = chip === status;
            const count =
              chip === "all"
                ? result.rows.length
                : result.rows.filter((r) => r.status === chip).length;
            return (
              <Link
                key={chip}
                href={hrefFor({ status: active ? "all" : chip, page: 1 })}
                aria-pressed={active}
                className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors no-underline ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {chip === "all" ? "All" : chip.charAt(0).toUpperCase() + chip.slice(1)}
                <span className="text-[11px] opacity-70">{count}</span>
              </Link>
            );
          })}
        </div>

        {result.rows.length === 0 ? (
          <Empty
            icon={<FileText />}
            title={q ? "No assignments match this search" : "No assignments in your cohorts yet"}
            hint={
              q
                ? "Try a different assignment title."
                : "Assignments appear here once they are published for a cohort where you teach."
            }
          />
        ) : layout === "cards" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {result.rows.map((assignment) => (
              <AssignmentCard key={assignment.id} assignment={assignment} />
            ))}
          </div>
        ) : (
          <DataTable
            label="Assignment marking"
            className="mt-4"
            columns={[
              { label: "Assignment" },
              { label: "Cohort" },
              { label: "Due" },
              { label: "Submitted" },
              { label: "Graded" },
              { label: "Late" },
            ]}
            rows={result.rows.map((row) => ({
              cells: [
                <div className="min-w-0" key="title">
                  <p className="truncate text-[13px] font-semibold text-heading">{row.title}</p>
                  <p className="truncate text-[11.5px] text-muted-foreground">
                    {row.moduleTitle ?? `Month ${row.modulePosition ?? "?"}`}
                  </p>
                </div>,
                <span className="text-[12.5px] text-heading" key="cohort">
                  {row.cohortName}
                </span>,
                <span className="text-[12px] text-heading" key="due">
                  {formatWat(row.dueAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>,
                <span className="text-[12.5px] text-heading" key="sub">
                  {row.submitted}/{row.enrolled}
                </span>,
                <span className="text-[12.5px] text-heading" key="graded">
                  {row.graded}/{row.submitted}
                </span>,
                row.late > 0 ? (
                  <Badge key="late" tone="warn">
                    {row.late} late
                  </Badge>
                ) : (
                  <span className="text-[12px] text-muted-foreground" key="late">
                    None
                  </span>
                ),
              ],
            }))}
          />
        )}

        {result.pages > 1 ? (
          <Pager
            page={result.page}
            pages={result.pages}
            total={result.total}
            noun="assignments"
            hrefFor={(p) => hrefFor({ page: p })}
          />
        ) : null}
      </Card>
    </div>
  );
}

function AssignmentCard({ assignment }: { assignment: InstructorAssignmentRow }) {
  const progress = assignment.enrolled > 0 ? Math.round((assignment.submitted / assignment.enrolled) * 100) : 0;
  return (
    <div className="lift rounded-2xl border border-border bg-surface p-4 shadow-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-heading">{assignment.title}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{assignment.cohortName}</p>
        </div>
        <Badge tone={STATUS_TONE[assignment.status] ?? "neutral"}>{assignment.status}</Badge>
      </div>
      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted-foreground">Submitted</span>
          <span className="font-semibold text-heading">
            {assignment.submitted}/{assignment.enrolled}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-muted-foreground">Graded</span>
          <span className="text-heading">
            {assignment.graded}/{assignment.submitted}
          </span>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-[11.5px]">
        <span className="text-muted-foreground">Due</span>
        <span className="text-heading">
          {formatWat(assignment.dueAt, { day: "numeric", month: "short" })}
        </span>
      </div>
    </div>
  );
}
