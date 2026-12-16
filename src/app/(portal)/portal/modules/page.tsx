import Link from "next/link";
import { ArrowRight, BookOpen, Paperclip, SquarePen } from "lucide-react";
import { Art, artKey } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Reveal } from "@/components/ui/motion";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStudent } from "@/lib/session";
import { moduleProgress } from "@/lib/services/modules";
import { studentScope } from "@/lib/services/students";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Modules & materials" };

const STATE_LABEL = {
  running: "In progress",
  done: "Complete",
  upcoming: "Not started",
} as const;

const PAGE_SIZE = 9;

type State = keyof typeof STATE_LABEL;

/** A module with every class marked is finished; one with nothing scheduled has not
 * started. Everything between those two is live, including a module where the
 * student missed every class — a gap is not the same as "not started". */
function stateOf(row: { classesTotal: number; classesAttended: number; nextClassAt: Date | null }): State {
  if (row.classesTotal > 0 && row.classesAttended >= row.classesTotal) return "done";
  if (row.classesTotal === 0 || (row.nextClassAt !== null && row.classesAttended === 0)) return "upcoming";
  return "running";
}

export default async function ModulesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; layout?: string; page?: string }>;
}) {
  const session = await requireStudent();
  const params = await searchParams;
  const scope = await studentScope(session.user.id);
  const filter = ["running", "done", "upcoming"].includes(params.state ?? "") ? params.state! : "all";
  const layout = viewOf(params.layout);

  if (!scope) {
    return (
      <Empty
        icon={<BookOpen />}
        title="Your cohort is not assigned yet"
        hint="Modules appear here once admissions attach you to a cohort. Until then the public programme page shows the full nine-month curriculum."
        action={
          <Link
            href="/programme"
            className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
          >
            Read the curriculum
            <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </Link>
        }
      />
    );
  }

  const rows = await moduleProgress(scope.cohortId, session.user.id);
  const counts = {
    all: rows.length,
    running: rows.filter((row) => stateOf(row) === "running").length,
    done: rows.filter((row) => stateOf(row) === "done").length,
    upcoming: rows.filter((row) => stateOf(row) === "upcoming").length,
  };
  const visible = filter === "all" ? rows : rows.filter((row) => stateOf(row) === filter);
  const paged = paginate(visible, pageOf(params.page), PAGE_SIZE);

  const hrefFor = (over: { state?: string | null; layout?: ViewMode; page?: number | null }) => {
    const next = new URLSearchParams();
    const nextState = over.state !== undefined ? over.state : filter === "all" ? null : filter;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : paged.page;
    if (nextState && nextState !== "all") next.set("state", nextState);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/portal/modules?${query}` : "/portal/modules";
  };

  const classesAttended = rows.reduce((sum, row) => sum + row.classesAttended, 0);
  const classesHeld = rows.reduce((sum, row) => sum + row.classesTotal, 0);
  const materials = rows.reduce((sum, row) => sum + row.materials, 0);
  const submitted = rows.reduce((sum, row) => sum + row.assignmentsSubmitted, 0);
  const assigned = rows.reduce((sum, row) => sum + row.assignmentsTotal, 0);
  const attendance = classesHeld ? Math.round((classesAttended / classesHeld) * 100) : 0;

  const chips: Array<{ key: string; label: string; count: number }> = [
    { key: "all", label: "All modules", count: counts.all },
    { key: "running", label: "In progress", count: counts.running },
    { key: "done", label: "Complete", count: counts.done },
    { key: "upcoming", label: "Not started", count: counts.upcoming },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Modules published"
          value={counts.all}
          foot={scope.cohort ? scope.cohort.name : "Your cohort"}
          tone="leaf"
          icon={BookOpen}
        />
        <Stat
          label="Classes attended"
          value={classesHeld ? `${classesAttended}/${classesHeld}` : "—"}
          foot={classesHeld ? `${attendance}% of everything held so far` : "No class has run yet"}
          tone="gold"
          icon={ArrowRight}
          emphasis
        />
        <Stat
          label="Materials"
          value={materials}
          foot="Reading lists, slides and schemes of work"
          tone="water"
          icon={Paperclip}
        />
        <Stat
          label="Assignments in"
          value={assigned ? `${submitted}/${assigned}` : "—"}
          foot={assigned ? "Across every module" : "Nothing set yet"}
          tone="moss"
          icon={SquarePen}
          href="/portal/assignments"
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Nine-month track</CardTitle>
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: 1 })} label="Modules layout" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => {
              const active = chip.key === filter;
              return (
                <Link
                  key={chip.key}
                  href={active ? hrefFor({ state: null, page: 1 }) : hrefFor({ state: chip.key, page: 1 })}
                  className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  {chip.label}
                  <span className="text-[11px] opacity-80">{chip.count}</span>
                </Link>
              );
            })}
          </div>
        </CardHeader>

        {visible.length === 0 ? (
          <Empty
            icon={<BookOpen />}
            title={filter === "all" ? "No modules published yet" : "Nothing in this part of the track"}
            hint={
              filter === "all"
                ? "The syllabus is written by the programme office and appears here month by month as your cohort reaches it."
                : "Try another filter — the modules you have already finished stay listed, so a completed term is never hidden."
            }
          />
        ) : layout === "cards" ? (
          <>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {paged.rows.map((row, index) => {
                const state = stateOf(row);
                const tone = toneFor(row.id || String(row.position), index);
                return (
                  <Reveal key={row.id || row.position} delay={index * 0.04} className="h-full">
                    <Link
                      href={`/portal/modules/${row.id}`}
                      style={toneStyle(tone)}
                      className="lift tint-card press relative flex h-full flex-col p-4 no-underline"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-6 -right-4 h-24 w-24 opacity-[0.14]"
                      >
                        <Art art={artKey(row.icon)} />
                      </span>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] tint-muted">
                          {row.isAssessment ? "Assessment month" : `Module ${String(row.position).padStart(2, "0")}`}
                        </span>
                        <span className="tint-chip shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                          {STATE_LABEL[state]}
                        </span>
                      </div>
                      <p className="mt-2 text-[14.5px] font-semibold leading-snug">{row.title}</p>
                      <p className="tint-muted mt-1 line-clamp-2 text-[12px] leading-relaxed">
                        {row.summary}
                      </p>

                      <div className="mt-3 space-y-2 border-t border-[color:var(--border-soft)] pt-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#fbf9f2]/20"
                            role="progressbar"
                            aria-valuenow={row.progress}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Module progress"
                          >
                            <span
                              className="block h-full rounded-full bg-[#fbf9f2] transition-[width] duration-500"
                              style={{ width: `${row.progress}%` }}
                            />
                          </span>
                          <span className="shrink-0 text-[11.5px] font-bold tabular-nums">{row.progress}%</span>
                        </div>
                        <div className="tint-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
                          <span>
                            {row.classesAttended}/{row.classesTotal} classes
                          </span>
                          <span>{row.materials} materials</span>
                          <span>
                            {row.assignmentsSubmitted}/{row.assignmentsTotal} assignments
                          </span>
                        </div>
                        <p className="tint-muted truncate text-[11.5px]">{row.facilitator}</p>
                        {row.nextClassAt && (
                          <p className="truncate text-[11.5px] font-semibold">
                            Next: {formatWat(row.nextClassAt, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                            {formatWat(row.nextClassAt, { hour: "2-digit", minute: "2-digit" })}
                          </p>
                        )}
                      </div>
                    </Link>
                  </Reveal>
                );
              })}
            </div>
            <Pager
              className="mt-4"
              page={paged.page}
              pages={paged.pages}
              total={paged.total}
              noun={paged.total === 1 ? "module" : "modules"}
              hrefFor={(next) => hrefFor({ page: next })}
            />
          </>
        ) : (
          <>
            <DataTable
              label="Modules"
              columns={[
                { label: "Module", className: "min-w-[12rem]" },
                { label: "Facilitator" },
                { label: "Progress" },
                { label: "Classes" },
                { label: "Status" },
                { label: "Open", className: "text-right" },
              ]}
              rows={paged.rows.map((row) => {
                const state = stateOf(row);
                return {
                  cells: [
                    {
                      node: (
                        <Link
                          href={`/portal/modules/${row.id}`}
                          className="block min-w-0 no-underline"
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold tabular-nums text-muted-foreground">
                              {String(row.position).padStart(2, "0")}
                            </span>
                            <span className="block truncate text-[13px] font-semibold text-heading hover:underline">
                              {row.title}
                            </span>
                          </span>
                          <span className="block truncate text-[11.5px] text-muted-foreground">{row.summary}</span>
                        </Link>
                      ),
                    },
                    {
                      node: (
                        <span className="block min-w-0 truncate text-[12px]">
                          {row.facilitator}
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="flex items-center gap-2">
                          <span
                            className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2"
                            role="progressbar"
                            aria-valuenow={row.progress}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <span
                              className="block h-full rounded-full bg-accent transition-[width] duration-500"
                              style={{ width: `${row.progress}%` }}
                            />
                          </span>
                          <span className="text-[11.5px] font-bold tabular-nums text-heading">{row.progress}%</span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="whitespace-nowrap text-[12px]">
                          <span className="font-semibold">{row.classesAttended}</span>
                          <span className="text-muted-foreground">/{row.classesTotal}</span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <Badge tone={state === "done" ? "success" : state === "running" ? "warn" : "neutral"}>
                          {STATE_LABEL[state]}
                        </Badge>
                      ),
                    },
                    {
                      className: "text-right",
                      node: (
                        <Link
                          href={`/portal/modules/${row.id}`}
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
              noun={paged.total === 1 ? "module" : "modules"}
              hrefFor={(next) => hrefFor({ page: next })}
            />
          </>
        )}
      </Card>
    </div>
  );
}

