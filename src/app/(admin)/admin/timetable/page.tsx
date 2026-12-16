import Link from "next/link";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ListChecks,
  Radio,
  Video,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { CancelSessionButton } from "@/components/admin/session-cancel";
import { EditSessionButton, NewClassButton, type HostOption, type SessionDraft } from "@/components/admin/session-editor";
import { GoogleConnectCard } from "@/components/admin/google-connect";
import { MeetLinkButton } from "@/components/admin/meet-link";
import { SessionRoster, type RosterRowInput } from "@/components/admin/session-roster";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStaff } from "@/lib/session";
import { listCohorts, resolveCohortId } from "@/lib/services/admin-cohorts";
import { sessionRoster } from "@/lib/services/attendance";
import { googleReady } from "@/lib/google/config";
import { googleConnection } from "@/lib/services/google";
import { teachingHosts } from "@/lib/services/teaching";
import { cohortClasses, upcomingClasses } from "@/lib/services/students";
import { collections } from "@/lib/db/collections";
import { formatWat, watDayKey } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Timetable & Meet links" };

/**
 * The OAuth callback redirects back with one of these short, fixed codes — never with
 * Google's own error text, which is attacker-influenced string on its way into an
 * admin page. Unknown codes fall through to a generic line rather than being rendered.
 */
const GOOGLE_NOTICE: Record<string, { tone: "success" | "warn" | "danger"; body: string }> = {
  connected: {
    tone: "success",
    body: "Google connected. Classes you publish from now on get their Meet room on this account.",
  },
  denied: {
    tone: "warn",
    body: "You declined the Google permission, so nothing was connected. Connect again whenever you are ready.",
  },
  refused: {
    tone: "danger",
    body: "Google would not grant access. Check the address is a real Gmail account, then try again.",
  },
  not_configured: {
    tone: "warn",
    body: "This server has no Google credentials yet, so a class link cannot be created.",
  },
  not_staff: {
    tone: "danger",
    body: "Only teaching accounts — the programme team and instructors — can connect a Google account for online classes.",
  },
  bad_state: {
    tone: "danger",
    body: "That sign-in attempt had expired or was started elsewhere. Press Connect Google to start again.",
  },
  bad_nonce: {
    tone: "danger",
    body: "That sign-in did not match the browser that started it. Press Connect Google to try again.",
  },
  wrong_user: { tone: "danger", body: "You were signed out or switched accounts part way through. Sign in and try again." },
  no_code: { tone: "danger", body: "Google returned without an authorisation code. Start the connection again." },
  no_identity: { tone: "danger", body: "Google did not say which account was used. Press Reconnect and try again." },
  storage: {
    tone: "danger",
    body: "The connection could not be saved. Nothing was lost — try again, and check the database if it repeats.",
  },
};

const SESSION_TONE: Record<
  "scheduled" | "live" | "completed" | "cancelled",
  "success" | "warn" | "neutral" | "danger" | "info"
> = {
  scheduled: "info",
  live: "warn",
  completed: "success",
  cancelled: "danger",
};

const VIEWS = ["week", "all"] as const;
type View = (typeof VIEWS)[number];

const DAY = 86_400_000;

/** Monday of the UTC+1 week containing `date`, built from UTC+1 parts so no UTC
 * day-boundary can shift which week a Sunday-evening class belongs to. */
function weekStartUtc(date: Date): Date {
  const key = watDayKey(date); // YYYY-MM-DD in Lagos
  const [y, m, d] = key.split("-").map(Number);
  const weekday = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay(); // 0=Sun
  const backToMonday = (weekday + 6) % 7;
  return new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) - backToMonday));
}

function isoWeekStart(base: Date, weekOffset: number): string {
  const date = new Date(base.getTime() + weekOffset * 7 * DAY);
  return `${formatWat(date, { year: "numeric" })}-${formatWat(date, { month: "2-digit" })}-${formatWat(date, { day: "2-digit" })}`;
}

