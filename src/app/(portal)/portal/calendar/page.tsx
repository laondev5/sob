import Link from "next/link";
import { CalendarDays, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStudent } from "@/lib/session";
import {
  cohortClasses,
  findCohortById,
  findStudentByUserId,
} from "@/lib/services/students";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar & online classes" };

const MONTH_KEY = { month: "long", year: "numeric" } as const;
const TABLE_PAGE_SIZE = 20;

function timeRange(startsAt: Date, endsAt: Date) {
  return `${formatWat(startsAt, { hour: "2-digit", minute: "2-digit" })}–${formatWat(endsAt, {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

const dayOf = (date: Date) => formatWat(date, { weekday: "short", day: "numeric", month: "short" });
const timeOf = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });

export default async function PortalCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ layout?: string; page?: string }>;
}) {
  const session = await requireStudent();
  const params = await searchParams;
  const layout = viewOf(params.layout);
  const now = new Date();
  const student = await findStudentByUserId(session.user.id);
  const cohort = await findCohortById(student?.cohortId ?? null);
  const classes = cohort ? await cohortClasses(cohort._id!) : [];

  const upcoming = classes.filter(
    (item) => item.startsAt >= now && item.status !== "cancelled",
  );
  const next = upcoming[0];

  const months: { label: string; items: typeof classes }[] = [];
  for (const item of classes) {
    const label = formatWat(item.startsAt, MONTH_KEY);
    const last = months[months.length - 1];
    if (last?.label === label) last.items.push(item);
    else months.push({ label, items: [item] });
  }

  const paged = paginate(classes, pageOf(params.page), TABLE_PAGE_SIZE);

  const hrefFor = (over: { layout?: ViewMode; page?: number | null }) => {
    const nextParams = new URLSearchParams();
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : paged.page;
    if (nextLayout === "cards") nextParams.set("layout", "cards");
    if (nextPage && nextPage > 1) nextParams.set("page", String(nextPage));
    const query = nextParams.toString();
    return query ? `/portal/calendar?${query}` : "/portal/calendar";
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.7rem] leading-tight">Calendar &amp; online classes</h1>
          <p className="mt-1 max-w-[68ch] text-[13px] text-muted-foreground">
            {cohort
              ? `Every published session for ${cohort.name}. Links open in Google Meet ten minutes before the class starts.`
              : "Your cohort timetable will appear here once admissions publish it."}
          </p>
        </div>
        {next?.meetUrl && (
          <a
            href={next.meetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-[13.5px] font-semibold text-primary-contrast transition-colors hover:bg-primary-hover"
          >
            <Video className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Join next class
          </a>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Classes ahead"
          value={String(upcoming.length)}
          foot={cohort ? `${cohort.name} · this term` : "No cohort"}
        />
        <Stat
          label="Next class"
          value={next ? formatWat(next.startsAt, { day: "numeric", month: "short" }) : "—"}
          foot={next ? `${timeRange(next.startsAt, next.endsAt)} UTC+1` : "Nothing scheduled"}
        />
        <Stat
          label="Held so far"
          value={String(classes.filter((item) => item.startsAt < now).length)}
          foot="Attendance is recorded automatically when you check in"
        />
      </div>

      {classes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface px-5 py-14 text-center">
          <CalendarDays className="mx-auto mb-3 h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[15px] font-semibold text-heading">No classes scheduled yet</p>
          <p className="mx-auto mt-1.5 max-w-[48ch] text-[13px] text-muted-foreground">
            Your cohort timetable is published before the programme starts. Each entry appears here
            with its Google Meet link, and you get a reminder three days, one day and one hour
            before.
          </p>
          <Link
            href="/portal"
            className="mt-4 inline-block rounded-xl border border-border bg-surface px-4 py-2 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
          >
            Back to overview
          </Link>
        </div>
      ) : layout === "cards" ? (
        <>
          <Card className="p-5">
            <CardHeader className="mb-0 flex-wrap gap-3">
              <CardTitle>By month</CardTitle>
              <div className="md:ml-auto flex flex-wrap items-center gap-2">
                <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: 1 })} label="Calendar layout" />
              </div>
              <Badge tone="neutral">{classes.length} total</Badge>
            </CardHeader>
          </Card>
          {months.map((month) => (
          <Card key={month.label} className="p-5">
            <CardHeader className="mb-2">
              <CardTitle>{month.label}</CardTitle>
              <span className="text-[12px] text-muted-foreground">
                {month.items.length} {month.items.length === 1 ? "class" : "classes"}
              </span>
            </CardHeader>
            <ul className="divide-y divide-border-soft">
              {month.items.map((item) => {
                const past = item.startsAt < now;
                const cancelled = item.status === "cancelled";
                return (
                  <li
                    key={String(item._id)}
                    className="flex flex-wrap items-center gap-3 py-3 first:pt-0"
                  >
                    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 text-heading">
                      <span className="font-display text-[15px] leading-none">
                        {formatWat(item.startsAt, { day: "2-digit" })}
                      </span>
                      <span className="mt-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                        {formatWat(item.startsAt, { weekday: "short" })}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-heading">
                        {item.title}
                      </span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {item.facilitator} · {timeRange(item.startsAt, item.endsAt)} UTC+1
                      </span>
                    </span>
                    {cancelled ? (
                      <Badge tone="danger">Cancelled</Badge>
                    ) : past ? (
                      <Badge tone="neutral">Held</Badge>
                    ) : (
                      <Badge tone="gold">Upcoming</Badge>
                    )}
                    {!past && !cancelled && item.meetUrl && (
                      <a
                        href={item.meetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[12.5px] font-semibold text-accent-strong hover:underline"
                      >
                        Join
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
        </>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader className="mb-3 flex-wrap gap-3 p-5 pb-0">
            <CardTitle>Every class</CardTitle>
            <div className="md:ml-auto flex flex-wrap items-center gap-2">
              <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: 1 })} label="Calendar layout" />
            </div>
            <Badge tone="neutral">{classes.length} total</Badge>
          </CardHeader>
          <DataTable
            label="Class schedule"
            columns={[
              { label: "Date", className: "min-w-[8rem]" },
              { label: "Class", className: "min-w-[12rem]" },
              { label: "Time" },
              { label: "Facilitator" },
              { label: "Status" },
              { label: "Action", className: "text-right" },
            ]}
            rows={paged.rows.map((item) => {
              const past = item.startsAt < now;
              const cancelled = item.status === "cancelled";
              return {
                cells: [
                  {
                    node: (
                      <span className="whitespace-nowrap text-[12px] text-heading">
                        {dayOf(item.startsAt)}
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="block min-w-0 truncate text-[13px] font-semibold text-heading">
                        {item.title}
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="whitespace-nowrap text-[12px] text-muted-foreground">
                        {timeOf(item.startsAt)}–{timeOf(item.endsAt)} UTC+1
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="block min-w-0 truncate text-[12px]">
                        {item.facilitator}
                      </span>
                    ),
                  },
                  {
                    node: cancelled ? (
                      <Badge tone="danger">Cancelled</Badge>
                    ) : past ? (
                      <Badge tone="neutral">Held</Badge>
                    ) : (
                      <Badge tone="gold">Upcoming</Badge>
                    ),
                  },
                  {
                    className: "text-right",
                    node: !past && !cancelled && item.meetUrl ? (
                      <a
                        href={item.meetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                      >
                        Join
                      </a>
                    ) : (
                      <span className="text-[11.5px] text-muted-foreground">—</span>
                    ),
                  },
                ],
              };
            })}
          />
          <Pager
            className="px-5 py-3"
            page={paged.page}
            pages={paged.pages}
            total={paged.total}
            noun={paged.total === 1 ? "class" : "classes"}
            hrefFor={(next) => hrefFor({ page: next })}
          />
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, foot }: { label: string; value: string; foot: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-panel">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1.5 truncate font-display text-[1.55rem] leading-none text-heading">
        {value}
      </p>
      <p className="mt-1.5 truncate text-[12px] text-muted-foreground">{foot}</p>
    </div>
  );
}
