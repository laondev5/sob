import Link from "next/link";
import { ArrowRight, CircleCheck, ClipboardCheck, Clock, FileText, Inbox, SquarePen } from "lucide-react";
import { AssessmentsPane } from "@/components/portal/assessments-pane";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStudent } from "@/lib/session";
import { listAssignments } from "@/lib/services/assignments";
import { studentScope } from "@/lib/services/students";
import { formatWat, relativeTime, timeUntil } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assignments & assessments" };

const STATE_LABEL: Record<string, string> = {
  unopened: "Opens later",
  open: "Open",
  due_soon: "Due soon",
  grace: "In grace",
  closed: "Closed",
  submitted: "Submitted",
  graded: "Marked",
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "outstanding", label: "To do" },
  { key: "due_soon", label: "Due soon" },
  { key: "submitted", label: "Submitted" },
  { key: "graded", label: "Marked" },
  { key: "closed", label: "Closed" },
] as const;

export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; tab?: string; layout?: string; page?: string }>;
}) {
  const session = await requireStudent();
  const params = await searchParams;
  const scope = await studentScope(session.user.id);
  const now = new Date();
  const tab = params.tab === "assessments" ? "assessments" : "assignments";
  const layout = viewOf(params.layout);
  const PAGE_SIZE = 10;

  if (!scope) {
    return (
      <Empty
        icon={<FileText />}
        title="No cohort assigned yet"
        hint="Assignments and papers are set per cohort. Once admissions attach you to a cohort, everything your facilitators publish appears here."
      />
    );
  }

  const tabs = (
    <div className="space-y-2">
      <nav
        aria-label="Coursework"
        className="flex w-full gap-1 rounded-2xl border border-border bg-surface p-1 sm:w-fit"
      >
        {(
          [
            { key: "assignments", label: "Assignments", icon: FileText },
            { key: "assessments", label: "Assessments", icon: ClipboardCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const on = tab === item.key;
          return (
            <Link
              key={item.key}
              href={item.key === "assignments" ? "/portal/assignments" : "/portal/assignments?tab=assessments"}
              aria-current={on ? "page" : undefined}
              className={`press inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold no-underline transition-colors sm:flex-none ${
                on
                  ? "bg-accent text-accent-contrast"
                  : "text-muted-foreground hover:bg-surface-2 hover:text-heading"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <p className="text-[12px] text-muted-foreground">
        Assignments are work you hand in; assessments are the timed papers you sit. Both stay in this
        one desk.
      </p>
    </div>
  );

  if (tab === "assessments") {
    return (
      <div className="space-y-5">
        {tabs}
        <AssessmentsPane scope={scope} state={params.state} />
      </div>
    );
  }

  const { rows, counts } = await listAssignments(scope.cohortId, session.user.id, now);
  const active = FILTERS.some((item) => item.key === params.state) ? params.state! : "all";
  const visible =
    active === "all"
      ? rows
      : active === "outstanding"
        ? rows.filter((row) => ["open", "due_soon", "grace"].includes(row.state))
        : rows.filter((row) => row.state === active);

  const paged = paginate(visible, pageOf(params.page), PAGE_SIZE);

  const hrefFor = (over: { state?: string | null; layout?: ViewMode; page?: number | null }) => {
    const next = new URLSearchParams();
    const nextState = over.state !== undefined ? over.state : active === "all" ? null : active;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : paged.page;
    if (nextState && nextState !== "all") next.set("state", nextState);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/portal/assignments?${query}` : "/portal/assignments";
  };

  const marksEarned = rows.reduce((sum, row) => sum + (row.submission?.mark ?? 0), 0);
  const marksPossible = rows
    .filter((row) => row.submission?.mark != null)
    .reduce((sum, row) => sum + row.marks, 0);
  const best = [...rows]
    .filter((row) => row.state === "due_soon" || row.state === "grace")
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];

  return (
    <div className="space-y-5">
      {tabs}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Set for you"
          value={counts.all}
          foot={`${counts.graded ?? 0} marked · ${counts.submitted ?? 0} awaiting a mark`}
          tone="leaf"
          icon={Inbox}
        />
        <Stat
          label="Still to do"
          value={counts.outstanding ?? 0}
          foot={best ? `Next closes ${timeUntil(best.dueAt)}` : "Nothing outstanding"}
          tone={best ? "clay" : "moss"}
          icon={SquarePen}
          emphasis
        />
        <Stat
          label="Marked so far"
          value={marksPossible ? `${marksEarned}/${marksPossible}` : "—"}
          foot={marksPossible ? "Only your returned submissions are counted" : "No marks returned yet"}
          tone="gold"
          icon={CircleCheck}
        />
        <Stat
          label="Late window"
          value={best?.state === "grace" ? "Open" : "—"}
          foot="Two days after the deadline, with the late flag on the record"
          tone="water"
          icon={Clock}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Assignment desk</CardTitle>
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: 1 })} label="Assignments layout" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((chip) => {
              const on = chip.key === active;
              const count =
                chip.key === "all"
                  ? counts.all
                  : chip.key === "outstanding"
                    ? counts.outstanding
                    : counts[chip.key];
              return (
                <Link
                  key={chip.key}
                  href={on ? hrefFor({ state: null, page: 1 }) : hrefFor({ state: chip.key, page: 1 })}
                  aria-pressed={on}
                  className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    on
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
        </CardHeader>

        {visible.length === 0 ? (
          <Empty
            icon={<FileText />}
            title={active === "all" ? "No assignments yet" : "Nothing in this filter"}
            hint={
              active === "all"
                ? "Your facilitators publish assignments a week before they open. When one lands you get a notification here and an email."
                : "Everything you have submitted stays listed under Submitted, and anything your facilitator returns appears under Marked."
            }
          />
        ) : layout === "cards" ? (
          <ul className="space-y-3">
            {paged.rows.map((row, index) => {
              const tone = toneFor(row.id, index);
              const over = row.dueAt.getTime() < now.getTime();
              return (
                <li key={row.id}>
                  <Link
                    href={`/portal/assignments/${row.id}`}
                    style={toneStyle(tone)}
                    className="lift tint-card press flex items-center gap-4 p-4 no-underline"
                  >
                    <span className="tint-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[12px] font-bold">
                      {row.modulePosition ? String(row.modulePosition).padStart(2, "0") : "—"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 truncate text-[13.5px] font-semibold">{row.title}</span>
                        <span className="tint-chip shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                          {STATE_LABEL[row.state] ?? row.state}
                        </span>
                        {over && !row.submission && (
                          <span className="tint-solid shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                            Past the deadline
                          </span>
                        )}
                      </span>
                      <span className="tint-muted mt-1 block truncate text-[11.5px]">
                        {row.moduleTitle ?? "Programme-wide"} · {row.marks} marks ·{" "}
                        {row.maxUploads > 0 ? `up to ${row.maxUploads} files` : "text only"}
                      </span>
                      <span className="mt-1 block truncate text-[11.5px] font-semibold">
                        Due {formatWat(row.dueAt, { weekday: "short", day: "numeric", month: "short" })} at{" "}
                        {formatWat(row.dueAt, { hour: "2-digit", minute: "2-digit" })} UTC+1 · {timeUntil(row.dueAt)}
                      </span>
                      {row.submission && (
                        <span className="tint-muted mt-1 block truncate text-[11.5px]">
                          {row.submission.mark != null
                            ? `Marked ${row.submission.mark}/${row.marks}`
                            : `Submitted ${relativeTime(row.submission.submittedAt)} · ${row.submission.wordCount} words`}
                        </span>
                      )}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <DataTable
              label="Assignments"
              columns={[
                { label: "Assignment", className: "min-w-[12rem]" },
                { label: "Module" },
                { label: "Due" },
                { label: "Status" },
                { label: "Mark" },
                { label: "Open", className: "text-right" },
              ]}
              rows={paged.rows.map((row) => {
                const over = row.dueAt.getTime() < now.getTime();
                return {
                  cells: [
                    {
                      node: (
                        <Link
                          href={`/portal/assignments/${row.id}`}
                          className="block min-w-0 no-underline"
                        >
                          <span className="block truncate text-[13px] font-semibold text-heading hover:underline">
                            {row.title}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {row.marks} marks · {row.maxUploads > 0 ? `up to ${row.maxUploads} files` : "text only"}
                          </span>
                        </Link>
                      ),
                    },
                    {
                      node: (
                        <span className="block min-w-0">
                          <span className="block truncate text-[12px]">{row.moduleTitle ?? "Programme-wide"}</span>
                          {row.modulePosition ? (
                            <span className="block text-[11px] text-muted-foreground">
                              Month {String(row.modulePosition).padStart(2, "0")}
                            </span>
                          ) : null}
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="whitespace-nowrap text-[12px] text-heading">
                          <span className="block">
                            {formatWat(row.dueAt, { day: "numeric", month: "short" })}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {formatWat(row.dueAt, { hour: "2-digit", minute: "2-digit" })} UTC+1
                          </span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={row.state === "graded" ? "success" : row.state === "closed" || over ? "neutral" : "warn"}>
                            {STATE_LABEL[row.state] ?? row.state}
                          </Badge>
                          {over && !row.submission ? (
                            <Badge tone="danger">Late</Badge>
                          ) : null}
                        </span>
                      ),
                    },
                    {
                      node: row.submission ? (
                        <span className="whitespace-nowrap text-[12px] text-heading">
                          {row.submission.mark != null ? (
                            <span className="font-bold tabular-nums">
                              {row.submission.mark}/{row.marks}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              {row.submission.wordCount} words
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-muted-foreground">—</span>
                      ),
                    },
                    {
                      className: "text-right",
                      node: (
                        <Link
                          href={`/portal/assignments/${row.id}`}
                          className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                        >
                          Open
                        </Link>
                      ),
                    },
                  ],
                };
              })}
            />
            <Pager
              page={paged.page}
              pages={paged.pages}
              total={paged.total}
              noun={paged.total === 1 ? "assignment" : "assignments"}
              hrefFor={(next) => hrefFor({ page: next })}
            />
          </>
        )}
      </Card>
    </div>
  );
}