function parseWeek(value: string | undefined, base: Date): { offset: number; valid: boolean } {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { offset: 0, valid: false };
  const [y, m, d] = value.split("-").map(Number);
  const given = Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
  const diffDays = Math.round((given - base.getTime()) / DAY);
  return { offset: Math.round(diffDays / 7), valid: true };
}

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; view?: string; week?: string; session?: string; google?: string; layout?: string; page?: string }>;
}) {
  const staff = await requireStaff();
  const params = await searchParams;
  const layout = viewOf(params.layout);
  const TERM_PAGE_SIZE = 20;

  const cohortId = await resolveCohortId(params.cohort?.trim());
  if (!cohortId) {
    return (
      <div className="space-y-5">
        <Empty
          icon={<CalendarClock />}
          title="There is no cohort to publish a timetable for"
          hint="Cohorts are created by admissions. Once one exists, its classes appear here with their Google Meet links and attendance sheets."
          action={
            <Link
              href="/admin/students"
              className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
            >
              Open the roster
            </Link>
          }
        />
      </div>
    );
  }

  const view: View = VIEWS.includes(params.view as View) ? (params.view as View) : "week";
  const now = new Date();
  const currentWeekBase = weekStartUtc(now);
  const { offset: weekOffset, valid: weekValid } = parseWeek(params.week, currentWeekBase);
  const selectedWeekStart = new Date(currentWeekBase.getTime() + weekOffset * 7 * DAY);

  const [cohorts, classes, ahead, connection, hosts] = await Promise.all([
    listCohorts(20),
    cohortClasses(cohortId, 120),
    upcomingClasses(cohortId, now, 25),
    googleConnection(staff.user.id),
    teachingHosts(),
  ]);
  const hostOptions: HostOption[] = hosts.map((host) => ({
    id: host.id,
    name: host.name,
    email: host.email,
    role: host.role,
    connected: host.connected,
    googleEmail: host.googleEmail,
  }));

  const selectedId = params.session?.trim() ?? "";
  const selected = classes.find((row) => String(row._id) === selectedId) ?? null;

  /* One bounded aggregate for the whole page — never a query per row. Only the
     sessions we are about to render are counted. */
  const markedBySession = new Map<string, number>();
  const presentBySession = new Map<string, number>();
  if (classes.length > 0) {
    const { attendance } = await collections();
    const ids = classes.map((row) => row._id!).filter(Boolean);
    const rows = await attendance
      .find({ sessionId: { $in: ids } }, { projection: { sessionId: 1, status: 1 } })
      .limit(2000)
      .toArray();
    for (const row of rows) {
      const key = String(row.sessionId);
      markedBySession.set(key, (markedBySession.get(key) ?? 0) + 1);
      if (row.status === "present" || row.status === "late") {
        presentBySession.set(key, (presentBySession.get(key) ?? 0) + 1);
      }
    }
  }

  const todayKey = watDayKey(now);
  const liveToday = classes.filter(
    (row) => row.status !== "cancelled" && watDayKey(row.startsAt) === todayKey,
  ).length;
  const meetProvisioned = classes.filter((row) => Boolean(row.meetUrl.trim())).length;
  const unmarked = classes.filter(
    (row) =>
      row.status !== "cancelled" &&
      row.endsAt <= now &&
      (markedBySession.get(String(row._id)) ?? 0) === 0,
  ).length;

  const visible =
    view === "all"
      ? classes
      : classes.filter((row) => {
          const start = selectedWeekStart.getTime();
          const at = row.startsAt.getTime();
          return at >= start && at < start + 7 * DAY;
        });

  const paged = paginate(visible, pageOf(params.page), TERM_PAGE_SIZE);
  const pageRows = paged.rows;

  const nextPosition =
    classes.reduce((max, row) => Math.max(max, row.modulePosition), 0) === 24
      ? 1
      : (() => {
          const taken = new Set(classes.map((row) => row.modulePosition));
          for (let i = 1; i <= 24; i += 1) if (!taken.has(i)) return i;
          return 1;
        })();

  const href = (over: Partial<{ cohort: string | null; view: View | null; week: string | null; session: string | null; layout: ViewMode; page: number | null }>) => {
    const next = new URLSearchParams();
    // `resolveCohortId` falls back to the current cohort, so a chip that clears
    // the parameter keeps landing on a real cohort — never an unscoped list.
    const cohort = over.cohort !== undefined ? over.cohort : String(cohortId);
    const nextView = over.view !== undefined ? over.view : view;
    const nextWeek = over.week !== undefined ? over.week : params.week ?? null;
    const nextSession = over.session !== undefined ? over.session : params.session ?? null;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : pageOf(params.page);
    if (cohort) next.set("cohort", cohort);
    if (nextView && nextView !== "week") next.set("view", nextView);
    if (nextWeek) next.set("week", nextWeek);
    if (nextSession) next.set("session", nextSession);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/admin/timetable?${query}` : "/admin/timetable";
  };

  const selectedCohort = cohorts.find((row) => String(row._id) === String(cohortId)) ?? null;
  const notice = params.google ? GOOGLE_NOTICE[params.google] ?? null : null;

  /* Data for the detail panel, resolved once for the selected session only. */
  let rosterRows: RosterRowInput[] = [];
  let rosterFound = false;
  if (selected) {
    const roster = await sessionRoster(String(selected._id));
    rosterFound = Boolean(roster.session);
    rosterRows = roster.rows.map((row) => ({
      userId: row.userId,
      regId: row.regId,
      name: row.name,
      email: row.email,
      status: row.status,
      checkInAt: row.checkInAt ? row.checkInAt.toISOString() : null,
      note: row.note,
    }));
  }

  const draftFor = (row: (typeof classes)[number]): SessionDraft => ({
    id: String(row._id),
    cohortId: String(row.cohortId),
    modulePosition: row.modulePosition,
    title: row.title,
    facilitator: row.facilitator,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    createMeet: Boolean(row.meetUrl.trim()),
    meetUrl: row.meetUrl,
    hostUserId: row.hostUserId ?? "",
  });

  return (
    <div className="space-y-5">
      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <Sparkle className="right-[28%] top-5 h-3.5 w-3.5" />
        <div className="relative z-10 max-w-[52ch]">
          <p className="eyebrow">Delivery</p>
          <h1 className="mt-1.5 text-[1.6rem] leading-tight">Timetable &amp; Meet links</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {selectedCohort
              ? `${selectedCohort.name} · ${selectedCohort.year}. Every published class appears on student calendars with reminders at 3 days, 1 day and 1 hour, and opens self check-in around the start time.`
              : "Pick a cohort to publish its class dates, Meet links and attendance sheet."}
          </p>
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-1/2 hidden h-[150px] w-[150px] -translate-y-1/2 text-chroma-leaf-soft lg:block lg:right-2"
        >
          <Art art="live" />
        </span>
      </section>

      {notice ? <Note tone={notice.tone}>{notice.body}</Note> : null}

      <GoogleConnectCard
        connection={{
          ready: googleReady(),
          connected: connection.connected,
          email: connection.email,
          usable: connection.usable,
          needsAttention: connection.needsAttention,
          eventsCreated: connection.eventsCreated,
          returnTo: "/admin/timetable",
        }}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Classes ahead"
          value={ahead.length}
          foot={
            ahead[0]
              ? `Next: ${formatWat(ahead[0].startsAt, { weekday: "short", day: "numeric", month: "short" })} UTC+1`
              : "Nothing scheduled — reminders have no class to send for"
          }
          tone="leaf"
          icon={CalendarClock}
        />
        <Stat
          label="Live or held today"
          value={liveToday}
          foot={
            liveToday > 0
              ? "Check-in is open around each class start"
              : "No class falls on today in UTC+1"
          }
          tone="water"
          icon={Radio}
          emphasis
        />
        <Stat
          label="Meet links provisioned"
          value={meetProvisioned}
          foot={
            classes.length === 0
              ? "Publish a class first"
              : `${classes.length - meetProvisioned} of ${classes.length} listed classes still without a link`
          }
          tone={classes.length > 0 && meetProvisioned < classes.filter((r) => r.status !== "cancelled").length ? "clay" : "gold"}
          icon={Video}
        />
        <Stat
          label="Unmarked sessions"
          value={unmarked}
          foot={
            unmarked > 0
              ? "Ended with nobody recorded — settle them from the sheet"
              : "Every ended class has an attendance record"
          }
          tone={unmarked > 0 ? "berry" : "moss"}
          icon={ListChecks}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Class list</CardTitle>
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={layout} hrefFor={(next) => href({ layout: next, page: 1 })} label="Timetable layout" />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {VIEWS.map((option) => {
              const active = option === view;
              return (
                <Link
                  key={option}
                  href={href({ view: active ? null : option, week: null, page: 1 })}
                  aria-current={active ? "true" : undefined}
                  className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  {option === "week" ? "This week" : "Full term"}
                </Link>
              );
            })}
          </div>
        </CardHeader>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Cohort
          </span>
          {cohorts.map((cohort) => {
            const active = String(cohort._id) === String(cohortId);
            return (
              <Link
                key={String(cohort._id)}
                href={href({ cohort: active ? null : String(cohort._id), session: null, week: null })}
                aria-current={active ? "true" : undefined}
                className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                <span className="min-w-0 truncate">{cohort.name}</span>
                <span className="shrink-0 text-[11px] opacity-80">{cohort.year}</span>
              </Link>
            );
          })}
          {cohorts.length === 0 ? (
            <Link href="/admin/cohorts/new" className="text-[12px] text-muted-foreground no-underline underline-offset-4 hover:text-heading hover:underline">
                No cohorts yet — create one
              </Link>
          ) : null}
        </div>

        {view === "week" ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href={href({ week: isoWeekStart(currentWeekBase, weekOffset - 1), session: null, page: 1 })}
              className="press inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Previous week
            </Link>
            <p className="min-w-0 text-[12.5px] font-semibold text-heading">
              Week of{" "}
              {formatWat(selectedWeekStart, { day: "numeric", month: "long", year: "numeric" })}
              {!weekValid && params.week ? " · that link was malformed, showing this week" : ""}
            </p>
            <Link
              href={href({ week: isoWeekStart(currentWeekBase, weekOffset + 1), session: null, page: 1 })}
              className="press inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent"
            >
              Next week
              <ChevronRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            {weekOffset !== 0 ? (
              <Link
                href={href({ week: null, session: null, page: 1 })}
                className="text-[12px] font-semibold text-accent-strong hover:underline"
              >
                Jump to today
              </Link>
            ) : null}
          </div>
        ) : null}

        {classes.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<CalendarClock />}
            title="This cohort’s timetable is empty"
            hint="Publishing a class puts it on every enrolled student’s calendar, sends reminders three days, one day and one hour before, and opens self check-in around the start time. Attendance settles automatically once the window closes — until then you can mark the sheet yourself."
            action={
              <NewClassButton
                cohortId={String(cohortId)}
                nextPosition={nextPosition}
                hostOptions={hostOptions}
                defaultHostId={staff.user.id}
                defaultFacilitator={staff.user.name ?? ""}
              />
            }
          />
        ) : (
          <>
            {/* The New-class affordance lives beside the list so it also works
                when the week filter hides everything. */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-[12px] text-muted-foreground">
                {visible.length} {visible.length === 1 ? "class" : "classes"}
                {view === "week" ? " this week" : " on the term list"} · capped at the most recent
                120
              </p>
              <NewClassButton
                cohortId={String(cohortId)}
                nextPosition={nextPosition}
                hostOptions={hostOptions}
                defaultHostId={staff.user.id}
                defaultFacilitator={staff.user.name ?? ""}
              />
            </div>

            {visible.length === 0 ? (
              <Empty
                className="mt-4"
                icon={<CalendarClock />}
                title="No class lands in this week"
                hint="Move to another week, switch to the full term view, or publish a class for this week."
              />
            ) : layout === "cards" ? (
              <>
                <ul className="mt-3 space-y-2.5">
                  {pageRows.map((row) => {
                    const id = String(row._id);
                    const open = selectedId === id;
                    const marked = markedBySession.get(id) ?? 0;
                    const present = presentBySession.get(id) ?? 0;
                    const tone =
                      row.status === "cancelled"
                        ? "clay"
                        : row.status === "live"
                          ? "berry"
                          : row.startsAt > now
                            ? "leaf"
                            : "moss";
                    return (
                      <li key={id}>
                        <div style={toneStyle(tone)} className="tint-card p-3.5">
                          <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5">
                            <span className="tint-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[12px] font-bold">
                              {String(row.modulePosition).padStart(2, "0")}
                            </span>
                            <div className="min-w-0 flex-1 basis-[12rem]">
                              <Link
                                href={href({ session: open ? null : id })}
                                scroll={false}
                                aria-expanded={open}
                                aria-controls={`roster-${id}`}
                                className="block min-w-0 no-underline"
                              >
                                <span className="block truncate text-[13.5px] font-semibold text-heading">
                                  {row.title}
                                </span>
                                <span className="tint-muted block truncate text-[11.5px]">
                                  {row.facilitator} ·{" "}
                                  {formatWat(row.startsAt, {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                  })}{" "}
                                  {formatWat(row.startsAt, { hour: "2-digit", minute: "2-digit" })}–
                                  {formatWat(row.endsAt, { hour: "2-digit", minute: "2-digit" })} UTC+1
                                </span>
                              </Link>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <Badge tone={SESSION_TONE[row.status]}>{row.status}</Badge>
                              {row.meetUrl.trim() ? (
                                <a
                                  href={row.meetUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                                >
                                  <Video className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                                  Meet
                                  <ExternalLink className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                                </a>
                              ) : row.status !== "cancelled" ? (
                                <MeetLinkButton
                                  sessionId={id}
                                  title={row.title}
                                  hasRoom={Boolean(row.meetEventId?.trim())}
                                />
                              ) : null}
                              <span className="tint-muted inline-flex h-8 items-center gap-1 rounded-lg px-1 text-[11.5px] font-semibold">
                                <ListChecks className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                                {marked} marked{present > 0 ? ` · ${present} in` : ""}
                              </span>
                            </div>
                          </div>

                          {open ? (
                            <div id={`roster-${id}`} className="mt-3.5 border-t border-[color:var(--tint)]/20 pt-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <p className="min-w-0 text-[12px] font-semibold text-heading">
                                  Attendance sheet
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <EditSessionButton
                                    draft={draftFor(row)}
                                    hostOptions={hostOptions}
                                    defaultHostId={staff.user.id}
                                  />
                                  {row.status !== "cancelled" && row.status !== "completed" ? (
                                    <MeetLinkButton
                                      sessionId={id}
                                      title={row.title}
                                      hasRoom={Boolean(row.meetEventId?.trim())}
                                    />
                                  ) : null}
                                  {row.status !== "cancelled" ? (
                                    <CancelSessionButton sessionId={id} title={row.title} />
                                  ) : null}
                                </div>
                              </div>
                              <div className="mt-2">
                                <SessionRoster cohortId={String(row.cohortId)} sessionId={id} rows={rosterRows} />
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <Pager
                  page={paged.page}
                  pages={paged.pages}
                  total={paged.total}
                  noun={paged.total === 1 ? "class" : "classes"}
                  hrefFor={(next) => href({ page: next })}
                />
              </>
            ) : (
              <>
                <DataTable
                  label="Timetable sessions"
                  columns={[
                    { label: "Position" },
                    { label: "Class", className: "min-w-[12rem]" },
                    { label: "When", className: "min-w-[10rem]" },
                    { label: "Facilitator" },
                    { label: "Status" },
                    { label: "Attendance" },
                    { label: "Actions", className: "text-right" },
                  ]}
                  rows={pageRows.map((row) => {
                    const id = String(row._id);
                    const marked = markedBySession.get(id) ?? 0;
                    const present = presentBySession.get(id) ?? 0;
                    return {
                      cells: [
                        {
                          node: (
                            <span className="text-[12px] font-bold tabular-nums text-muted-foreground">
                              {String(row.modulePosition).padStart(2, "0")}
                            </span>
                          ),
                        },
                        {
                          node: (
                            <Link
                              href={href({ session: id })}
                              className="block min-w-0 no-underline"
                            >
                              <span className="block truncate text-[13px] font-semibold text-heading hover:underline">
                                {row.title}
                              </span>
                            </Link>
                          ),
                        },
                        {
                          node: (
                            <span className="whitespace-nowrap text-[12px] text-heading">
                              <span className="block">
                                {formatWat(row.startsAt, { weekday: "short", day: "numeric", month: "short" })}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
                                {formatWat(row.startsAt, { hour: "2-digit", minute: "2-digit" })}–
                                {formatWat(row.endsAt, { hour: "2-digit", minute: "2-digit" })} UTC+1
                              </span>
                            </span>
                          ),
                        },
                        {
                          node: <span className="block truncate text-[12px]">{row.facilitator}</span>,
                        },
                        {
                          node: <Badge tone={SESSION_TONE[row.status]}>{row.status}</Badge>,
                        },
                        {
                          node: (
                            <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
                              <ListChecks className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                              {marked} marked{present > 0 ? ` · ${present} in` : ""}
                            </span>
                          ),
                        },
                        {
                          className: "text-right",
                          node: (
                            <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {row.meetUrl.trim() ? (
                                <a
                                  href={row.meetUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                                >
                                  <Video className="h-3 w-3" strokeWidth={1.9} aria-hidden="true" />
                                  Meet
                                </a>
                              ) : row.status !== "cancelled" ? (
                                <MeetLinkButton
                                  sessionId={id}
                                  title={row.title}
                                  hasRoom={Boolean(row.meetEventId?.trim())}
                                />
                              ) : null}
                              <EditSessionButton
                                draft={draftFor(row)}
                                hostOptions={hostOptions}
                                defaultHostId={staff.user.id}
                              />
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
                  hrefFor={(next) => href({ page: next })}
                />
              </>
            )}
          </>
        )}
      </Card>

      {selected && !rosterFound ? (
        <Note tone="warn">
          That class was deleted since the link was opened — reload the page to see the current list.
        </Note>
      ) : null}
    </div>
  );
}
