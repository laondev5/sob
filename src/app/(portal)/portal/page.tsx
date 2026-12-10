import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  CalendarClock,
  CircleCheck,
  IdCard,
  Video,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { MiniCalendar, type CalendarMark } from "@/components/portal/mini-calendar";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Reveal } from "@/components/ui/motion";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneSoft, toneStyle } from "@/components/ui/tint";
import { CHECKIN_OPEN_BEFORE_MS } from "@/lib/jobs/reminders";
import { listNotifications, unreadCount } from "@/lib/notifications";
import { requireStudent } from "@/lib/session";
import { notificationsByDay } from "@/lib/services/dashboard";
import {
  cohortClasses,
  findCohortById,
  findStudentByUserId,
  upcomingClasses,
} from "@/lib/services/students";
import { cn, formatWat, initials, relativeTime, watDayKey } from "@/lib/utils";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

function greeting(now: Date) {
  const hour = Number(formatWat(now, { hour: "2-digit", hour12: false }));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function lead(ms: number, now: Date) {
  const plural = (value: number, unit: string) =>
    `in ${value} ${value === 1 ? unit : `${unit}s`}`;
  const minutes = Math.round((ms - now.getTime()) / 60_000);
  if (minutes < 60) return plural(Math.max(1, minutes), "min");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return plural(hours, "hour");
  return plural(Math.round(hours / 24), "day");
}

const timeOf = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });

