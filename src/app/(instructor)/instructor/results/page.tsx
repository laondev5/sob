import Link from "next/link";
import { GraduationCap, Search, Users } from "lucide-react";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { InstructorTabs } from "@/components/instructor/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { pageOf, paginate } from "@/lib/pagination";
import { collections } from "@/lib/db/collections";
import type { ResultDoc, StudentDoc } from "@/lib/db/types";
import {
  instructorOptions,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Results & grades" };

const PAGE_SIZE = 20;

const GRADE_TONE: Record<string, "success" | "info" | "neutral" | "gold" | "warn" | "danger"> = {
  A: "success",
  B: "info",
  C: "gold",
  D: "neutral",
  E: "warn",
  F: "danger",
};

export default async function InstructorResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string; q?: string; page?: string; layout?: string }>;
}) {
  const session = await requireTeaching();
  const params = await searchParams;
  const scope = await teachingScope(session, params.as);
  const layout = viewOf(params.layout);
  const page = pageOf(params.page);
  const q = params.q?.trim() ?? "";
  const instructors = scope.isStaff ? await instructorOptions() : [];

  const { modules, students, results } = await collections();
  const moduleFilter = scope.overseesAll ? {} : { instructorId: scope.ownerId };
  const ownedModules = await modules
    .find(moduleFilter, { projection: { cohortId: 1 } })
    .limit(200)
    .toArray();

  const cohortIds = Array.from(
    new Set(ownedModules.map((m) => m.cohortId).filter((id): id is any => Boolean(id))),
  );

  const studentFilter: any = {};
  if (!scope.overseesAll && cohortIds.length > 0) {
    studentFilter.cohortId = { $in: cohortIds };
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    studentFilter.$or = [
      { fullName: new RegExp(escaped, "i") },
      { email: new RegExp(escaped, "i") },
      { regId: new RegExp(escaped, "i") },
    ];
  }

  const allStudents = (await students.find(studentFilter).sort({ fullName: 1 }).limit(500).toArray()) as StudentDoc[];
  const userIds = allStudents.map((s) => s.userId);

  const allResults = userIds.length > 0
    ? (await results.find({ userId: { $in: userIds } }).limit(500).toArray())
    : [];

  const resultsByUser = new Map(allResults.map((r) => [r.userId, r as ResultDoc]));

  const rows = allStudents.map((student) => {
    const result = resultsByUser.get(student.userId);
    return {
      userId: student.userId,
      fullName: student.fullName,
      email: student.email,
      regId: student.regId || "",
      status: student.status,
      grade: result?.grade ?? null,
      overall: result?.overall ?? null,
      published: result?.published ?? false,
    };
  });

  const paged = paginate(rows, page, PAGE_SIZE);

  const gradedCount = rows.filter((r) => r.grade).length;
  const publishedCount = rows.filter((r) => r.published).length;
  const avgPercent =
    rows.length > 0
      ? Math.round(rows.reduce((sum, r) => sum + (r.overall ?? 0), 0) / rows.length)
      : 0;

  const basePath = withAs("/instructor/results", scope);

  const hrefFor = (over: { q?: string; page?: number; layout?: ViewMode }) => {
    const next = new URLSearchParams();
    const nextQ = over.q !== undefined ? over.q : q;
    const nextPage = over.page !== undefined ? over.page : page;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    if (scope.actingAs) next.set("as", scope.ownerId);
    if (nextQ) next.set("q", nextQ);
    if (nextPage > 1) next.set("page", String(nextPage));
    if (nextLayout === "cards") next.set("layout", "cards");
    const query = next.toString();
    return query ? `/instructor/results?${query}` : basePath;
  };

  return (
    <div className="space-y-5">
      <ScopeBar scope={scope} instructors={instructors} basePath={withAs("/instructor", scope)} />
      <InstructorTabs active="results" basePath={withAs("/instructor", scope)} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Students graded"
          value={gradedCount}
          foot={`Out of ${rows.length} students in my cohorts`}
          tone="leaf"
          icon={GraduationCap}
        />
        <Stat
          label="Results published"
          value={publishedCount}
          foot={publishedCount > 0 ? "Visible to students" : "Nothing published yet"}
          tone="water"
          icon={GraduationCap}
          emphasis
        />
        <Stat
          label="Average score"
          value={rows.length > 0 ? `${avgPercent}%` : "—"}
          foot="Across all graded students"
          tone="gold"
          icon={GraduationCap}
        />
        <Stat
          label="Pending"
          value={rows.length - gradedCount}
          foot={rows.length - gradedCount > 0 ? "Still need grades" : "Everyone is graded"}
          tone={rows.length - gradedCount > 0 ? "clay" : "leaf"}
          icon={GraduationCap}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Student results</CardTitle>
          <ViewToggle view={layout} hrefFor={(v) => hrefFor({ layout: v })} />
          <form method="GET" action="/instructor/results" className="relative w-full max-w-[17rem] md:ml-auto">
            {scope.actingAs ? <input type="hidden" name="as" value={scope.ownerId} /> : null}
            {layout === "cards" ? <input type="hidden" name="layout" value="cards" /> : null}
            <label className="sr-only" htmlFor="results-q">
              Search by name, email or registration number
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="results-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Name, email or reg number"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
        </CardHeader>

        {paged.rows.length === 0 ? (
          <Empty
            icon={<Users />}
            title={q ? "No students match this search" : "No students in your cohorts yet"}
            hint={
              q
                ? "Try a different name, email or registration number."
                : "Students appear here once they are admitted to a cohort where you teach."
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
            label="Student results"
            className="mt-4"
            columns={[
              { label: "Student" },
              { label: "Reg number" },
              { label: "Grade" },
              { label: "Score" },
              { label: "Published" },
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
                row.grade ? (
                  <Badge key="grade" tone={GRADE_TONE[row.grade] ?? "neutral"}>
                    {row.grade}
                  </Badge>
                ) : (
                  <span className="text-[12px] text-muted-foreground" key="grade">
                    Pending
                  </span>
                ),
                row.overall !== null ? (
                  <span className="text-[12.5px] text-heading" key="percent">
                    {row.overall}%
                  </span>
                ) : (
                  <span className="text-[12px] text-muted-foreground" key="percent">
                    —
                  </span>
                ),
                <Badge key="pub" tone={row.published ? "success" : "neutral"}>
                  {row.published ? "Yes" : "No"}
                </Badge>,
              ],
            }))}
          />
        )}

        {paged.pages > 1 ? (
          <Pager
            page={paged.page}
            pages={paged.pages}
            total={rows.length}
            noun="students"
            hrefFor={(p) => hrefFor({ page: p })}
          />
        ) : null}
      </Card>
    </div>
  );
}

function StudentCard({ student }: { student: any }) {
  return (
    <div className="lift rounded-2xl border border-border bg-surface p-4 shadow-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-heading">{student.fullName}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{student.email}</p>
        </div>
        {student.grade ? (
          <Badge tone={GRADE_TONE[student.grade] ?? "neutral"}>{student.grade}</Badge>
        ) : (
          <Badge tone="neutral">Pending</Badge>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
        <div>
          <p className="text-muted-foreground">Reg number</p>
          <p className="font-mono text-heading">{student.regId || "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Score</p>
          <p className="text-heading">{student.overall !== null ? `${student.overall}%` : "—"}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-[11.5px]">
        <span className="text-muted-foreground">Published</span>
        <span className={student.published ? "text-success" : "text-muted-foreground"}>
          {student.published ? "Yes" : "No"}
        </span>
      </div>
    </div>
  );
}
