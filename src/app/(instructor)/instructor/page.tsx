import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarClock,
  Paperclip,
  Video,
} from "lucide-react";
import { MeetLinkButton } from "@/components/admin/meet-link";
import { InstructorGooglePanel } from "@/components/instructor/google-panel";
import { INSTRUCTOR_GOOGLE_NOTICE } from "@/components/instructor/notices";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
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
export const metadata = { title: "Instructor overview" };

export default async function InstructorOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string; google?: string }>;
}) {
  const session = await requireTeaching();
  const params = await searchParams;
  const scope = await teachingScope(session, params.as);
  const now = new Date();

  const [courses, aheadRaw, hosts, instructors, connection] = await Promise.all([
    instructorCourses(scope),
    instructorClasses(scope, { from: now, limit: 300 }),
    teachingHosts(),
    scope.isStaff ? instructorOptions() : Promise.resolve([]),
    googleConnection(session.user.id),
  ]);
  const ahead = aheadRaw.filter((row) => row.status !== "cancelled");
  const upcoming = ahead.slice(0, 8);
  const next = upcoming[0] ?? null;
  const todayKey = watDayKey(now);
  const today = ahead.filter((row) => watDayKey(row.startsAt) === todayKey).length;
  const materialsLive = courses.reduce((sum, row) => sum + row.materialsPublished, 0);
  const materialsTotal = courses.reduce((sum, row) => sum + row.materialsTotal, 0);
  const targetHost = scope.actingAs ? hosts.find((host) => host.id === scope.ownerId) ?? null : null;
  const notice = params.google ? INSTRUCTOR_GOOGLE_NOTICE[params.google] ?? null : null;

  return (
    <div className="space-y-5">
      {scope.isStaff ? (
        <ScopeBar scope={scope} instructors={instructors} basePath="/instructor" />
      ) : null}

      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <div className="relative z-10 max-w-[58ch]">
          <p className="eyebrow">Instructor workspace</p>
          <h1 className="mt-1.5 truncate text-[1.6rem] leading-tight">
            {scope.actingAs ? `Acting as ${scope.ownerName}` : `Welcome, ${scope.ownerName}`}
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {scope.actingAs
              ? `Everything you create here is attributed to ${scope.ownerName}'s courses. Switch back to “Myself” to see and manage every course as the programme team.`
              : scope.overseesAll
                ? "Programme team view — every course and class is in view. Classes you publish can be hosted on your own admin Google account, or you can switch to an instructor above to work on their behalf."
                : "Your courses, materials and class calendar. Edit your months, publish materials, schedule classes and connect your Gmail so Meet rooms land on your own calendar."}
          </p>
        </div>
      </section>

      {notice ? <Note tone={notice.tone}>{notice.body}</Note> : null}

      <InstructorGooglePanel
        scope={scope}
        connection={connection}
        targetHost={targetHost}
        returnTo="/instructor"
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Courses in view"
          value={courses.length}
          foot={
            scope.overseesAll
              ? "Every month across the programme"
              : `${scope.ownerName} · assigned months`
          }
          tone="leaf"
          icon={BookOpen}
        />
        <Stat
          label="Classes ahead"
          value={ahead.length}
          foot={
            next
              ? `Next: ${formatWat(next.startsAt, { weekday: "short", day: "numeric", month: "short" })} UTC+1`
              : "Nothing scheduled yet"
          }
          tone="water"
          icon={CalendarClock}
          emphasis
        />
        <Stat
          label="Classes today"
          value={today}
          foot={today > 0 ? "On today’s UTC+1 calendar" : "No class falls on today in UTC+1"}
          tone="gold"
          icon={CalendarDays}
        />
        <Stat
          label="Materials live"
          value={materialsLive}
          foot={
            materialsTotal > materialsLive
              ? `${materialsTotal - materialsLive} still unpublished`
              : "Every attached material is published"
          }
          tone="moss"
          icon={Paperclip}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="min-w-0 p-5">
          <CardHeader className="mb-3">
            <CardTitle>Upcoming classes</CardTitle>
            <Link
              href={withAs("/instructor/calendar", scope)}
              className="text-[12.5px] font-semibold text-accent-strong hover:underline"
            >
              Open calendar
            </Link>
          </CardHeader>
          {upcoming.length === 0 ? (
            <Empty
              icon={<CalendarDays />}
              title="No classes ahead"
              hint="Open a course, pick the cohort and schedule a class at the month's position. Students see the month on their portal as soon as a class exists there."
            />
          ) : (
            <ul className="divide-y divide-border-soft">
              {upcoming.map((row) => {
                const course = courseForClass(courses, row);
                const courseHref = course
                  ? withAs(`/instructor/courses/${course.id}`, scope)
                  : null;
                return (
                  <li key={String(row._id)} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 text-heading">
                      <span className="font-display text-[15px] leading-none">
                        {formatWat(row.startsAt, { day: "2-digit" })}
                      </span>
                      <span className="mt-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                        {formatWat(row.startsAt, { weekday: "short" })}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 basis-[12rem]">
                      <span className="block truncate text-[13.5px] font-semibold text-heading">
                        {row.title}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted-foreground">
                        {row.facilitator} · {formatWat(row.startsAt, { hour: "2-digit", minute: "2-digit" })}–
                        {formatWat(row.endsAt, { hour: "2-digit", minute: "2-digit" })} UTC+1 · module{" "}
                        {String(row.modulePosition).padStart(2, "0")}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Badge tone={row.status === "live" ? "warn" : "info"}>{row.status}</Badge>
                      {row.meetUrl.trim() ? (
                        <a
                          href={row.meetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                        >
                          <Video className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                          Meet
                        </a>
                      ) : row.status !== "cancelled" ? (
                        <MeetLinkButton
                          sessionId={String(row._id)}
                          title={row.title}
                          hasRoom={Boolean(row.meetEventId?.trim())}
                          hostUserId={scope.actingAs ? scope.ownerId : undefined}
                        />
                      ) : null}
                      {courseHref ? (
                        <Link
                          href={courseHref}
                          className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                        >
                          Course
                          <ArrowRight className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <aside className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>{scope.overseesAll ? "All courses" : "My courses"}</CardTitle>
              <Link
                href={withAs("/instructor/courses", scope)}
                className="text-[12.5px] font-semibold text-accent-strong hover:underline"
              >
                View all
              </Link>
            </CardHeader>
            {courses.length === 0 ? (
              <div className="space-y-3">
                <p className="text-[12.5px] text-muted-foreground">
                  No months are assigned to {scope.actingAs ? scope.ownerName : "you"} yet.
                </p>
                <Link
                  href={withAs("/instructor/courses/new", scope)}
                  className="press inline-flex h-9 items-center rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast no-underline"
                >
                  Add a course
                </Link>
              </div>
            ) : (
              <ul className="space-y-2">
                {courses.slice(0, 6).map((course) => (
                  <li key={course.id}>
                    <Link
                      href={withAs(`/instructor/courses/${course.id}`, scope)}
                      className="press flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3 py-2.5 no-underline transition-colors hover:border-accent"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold text-heading">
                          {String(course.position).padStart(2, "0")} · {course.title}
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {course.classesTotal} class{course.classesTotal === 1 ? "" : "es"} ·{" "}
                          {course.materialsPublished}/{course.materialsTotal} materials live
                          {course.shared ? " · shared syllabus" : course.cohortName ? ` · ${course.cohortName}` : ""}
                        </span>
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent-strong" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