const STATUS_LABEL = {
  scheduled: "Scheduled",
  live: "Live now",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;

export default async function PortalOverviewPage() {
  const session = await requireStudent();
  const now = new Date();
  const student = await findStudentByUserId(session.user.id);
  const cohort = await findCohortById(student?.cohortId ?? null);
  const cohortId = cohort?._id ?? null;

  const [classes, allClasses, inbox, unread, activity] = await Promise.all([
    cohortId ? upcomingClasses(cohortId, now, 3) : Promise.resolve([]),
    cohortId ? cohortClasses(cohortId, 24) : Promise.resolve([]),
    listNotifications(session.user.id, { pageSize: 5 }),
    unreadCount(session.user.id),
    notificationsByDay(session.user.id, 7, now),
  ]);
  const next = classes[0];
  const recent = [...allClasses].reverse().slice(0, 6);

  const marks: CalendarMark[] = allClasses.map((item) => ({
    date: watDayKey(item.startsAt),
    label: item.title,
    tone: toneFor(String(item.modulePosition)),
    detail: `${timeOf(item.startsAt)}–${timeOf(item.endsAt)} WAT · ${item.facilitator}`,
  }));

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
      <div className="min-w-0 space-y-5">
        {/* ------------------------------------------------------------ welcome */}
        <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
          <Sparkle className="right-[34%] top-4 h-3.5 w-3.5" />
          <Sparkle className="right-[8%] bottom-8 h-5 w-5" style={{ animationDelay: "1.3s" }} />
          <div className="relative z-10 max-w-[44ch]">
            <p className="eyebrow">{greeting(now)}</p>
            <h1 className="mt-2 text-[1.6rem] leading-tight">
              {student?.fullName ?? session.user.name}
            </h1>
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {next ? (
                <>
                  Your next online class is{" "}
                  <b className="text-heading">{formatWat(next.startsAt, { weekday: "short", day: "numeric", month: "short" })}</b>{" "}
                  at <b className="text-heading">{timeOf(next.startsAt)} WAT</b> · {lead(next.startsAt.getTime(), now)}
                </>
              ) : cohort ? (
                <>
                  {cohort.name} · no class on the timetable yet. Reminders arrive here and by email
                  as soon as one is scheduled.
                </>
              ) : (
                "No cohort assigned yet — admissions create it when you are admitted."
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {next?.meetUrl && (
                <a
                  href={next.meetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tint-card press inline-flex h-11 items-center gap-2 px-4 text-[13.5px] font-semibold no-underline"
                  style={toneStyle("leaf")}
                >
                  <Video className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Join online class
                </a>
              )}
              <Link
                href="/portal/calendar"
                className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
              >
                <CalendarClock className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                Calendar
              </Link>
            </div>
            {next && (
              <p className="mt-4 max-w-[46ch] text-[11.5px] text-muted-foreground">
                Check-in opens{" "}
                {Math.round(CHECKIN_OPEN_BEFORE_MS / 60_000)} minutes early, at{" "}
                <b className="text-heading">
                  {timeOf(new Date(next.startsAt.getTime() - CHECKIN_OPEN_BEFORE_MS))}
                </b>
                , and closes 15 minutes after the end.
              </p>
            )}
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 top-1/2 hidden h-[190px] w-[190px] -translate-y-1/2 text-chroma-gold sm:block lg:right-4 lg:h-[210px] lg:w-[210px]"
          >
            <Art art="books" />
          </span>
        </section>

        {!student && (
          <div className="flex items-start gap-3 rounded-2xl border border-info/35 bg-info-soft px-4 py-3.5 text-[13px] text-heading">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
            <p>
              Your account is active, but no student record is attached to it yet. Admissions create
              it automatically — if you have already been admitted,{" "}
              <a href={`mailto:${DEFAULT_CONTACT_EMAIL}`} className="font-semibold underline underline-offset-4">
                contact the programme office
              </a>
              .
            </p>
          </div>
        )}

        {/* -------------------------------------------------------------- stats */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Stat
            label="Next online class"
            value={next ? timeOf(next.startsAt) : "—"}
            foot={next ? `${lead(next.startsAt.getTime(), now)} · ${next.timezone}` : "Nothing scheduled"}
            tone="gold"
            icon={Video}
          />
          <Stat
            label="Classes ahead"
            value={classes.length}
            foot={cohort ? `${cohort.name} · this term` : "No cohort"}
            tone="leaf"
            icon={CalendarClock}
            href="/portal/calendar"
          />
          <Stat
            label="Unread notifications"
            value={unread}
            foot={`${inbox.total} total in your inbox`}
            href="/portal/notifications"
            tone="water"
            icon={Bell}
            spark={activity}
            emphasis
          />
          <Stat
            label="Student ID"
            value={student?.regId ?? "—"}
            foot={
              student
                ? `Admitted ${formatWat(student.admittedAt, { day: "numeric", month: "short", year: "numeric" })}`
                : "Awaiting admission"
            }
            tone="berry"
            icon={IdCard}
          />
        </div>

        {/* ------------------------------------------------------------- classes */}
        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Your next three classes</CardTitle>
            <Link
              href="/portal/calendar"
              className="text-[12.5px] font-semibold text-accent-strong hover:underline"
            >
              View all
            </Link>
          </CardHeader>

          {classes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
              <p className="text-[14px] font-semibold text-heading">No classes scheduled yet</p>
              <p className="mx-auto mt-1 max-w-[42ch] text-[12.5px] text-muted-foreground">
                Once your cohort timetable is published, each class appears here with its Meet link —
                and you get a reminder three days, one day and one hour before.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {classes.map((item, i) => (
                <Reveal key={String(item._id)} delay={i * 0.06} className="h-full">
                  <div
                    style={toneStyle(toneFor(String(item.modulePosition), i))}
                    className="tint-card lift flex h-full flex-col p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#f7f4ea]/75">
                        Module {String(item.modulePosition).padStart(2, "0")}
                      </span>
                      <span className="h-7 w-7 shrink-0 text-[#f7f4ea]" aria-hidden="true">
                        <Art art="live" />
                      </span>
                    </div>
                    <p className="mt-2 text-[13.5px] font-semibold leading-snug text-[#fbf9f2]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[11.5px] text-[#f7f4ea]/80">
                      {formatWat(item.startsAt, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                      {timeOf(item.startsAt)}–{timeOf(item.endsAt)} WAT
                    </p>
                    <div className="mt-3 flex items-center gap-2 border-t border-[#fbf9f2]/15 pt-3">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#fbf9f2]/18 text-[10.5px] font-bold text-[#fbf9f2]">
                        {initials(item.facilitator)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[11.5px] text-[#f7f4ea]/85">
                        {item.facilitator}
                      </span>
                      {item.meetUrl && (
                        <a
                          href={item.meetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press inline-flex h-7 items-center gap-1 rounded-full bg-[#fbf9f2] px-2.5 text-[11px] font-bold text-[#12241a] no-underline"
                        >
                          Join
                          <ArrowUpRight className="h-3 w-3" strokeWidth={2.4} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          )}
        </Card>

        {/* ------------------------------------------------------------- history */}
        <Card className="overflow-hidden">
          <CardHeader className="mb-3 p-5 pb-0">
            <CardTitle>Classes so far</CardTitle>
            <Badge tone="neutral">{allClasses.length} on your timetable</Badge>
          </CardHeader>
          {recent.length === 0 ? (
            <p className="px-5 pb-5 text-[12.5px] text-muted-foreground">
              Nothing has been published for your cohort yet.
            </p>
          ) : (
            <>
              <div className="hidden grid-cols-[3.5rem_minmax(0,2.2fr)_minmax(0,1.4fr)_7rem_7rem] gap-3 border-b border-border-soft px-5 pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground md:grid">
                <span>Month</span>
                <span>Class</span>
                <span>Facilitator</span>
                <span>Date</span>
                <span className="text-right">Status</span>
              </div>
              <ul className="divide-y divide-border-soft">
                {recent.map((item) => {
                  const tone = toneFor(String(item.modulePosition));
                  const past = item.endsAt < now;
                  return (
                    <li
                      key={String(item._id)}
                      className="grid gap-2 px-5 py-3 transition-colors hover:bg-surface-2 md:grid-cols-[3.5rem_minmax(0,2.2fr)_minmax(0,1.4fr)_7rem_7rem] md:items-center md:gap-3"
                    >
                      <span
                        className={cn(
                          "inline-flex h-8 w-8 items-center justify-center rounded-xl text-[11px] font-bold",
                          toneSoft(tone),
                        )}
                      >
                        {String(item.modulePosition).padStart(2, "0")}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-heading">
                          {item.title}
                        </span>
                        <span className="block truncate text-[11.5px] text-muted-foreground md:hidden">
                          {item.facilitator}
                        </span>
                      </span>
                      <span className="hidden min-w-0 truncate text-[12.5px] text-muted-foreground md:block">
                        {item.facilitator}
                      </span>
                      <span className="text-[12px] text-muted-foreground">
                        {formatWat(item.startsAt, { day: "numeric", month: "short" })} ·{" "}
                        {timeOf(item.startsAt)}
                      </span>
                      <span className="md:text-right">
                        {past && item.status === "completed" ? (
                          <Badge tone="success">{STATUS_LABEL.completed}</Badge>
                        ) : item.status === "live" ? (
                          <Badge tone="danger">{STATUS_LABEL.live}</Badge>
                        ) : item.status === "cancelled" ? (
                          <Badge tone="neutral">{STATUS_LABEL.cancelled}</Badge>
                        ) : (
                          <Badge tone="gold">{STATUS_LABEL.scheduled}</Badge>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>
      </div>

      {/* ----------------------------------------------------------------- rail */}
      <aside className="min-w-0 space-y-5">
        <Card className="p-5 text-center">
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft font-display text-[17px] font-semibold text-accent-strong">
            {initials(student?.fullName ?? session.user.name ?? "S")}
          </span>
          <p className="mt-3 truncate text-[14.5px] font-semibold text-heading">
            {student?.fullName ?? session.user.name}
          </p>
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{session.user.email}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <Badge tone="gold">{student?.regId ?? "No ID yet"}</Badge>
            <Badge tone="neutral">{cohort ? cohort.name : "Unassigned"}</Badge>
          </div>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Class calendar</CardTitle>
          </CardHeader>
          {marks.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">
              Your cohort timetable is not published yet, so there is nothing to mark.
            </p>
          ) : (
            <MiniCalendar today={watDayKey(now)} marks={marks} />
          )}
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Reminders</CardTitle>
            <Link
              href="/portal/notifications"
              className="text-[12.5px] font-semibold text-accent-strong hover:underline"
            >
              View all
            </Link>
          </CardHeader>
          {inbox.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-[13.5px] font-semibold text-heading">Nothing yet</p>
              <p className="mx-auto mt-1 max-w-[30ch] text-[12px] text-muted-foreground">
                Class reminders, results and announcements arrive here and by email.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {inbox.items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href ?? "/portal/notifications"}
                    className="press flex gap-2.5 rounded-xl px-2 py-2 hover:bg-surface-2"
                  >
                    <span
                      className={cn(
                        "mt-1 h-2 w-2 shrink-0 rounded-full",
                        item.read ? "bg-border" : "bg-accent",
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-semibold leading-snug text-heading">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block break-words text-[11.5px] leading-snug text-muted-foreground">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        {relativeTime(item.createdAt)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>
    </div>
  );
}
