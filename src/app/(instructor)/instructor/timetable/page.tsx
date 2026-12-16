import Link from "next/link";
import { CalendarClock, Clock3, Search, Video } from "lucide-react";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { InstructorTabs } from "@/components/instructor/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { pageOf, paginate } from "@/lib/pagination";
import type { ClassSessionDoc } from "@/lib/db/types";
import { instructorClasses, instructorUpcoming } from "@/lib/services/instructor";
import {
  instructorOptions,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Timetable & online classes" };

const PAGE_SIZE = 20;

const STATUS_TONE: Record<string, "success" | "info" | "warn" | "danger" | "neutral"> = {
  scheduled: "info",
  live: "success",
  completed: "success",
  cancelled: "danger",
};

export default async function InstructorTimetablePage({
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
  const now = new Date();

  const [allClasses, upcoming] = await Promise.all([
    instructorClasses(scope, { limit: 500 }),
    instructorUpcoming(scope, 5),
  ]);

  const filtered = allClasses.filter((cls) => {
    if (status !== "all" && cls.status !== status) return false;
    if (q) {
      const query = q.toLowerCase();
      if (!cls.title.toLowerCase().includes(query)) return false;
    }
    return true;
  });

  const paged = paginate(filtered, page, PAGE_SIZE);
  const upcomingCount = upcoming.length;
  const completedCount = allClasses.filter((c) => c.status === "completed").length;
  const cancelledCount = allClasses.filter((c) => c.status === "cancelled").length;

  const basePath = withAs("/instructor/timetable", scope);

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
    return query ? `/instructor/timetable?${query}` : basePath;
  };

  return (
    <div className="space-y-5">
      <ScopeBar scope={scope} instructors={instructors} basePath={withAs("/instructor", scope)} />
      <InstructorTabs active="timetable" basePath={withAs("/instructor", scope)} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Classes scheduled"
          value={allClasses.length}
          foot="Every class on the timetable I teach"
          tone="leaf"
          icon={CalendarClock}
        />
        <Stat
          label="Coming up"
          value={upcomingCount}
          foot={upcomingCount > 0 ? "Next classes to prepare for" : "Nothing on the horizon"}
          tone="water"
          icon={Clock3}
          emphasis
        />
        <Stat
          label="Completed"
          value={completedCount}
          foot="Classes already held"
          tone="moss"
          icon={CalendarClock}
        />
        <Stat
          label="Cancelled"
          value={cancelledCount}
          foot={cancelledCount > 0 ? "Needs rescheduling" : "No cancellations"}
          tone={cancelledCount > 0 ? "clay" : "water"}
          icon={CalendarClock}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>My timetable</CardTitle>
          <ViewToggle view={layout} hrefFor={(v) => hrefFor({ layout: v })} />
          <form method="GET" action="/instructor/timetable" className="relative w-full max-w-[17rem] md:ml-auto">
            {scope.actingAs ? <input type="hidden" name="as" value={scope.ownerId} /> : null}
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            {layout === "cards" ? <input type="hidden" name="layout" value="cards" /> : null}
            <label className="sr-only" htmlFor="timetable-q">
              Search by class title
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="timetable-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search classes"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
        </CardHeader>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "scheduled", "completed", "cancelled"] as const).map((chip) => {
            const active = chip === status;
            const count =
              chip === "all"
                ? allClasses.length
                : allClasses.filter((c) => c.status === chip).length;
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
            icon={<CalendarClock />}
            title={q ? "No classes match this search" : "No classes on your timetable yet"}
            hint={
              q
                ? "Try a different class title."
                : "Classes appear here once they are scheduled for a module you teach."
            }
          />
        ) : layout === "cards" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {paged.rows.map((cls) => (
              <ClassCard key={String(cls._id)} cls={cls} />
            ))}
          </div>
        ) : (
          <DataTable
            label="My timetable"
            className="mt-4"
            columns={[
              { label: "Class" },
              { label: "Date & time" },
              { label: "Duration" },
              { label: "Status" },
              { label: "Meet link" },
            ]}
            rows={paged.rows.map((row) => {
              const durationMin = Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60000);
              return {
                cells: [
                  <div className="min-w-0" key="title">
                    <p className="truncate text-[13px] font-semibold text-heading">{row.title}</p>
                    <p className="truncate text-[11.5px] text-muted-foreground">
                      Month {row.modulePosition}
                    </p>
                  </div>,
                  <span className="text-[12.5px] text-heading" key="date">
                    {formatWat(row.startsAt, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>,
                  durationMin > 0 ? (
                    <span className="text-[12.5px] text-heading" key="dur">
                      {durationMin} min
                    </span>
                  ) : (
                    <span className="text-[12px] text-muted-foreground" key="dur">
                      —
                    </span>
                  ),
                  <Badge key="status" tone={STATUS_TONE[row.status] ?? "info"}>
                    {row.status}
                  </Badge>,
                  row.meetUrl ? (
                    <a
                      key="meet"
                      href={row.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline"
                    >
                      <Video className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      Open
                    </a>
                  ) : (
                    <span className="text-[12px] text-muted-foreground" key="meet">
                      Not set
                    </span>
                  ),
                ],
              };
            })}
          />
        )}

        {paged.pages > 1 ? (
          <Pager
            page={paged.page}
            pages={paged.pages}
            total={filtered.length}
            noun="classes"
            hrefFor={(p) => hrefFor({ page: p })}
          />
        ) : null}
      </Card>
    </div>
  );
}

function ClassCard({ cls }: { cls: ClassSessionDoc }) {
  const durationMin = Math.round((cls.endsAt.getTime() - cls.startsAt.getTime()) / 60000);
  return (
    <div className="lift rounded-2xl border border-border bg-surface p-4 shadow-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-heading">{cls.title}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">Month {cls.modulePosition}</p>
        </div>
        <Badge tone={STATUS_TONE[cls.status] ?? "info"}>{cls.status}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
        <div>
          <p className="text-muted-foreground">Date</p>
          <p className="text-heading">
            {formatWat(cls.startsAt, { day: "numeric", month: "short" })}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Time</p>
          <p className="text-heading">
            {formatWat(cls.startsAt, { hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
      </div>
      {cls.meetUrl ? (
        <a
          href={cls.meetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-accent no-underline hover:border-accent"
        >
          <Video className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Join class
        </a>
      ) : null}
    </div>
  );
}
