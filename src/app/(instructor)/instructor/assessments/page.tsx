import Link from "next/link";
import { ClipboardCheck, Clock3, Search } from "lucide-react";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { InstructorTabs } from "@/components/instructor/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { pageOf, paginate } from "@/lib/pagination";
import { collections } from "@/lib/db/collections";
import type { AssessmentDoc } from "@/lib/db/types";
import {
  instructorOptions,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assessments & papers" };

const PAGE_SIZE = 15;

const STATUS_TONE: Record<string, "success" | "info" | "warn" | "neutral"> = {
  draft: "neutral",
  scheduled: "info",
  open: "warn",
  closed: "success",
};

export default async function InstructorAssessmentsPage({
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

  const { modules, assessments } = await collections();
  const moduleFilter = scope.overseesAll ? {} : { instructorId: scope.ownerId };
  const ownedModules = await modules
    .find(moduleFilter, { projection: { cohortId: 1 } })
    .limit(200)
    .toArray();

  const cohortIds = Array.from(
    new Set(ownedModules.map((m) => m.cohortId).filter((id): id is any => Boolean(id))),
  );

  const filter: any = {};
  if (!scope.overseesAll && cohortIds.length > 0) {
    filter.cohortId = { $in: cohortIds };
  }
  if (status !== "all") {
    filter.status = status;
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.title = new RegExp(escaped, "i");
  }

  const allAssessments = (await assessments.find(filter).sort({ closeAt: -1 }).limit(200).toArray()) as AssessmentDoc[];
  const paged = paginate(allAssessments, page, PAGE_SIZE);

  const openCount = allAssessments.filter((a) => a.status === "open").length;
  const closedCount = allAssessments.filter((a) => a.status === "closed").length;
  const scheduledCount = allAssessments.filter((a) => a.status === "scheduled").length;

  const basePath = withAs("/instructor/assessments", scope);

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
    return query ? `/instructor/assessments?${query}` : basePath;
  };

  return (
    <div className="space-y-5">
      <ScopeBar scope={scope} instructors={instructors} basePath={withAs("/instructor", scope)} />
      <InstructorTabs active="assessments" basePath={withAs("/instructor", scope)} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Assessments"
          value={allAssessments.length}
          foot="In the cohorts I teach"
          tone="leaf"
          icon={ClipboardCheck}
        />
        <Stat
          label="Open now"
          value={openCount}
          foot={openCount > 0 ? "Students can take these" : "None are open"}
          tone="water"
          icon={Clock3}
          emphasis
        />
        <Stat
          label="Scheduled"
          value={scheduledCount}
          foot="Coming up on the calendar"
          tone="gold"
          icon={ClipboardCheck}
        />
        <Stat
          label="Completed"
          value={closedCount}
          foot="Already closed"
          tone="moss"
          icon={ClipboardCheck}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Assessments in my cohorts</CardTitle>
          <ViewToggle view={layout} hrefFor={(v) => hrefFor({ layout: v })} />
          <form method="GET" action="/instructor/assessments" className="relative w-full max-w-[17rem] md:ml-auto">
            {scope.actingAs ? <input type="hidden" name="as" value={scope.ownerId} /> : null}
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            {layout === "cards" ? <input type="hidden" name="layout" value="cards" /> : null}
            <label className="sr-only" htmlFor="assessments-q">
              Search by assessment title
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="assessments-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search assessments"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
        </CardHeader>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "scheduled", "open", "closed", "draft"] as const).map((chip) => {
            const active = chip === status;
            const count =
              chip === "all"
                ? allAssessments.length
                : allAssessments.filter((a) => a.status === chip).length;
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

        {paged.rows.length === 0 ? (
          <Empty
            icon={<ClipboardCheck />}
            title={q ? "No assessments match this search" : "No assessments in your cohorts yet"}
            hint={
              q
                ? "Try a different assessment title."
                : "Assessments appear here once they are created for a cohort where you teach."
            }
          />
        ) : layout === "cards" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {paged.rows.map((assessment) => (
              <AssessmentCard key={String(assessment._id)} assessment={assessment} />
            ))}
          </div>
        ) : (
          <DataTable
            label="Assessments in my cohorts"
            className="mt-4"
            columns={[
              { label: "Assessment" },
              { label: "Window" },
              { label: "Duration" },
              { label: "Status" },
            ]}
            rows={paged.rows.map((row) => ({
              cells: [
                <div className="min-w-0" key="title">
                  <p className="truncate text-[13px] font-semibold text-heading">{row.title}</p>
                  <p className="truncate text-[11.5px] text-muted-foreground">{row.kind}</p>
                </div>,
                <span className="text-[12px] text-heading" key="window">
                  {formatWat(row.openAt, { day: "numeric", month: "short" })} —{" "}
                  {formatWat(row.closeAt, { day: "numeric", month: "short" })}
                </span>,
                row.durationMinutes ? (
                  <span className="text-[12.5px] text-heading" key="dur">
                    {row.durationMinutes} min
                  </span>
                ) : (
                  <span className="text-[12px] text-muted-foreground" key="dur">
                    —
                  </span>
                ),
                <Badge key="status" tone={STATUS_TONE[row.status] ?? "neutral"}>
                  {row.status}
                </Badge>,
              ],
            }))}
          />
        )}

        {paged.pages > 1 ? (
          <Pager
            page={paged.page}
            pages={paged.pages}
            total={allAssessments.length}
            noun="assessments"
            hrefFor={(p) => hrefFor({ page: p })}
          />
        ) : null}
      </Card>
    </div>
  );
}

function AssessmentCard({ assessment }: { assessment: AssessmentDoc }) {
  return (
    <div className="lift rounded-2xl border border-border bg-surface p-4 shadow-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-heading">{assessment.title}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{assessment.kind}</p>
        </div>
        <Badge tone={STATUS_TONE[assessment.status] ?? "neutral"}>{assessment.status}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
        <div>
          <p className="text-muted-foreground">Opens</p>
          <p className="text-heading">
            {formatWat(assessment.openAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Closes</p>
          <p className="text-heading">
            {formatWat(assessment.closeAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
      </div>
    </div>
  );
}
