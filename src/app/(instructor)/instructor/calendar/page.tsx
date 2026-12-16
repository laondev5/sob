import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Video,
} from "lucide-react";
import { MeetLinkButton } from "@/components/admin/meet-link";
import { InstructorGooglePanel } from "@/components/instructor/google-panel";
import { INSTRUCTOR_GOOGLE_NOTICE } from "@/components/instructor/notices";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { InstructorTabs } from "@/components/instructor/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty, Note } from "@/components/ui/empty";
import { pageOf, paginate } from "@/lib/pagination";
import type { ClassSessionDoc } from "@/lib/db/types";
import { googleConnection } from "@/lib/services/google";
import {
  courseForClass,
  instructorClasses,
  instructorCourses,
} from "@/lib/services/instructor";
import {
  instructorOptions,
  teachingHosts,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";
import { formatWat, watDayKey } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar & online classes" };

const MONTH_LABEL = { month: "long", year: "numeric" } as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const LAGOS_OFFSET_MS = 3_600_000;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function parseMonth(raw?: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(raw ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || year < 2020 || year > 2100) return null;
  return { year, month };
}

/** Midnight UTC+1 on the first of the month, as an instant. */
function monthStart(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1) - LAGOS_OFFSET_MS);
}

function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

function timeRange(startsAt: Date, endsAt: Date) {
  return `${formatWat(startsAt, { hour: "2-digit", minute: "2-digit" })}–${formatWat(endsAt, {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export default async function InstructorCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string; month?: string; google?: string; layout?: string; page?: string }>;
}) {
  const session = await requireTeaching();
  const params = await searchParams;
  const scope = await teachingScope(session, params.as);
  const layout = viewOf(params.layout);
  const LIST_PAGE_SIZE = 15;
  const now = new Date();

  const current = parseMonth(params.month) ?? (() => {
    const [year, month] = watDayKey(now).split("-");
    return { year: Number(year), month: Number(month) };
  })();
  const from = monthStart(current.year, current.month);
  const prev = shiftMonth(current.year, current.month, -1);
  const next = shiftMonth(current.year, current.month, 1);
  const to = monthStart(next.year, next.month);

  const [classes, courses, hosts, instructors, connection] = await Promise.all([
    instructorClasses(scope, { from, to, limit: 500 }),
    instructorCourses(scope),
    teachingHosts(),
    scope.isStaff ? instructorOptions() : Promise.resolve([]),
    googleConnection(session.user.id),
  ]);

  const targetHost = scope.actingAs ? hosts.find((host) => host.id === scope.ownerId) ?? null : null;
  const notice = params.google ? INSTRUCTOR_GOOGLE_NOTICE[params.google] ?? null : null;
  const nextClass = classes.find((row) => row.startsAt >= now && row.status !== "cancelled") ?? null;

  const paged = paginate(classes, pageOf(params.page), LIST_PAGE_SIZE);

  const hrefFor = (over: { layout?: ViewMode; page?: number | null }) => {
    const next = new URLSearchParams();
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : paged.page;
    if (scope.actingAs) next.set("as", scope.ownerId);
    if (params.month) next.set("month", params.month);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/instructor/calendar?${query}` : "/instructor/calendar";
  };

  const monthPrefix = `${current.year}-${pad(current.month)}`;
  const byDay = new Map<string, ClassSessionDoc[]>();
  for (const row of classes) {
    const key = watDayKey(row.startsAt);
    const list = byDay.get(key);
    if (list) list.push(row);
    else byDay.set(key, [row]);
  }

  const daysInMonth = new Date(Date.UTC(current.year, current.month, 0)).getUTCDate();
  const firstWeekday = (new Date(Date.UTC(current.year, current.month - 1, 1)).getUTCDay() + 6) % 7;
  const todayKey = watDayKey(now);
  const cells: Array<{ key: string; day: number | null; dateKey: string | null }> = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push({ key: `pad-${i}`, day: null, dateKey: null });
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      key: `day-${day}`,
      day,
      dateKey: `${monthPrefix}-${pad(day)}`,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ key: `tail-${cells.length}`, day: null, dateKey: null });

  const monthHref = (target: { year: number; month: number }) =>
    withAs(`/instructor/calendar?month=${target.year}-${pad(target.month)}`, scope);

  return (
    <div className="space-y-5">
      {scope.isStaff ? (
        <ScopeBar scope={scope} instructors={instructors} basePath="/instructor/calendar" />
      ) : null}

      <InstructorTabs active="calendar" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.7rem] leading-tight">Calendar &amp; online classes</h1>
          <p className="mt-1 max-w-[68ch] text-[13px] text-muted-foreground">
            {scope.actingAs
              ? `Every class in ${scope.ownerName}’s courses for ${formatWat(from, MONTH_LABEL)}. Times are UTC+1.`
              : `Your classes for ${formatWat(from, MONTH_LABEL)}, on a UTC+1 calendar.${scope.overseesAll ? " As the programme team you are seeing every class across the programme." : ""}`}
          </p>
        </div>
        {nextClass?.meetUrl.trim() ? (
          <a
            href={nextClass.meetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-[13.5px] font-semibold text-primary-contrast no-underline transition-colors hover:bg-primary-hover"
          >
            <Video className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Join next class
          </a>
        ) : null}
      </div>

      {notice ? <Note tone={notice.tone}>{notice.body}</Note> : null}

      <InstructorGooglePanel
        scope={scope}
        connection={connection}
        targetHost={targetHost}
        returnTo={withAs("/instructor/calendar", scope)}
      />

      <Card className="min-w-0 p-5">
        <CardHeader className="mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={monthHref(prev)}
              aria-label={`Previous month, ${formatWat(monthStart(prev.year, prev.month), MONTH_LABEL)}`}
              className="press inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-heading no-underline transition-colors hover:border-accent"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            <CardTitle className="min-w-[11rem] text-center">
              {formatWat(from, MONTH_LABEL)}
            </CardTitle>
            <Link
              href={monthHref(next)}
              aria-label={`Next month, ${formatWat(monthStart(next.year, next.month), MONTH_LABEL)}`}
              className="press inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-heading no-underline transition-colors hover:border-accent"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            {params.month ? (
              <Link
                href={withAs("/instructor/calendar", scope)}
                className="text-[12px] font-semibold text-accent-strong no-underline hover:underline"
              >
                Back to this month
              </Link>
            ) : null}
          </div>
          <span className="text-[12px] text-muted-foreground">
            {classes.length} {classes.length === 1 ? "class" : "classes"} · UTC+1
          </span>
        </CardHeader>

        <div className="hidden sm:block">
          <div className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((label) => (
              <div
                key={label}
                className="pb-1 text-center text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground"
              >
                {label}
              </div>
            ))}
            {cells.map((cell) => {
              if (!cell.dateKey || cell.day === null) {
                return <div key={cell.key} aria-hidden="true" className="min-h-[96px] rounded-xl bg-surface-2/40" />;
              }
              const items = byDay.get(cell.dateKey) ?? [];
              const isToday = cell.dateKey === todayKey;
              return (
                <div
                  key={cell.key}
                  className={`min-h-[96px] min-w-0 rounded-xl border p-1.5 ${
                    isToday ? "border-accent bg-accent-soft/40" : "border-border-soft bg-surface"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11.5px] font-bold leading-none ${
                        isToday ? "text-accent-strong" : "text-muted-foreground"
                      }`}
                    >
                      {cell.day}
                    </span>
                    {items.length > 1 ? (
                      <span className="text-[10px] font-semibold text-muted-foreground">
                        {items.length}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 space-y-1">
                    {items.slice(0, 3).map((row) => {
                      const course = courseForClass(courses, row);
                      const cancelled = row.status === "cancelled";
                      const content = (
                        <span
                          className={`block truncate rounded-md px-1.5 py-1 text-[10.5px] font-semibold leading-tight ${
                            cancelled
                              ? "bg-neutral-soft text-muted-foreground line-through"
                              : row.status === "live"
                                ? "bg-warning-soft text-heading"
                                : "bg-success-soft text-heading"
                          }`}
                        >
                          {formatWat(row.startsAt, { hour: "2-digit", minute: "2-digit" })} {row.title}
                        </span>
                      );
                      return course ? (
                        <Link
                          key={String(row._id)}
                          href={withAs(`/instructor/courses/${course.id}`, scope)}
                          className="block min-w-0 no-underline"
                          title={row.title}
                        >
                          {content}
                        </Link>
                      ) : (
                        <span key={String(row._id)} className="block min-w-0" title={row.title}>
                          {content}
                        </span>
                      );
                    })}
                    {items.length > 3 ? (
                      <span className="block px-1.5 text-[10px] text-muted-foreground">
                        +{items.length - 3} more
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <Card className="min-w-0 p-5">
        <CardHeader className="mb-3 flex-wrap gap-3">
          <CardTitle>Classes in {formatWat(from, { month: "long" })}</CardTitle>
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: 1 })} label="Classes layout" />
          </div>
          <Link
            href={withAs("/instructor/courses", scope)}
            className="text-[12.5px] font-semibold text-accent-strong hover:underline"
          >
            My courses
          </Link>
        </CardHeader>
        {classes.length === 0 ? (
          <Empty
            icon={<CalendarDays />}
            title="No classes this month"
            hint="Open a course and schedule a class at its month position. It will appear on this calendar and on every student's portal straight away."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link
                  href={withAs("/instructor/courses", scope)}
                  className="press inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast no-underline"
                >
                  Open my courses
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </Link>
                <Link
                  href={monthHref(next)}
                  className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                >
                  Next month
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>
            }
          />
        ) : layout === "cards" ? (
          <ul className="divide-y divide-border-soft">
            {paged.rows.map((row) => {
              const course = courseForClass(courses, row);
              const past = row.startsAt < now;
              const cancelled = row.status === "cancelled";
              return (
                <li
                  key={String(row._id)}
                  className="flex flex-wrap items-center gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 text-heading">
                    <span className="font-display text-[16px] leading-none">
                      {formatWat(row.startsAt, { day: "2-digit" })}
                    </span>
                    <span className="mt-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                      {formatWat(row.startsAt, { weekday: "short" })}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 basis-[13rem]">
                    <span className="block truncate text-[13.5px] font-semibold text-heading">
                      {row.title}
                    </span>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {timeRange(row.startsAt, row.endsAt)} UTC+1 · {row.facilitator}
                      {course
                        ? ` · ${String(course.position).padStart(2, "0")} ${course.title}`
                        : ` · module ${String(row.modulePosition).padStart(2, "0")}`}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {cancelled ? (
                      <Badge tone="danger">Cancelled</Badge>
                    ) : row.status === "live" ? (
                      <Badge tone="warn">Live now</Badge>
                    ) : past ? (
                      <Badge tone="neutral">Held</Badge>
                    ) : (
                      <Badge tone="gold">Upcoming</Badge>
                    )}
                    {!cancelled && row.meetUrl.trim() ? (
                      <a
                        href={row.meetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                      >
                        <Video className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                        Meet
                      </a>
                    ) : !cancelled ? (
                      <MeetLinkButton
                        sessionId={String(row._id)}
                        title={row.title}
                        hasRoom={Boolean(row.meetEventId?.trim())}
                        hostUserId={scope.actingAs ? scope.ownerId : undefined}
                      />
                    ) : null}
                    {course ? (
                      <Link
                        href={withAs(`/instructor/courses/${course.id}`, scope)}
                        className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                      >
                        <ArrowRight className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                        Course
                      </Link>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <DataTable
              label="Classes this month"
              columns={[
                { label: "Date" },
                { label: "Class", className: "min-w-[12rem]" },
                { label: "Time (UTC+1)" },
                { label: "Status" },
                { label: "Actions", className: "text-right" },
              ]}
              rows={paged.rows.map((row) => {
                const course = courseForClass(courses, row);
                const past = row.startsAt < now;
                const cancelled = row.status === "cancelled";
                return {
                  cells: [
                    {
                      node: (
                        <span className="whitespace-nowrap text-[12px] text-heading">
                          <span className="block font-semibold">
                            {formatWat(row.startsAt, { weekday: "short", day: "numeric", month: "short" })}
                          </span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="block min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {row.facilitator}
                            {course ? ` · ${String(course.position).padStart(2, "0")} ${course.title}` : ""}
                          </span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="whitespace-nowrap text-[12px] text-muted-foreground">
                          {formatWat(row.startsAt, { hour: "2-digit", minute: "2-digit" })}–
                          {formatWat(row.endsAt, { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      ),
                    },
                    {
                      node: cancelled ? (
                        <Badge tone="danger">Cancelled</Badge>
                      ) : row.status === "live" ? (
                        <Badge tone="warn">Live now</Badge>
                      ) : past ? (
                        <Badge tone="neutral">Held</Badge>
                      ) : (
                        <Badge tone="gold">Upcoming</Badge>
                      ),
                    },
                    {
                      className: "text-right",
                      node: (
                        <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {!cancelled && row.meetUrl.trim() ? (
                            <a
                              href={row.meetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                            >
                              <Video className="h-3 w-3" strokeWidth={1.9} aria-hidden="true" />
                              Meet
                            </a>
                          ) : !cancelled ? (
                            <MeetLinkButton
                              sessionId={String(row._id)}
                              title={row.title}
                              hasRoom={Boolean(row.meetEventId?.trim())}
                              hostUserId={scope.actingAs ? scope.ownerId : undefined}
                            />
                          ) : null}
                          {course ? (
                            <Link
                              href={withAs(`/instructor/courses/${course.id}`, scope)}
                              className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                            >
                              Course
                            </Link>
                          ) : null}
                        </span>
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
              noun={paged.total === 1 ? "class" : "classes"}
              hrefFor={(next) => hrefFor({ page: next })}
            />
          </>
        )}
      </Card>
    </div>
  );
}
