import Link from "next/link";
import { CalendarX, CircleCheck, Clock, GraduationCap } from "lucide-react";
import {
  ATTENDANCE_LABEL,
  ATTENDANCE_MEANING,
  ATTENDANCE_TONE,
} from "@/components/portal/attendance-labels";
import { CheckInButton } from "@/components/portal/check-in-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { checkInWindow, studentAttendance } from "@/lib/services/attendance";
import { programmeSetting } from "@/lib/services/programme";
import { cohortClasses, upcomingClasses } from "@/lib/services/students";
import { studentScope } from "@/lib/services/students";
import { requireStudent } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Attendance" };

const timeOf = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });
const dayOf = (date: Date) => formatWat(date, { weekday: "short", day: "numeric", month: "short" });
const idOf = (row: { _id?: { toString(): string } }) => String(row._id);

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ layout?: string; page?: string }>;
}) {
  const session = await requireStudent();
  const params = await searchParams;
  const layout = viewOf(params.layout);
  const HELD_PAGE_SIZE = 15;
  const now = new Date();
  const scope = await studentScope(session.user.id);
  if (!scope?.cohort) {
    return (
      <Empty
        icon={<GraduationCap />}
        title="No attendance record yet"
        hint="Attendance is kept against your cohort timetable. Once admissions attach you to a cohort and the timetable is published, every class shows here with its own check-in window."
        action={
          <Link
            href="/portal"
            className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
          >
            Back to overview
          </Link>
        }
      />
    );
  }

  const [summary, ahead, timetable, setting] = await Promise.all([
    studentAttendance(scope.cohortId, session.user.id, now),
    upcomingClasses(scope.cohortId, now, 6),
    cohortClasses(scope.cohortId, 60),
    programmeSetting(),
  ]);
  const marks = new Map(summary.rows.map((row) => [row.sessionId, row]));
  const cohort = scope.cohort;  const windows = ahead.map((row) => ({ row, window: checkInWindow(row, setting, now) }));
  // `checkInWindow` only reports states a student can still act on, so a class
  // whose window has not opened yet arrives as "closed" and is told apart by
  // `opensAt`.
  const openNow = windows
    .filter((item) => item.window.state === "open" || item.window.state === "closing")
    .slice(0, 3);
  const notYet = windows.filter((item) => item.window.opensAt > now).slice(0, 3);
  const held = [...timetable].filter((row) => row.endsAt <= now).reverse();
  const paged = paginate(held, pageOf(params.page), HELD_PAGE_SIZE);

  const hrefFor = (over: { layout?: ViewMode; page?: number | null }) => {
    const next = new URLSearchParams();
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : paged.page;
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/portal/attendance?${query}` : "/portal/attendance";
  };

  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Attendance rate"
          value={`${summary.percent}%`}
          foot={
            summary.held > 0
              ? `${summary.present} present of ${summary.held} marked`
              : "No class has been held yet"
          }
          tone="leaf"
          icon={CircleCheck}
          emphasis
        />
        <Stat
          label="Late arrivals"
          value={summary.late}
          foot="Each late mark counts as half a session"
          tone="gold"
          icon={Clock}
        />
        <Stat
          label="Missed"
          value={summary.absent}
          foot={summary.excused > 0 ? `${summary.excused} excused separately` : "None excused yet"}
          tone="berry"
          icon={CalendarX}
        />
        <Stat
          label="Classes held"
          value={summary.held}
          foot={`${cohort.name} · ${timetable.length} on your timetable`}
          tone="water"
          icon={GraduationCap}
          href="/portal/calendar"
        />
      </div>

      {openNow.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader className="mb-2 p-5 pb-0">
            <CardTitle>Check in now</CardTitle>
            <Badge tone="success">Window open</Badge>
          </CardHeader>
          <ul className="divide-y divide-border-soft px-5 pb-5">
            {openNow.map(({ row, window }) => {
              const mark = marks.get(idOf(row));
              return (
                <li key={idOf(row)} className="flex flex-wrap items-center gap-3 py-3.5">
                  <span
                    className="tint-card inline-flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl"
                    style={toneStyle(row.modulePosition % 2 === 0 ? "leaf" : "water")}
                  >
                    <b className="text-[13px] leading-none">
                      {formatWat(row.startsAt, { day: "numeric" })}
                    </b>
                    <span className="tint-muted text-[9.5px] font-semibold uppercase tracking-[0.1em]">
                      {formatWat(row.startsAt, { month: "short" })}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-heading">
                      {row.title}
                    </span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">
                      {timeOf(row.startsAt)}–{timeOf(row.endsAt)} UTC+1 · window closes{" "}
                      {timeOf(window.closesAt)}
                      {window.state === "closing" ? " — closing now" : ""}
                    </span>
                  </span>
                  {row.meetUrl && (
                    <a
                      href={row.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press inline-flex h-9 items-center rounded-lg border border-border px-3 text-[12px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                    >
                      Open Meet
                    </a>
                  )}
                  {mark && mark.status !== "unrecorded" ? (
                    <Badge tone={ATTENDANCE_TONE[mark.status]}>
                      Marked {ATTENDANCE_LABEL[mark.status]}
                    </Badge>
                  ) : (
                    <CheckInButton
                      sessionId={idOf(row)}
                      alreadyMarked={null}
                      closing={window.state === "closing"}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {notYet.length > 0 && (
        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Coming up</CardTitle>
            <Link
              href="/portal/calendar"
              className="text-[12.5px] font-semibold text-accent-strong hover:underline"
            >
              Full calendar
            </Link>
          </CardHeader>
          <div className="grid gap-3 md:grid-cols-3">
            {notYet.map(({ row, window }) => (
              <div
                key={idOf(row)}
                className="lift rounded-2xl border border-border bg-surface-2 p-4 transition-colors hover:border-accent"
              >
                <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  {dayOf(row.startsAt)}
                </p>
                <p className="mt-1.5 text-[13.5px] font-semibold leading-snug text-heading">{row.title}</p>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  {timeOf(row.startsAt)}–{timeOf(row.endsAt)} UTC+1
                </p>
                <p className="tint-chip mt-3 inline-flex rounded-lg px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                  Check-in {timeOf(window.opensAt)}–{timeOf(window.closesAt)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="mb-3 flex-wrap gap-3 p-5 pb-0">
          <CardTitle>Every class so far</CardTitle>
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: 1 })} label="Attendance layout" />
          </div>
          <Badge tone="neutral">{held.length} held</Badge>
        </CardHeader>
        {held.length === 0 ? (
          <p className="px-5 pb-5 text-[12.5px] text-muted-foreground">
            Nothing has been held yet. The first class whose window you miss is still marked by your
            facilitator, and it will appear here.
          </p>
        ) : layout === "cards" ? (
          <>
            <div className="hidden grid-cols-[minmax(0,2.4fr)_9rem_8.5rem_minmax(0,1.1fr)] gap-3 border-b border-border-soft px-5 pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>Class</span>
              <span>Date</span>
              <span>Marked</span>
              <span>What it means</span>
            </div>
            <ul className="divide-y divide-border-soft">
              {paged.rows.map((row) => {
                const mark = marks.get(idOf(row));
                const status = mark?.status ?? "unrecorded";
                return (
                  <li
                    key={idOf(row)}
                    className="grid gap-1.5 px-5 py-3 lg:grid-cols-[minmax(0,2.4fr)_9rem_8.5rem_minmax(0,1.1fr)] lg:items-center lg:gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-heading">
                        {row.title}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted-foreground lg:hidden">
                        {dayOf(row.startsAt)} · {timeOf(row.startsAt)}–{timeOf(row.endsAt)}
                      </span>
                    </span>
                    <span className="hidden text-[12px] text-muted-foreground lg:block">
                      {dayOf(row.startsAt)}
                      <span className="block text-[11px]">
                        {timeOf(row.startsAt)}–{timeOf(row.endsAt)}
                      </span>
                    </span>
                    <span className="lg:justify-self-start">
                      <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>
                    </span>
                    <span className="min-w-0 break-words text-[11.5px] text-muted-foreground">
                      {mark?.note ? mark.note : ATTENDANCE_MEANING[status]}
                    </span>
                  </li>
                );
              })}
            </ul>
            <Pager
              className="px-5 py-3"
              page={paged.page}
              pages={paged.pages}
              total={paged.total}
              noun={paged.total === 1 ? "class" : "classes"}
              hrefFor={(next) => hrefFor({ page: next })}
            />
          </>
        ) : (
          <>
            <DataTable
              label="Attendance record"
              columns={[
                { label: "Class", className: "min-w-[12rem]" },
                { label: "Date", className: "min-w-[8rem]" },
                { label: "Status" },
                { label: "Note" },
              ]}
              rows={paged.rows.map((row) => {
                const mark = marks.get(idOf(row));
                const status = mark?.status ?? "unrecorded";
                return {
                  cells: [
                    {
                      node: (
                        <span className="block min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {timeOf(row.startsAt)}–{timeOf(row.endsAt)} UTC+1
                          </span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="whitespace-nowrap text-[12px] text-heading">
                          {dayOf(row.startsAt)}
                        </span>
                      ),
                    },
                    {
                      node: <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>,
                    },
                    {
                      node: (
                        <span className="block min-w-0 truncate text-[11.5px] text-muted-foreground">
                          {mark?.note ? mark.note : ATTENDANCE_MEANING[status]}
                        </span>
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
          </>
        )}
      </Card>

      <div className="rounded-2xl border border-info/35 bg-info-soft px-4 py-3.5 text-[12.5px] leading-relaxed text-heading">
        <b className="font-semibold">How the window works.</b> Self check-in opens{" "}
        {setting.checkInOpenMinutes} minutes before the class and closes{" "}
        {setting.checkInCloseMinutes} minutes after it ends — arriving more than ten minutes after the
        start is marked late, which counts as half. After the window shuts only a facilitator can change
        your mark, so{" "}
        <Link href="/portal/notifications" className="font-semibold underline underline-offset-4">
          watch for the reminders
        </Link>{" "}
        rather than relying on this page.
      </div>
    </div>
  );
}
