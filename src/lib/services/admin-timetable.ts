import "server-only";
import { ObjectId, type Document } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { AttendanceDoc, ClassSessionDoc, CohortDoc } from "@/lib/db/types";
import { currentCohort } from "./programme";

/**
 * The reading side of the admin timetable.
 *
 * Writing a class — publishing it, moving it, cancelling it, marking a student —
 * all lives in `attendance.ts` and `actions/timetable.ts`. This module answers the
 * other question, the one the scheduling screen asks on every render: what is on
 * this week, how full is each room, and which sessions are quietly unfinished
 * (no Meet link, no attendance). Every read here is bounded by a date window plus
 * a row cap; nothing walks a whole collection.
 *
 * Types are re-exported rather than re-declared so the list page, the detail page
 * and the write layer cannot drift into three different shapes of the same row.
 */

export type { AttendanceDoc, ClassSessionDoc, CohortDoc };

/** A mark for one student, or `unrecorded` when nobody has marked them yet. */
export type MarkState = AttendanceDoc["status"] | "unrecorded";

const DAY = 86_400_000;
/** Hard ceiling on a week's agenda. Nine-month programme, one cohort: 40 is generous. */
export const MAX_WEEK_ROWS = 40;

/* ── Week arithmetic ────────────────────────────────────────────────────── */

/** The parts of a UTC+1 calendar day, built with `formatToParts` so the shape never
 * depends on how a locale happens to print a date. */
function watParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: pick("hour") % 24,
    minute: pick("minute"),
    second: pick("second"),
  };
}

/** Lagos is UTC+1 all year, so a fixed offset needs no DST table. */
function midnightWat(dayOffset: number, now = new Date()): Date {
  const p = watParts(now);
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) + dayOffset * DAY);
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Monday 00:00 UTC+1 of the week containing `now`, shifted by `weekOffset` weeks. */
export function weekStart(weekOffset = 0, now = new Date()): Date {
  const base = midnightWat(0, now);
  const label = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    weekday: "short",
  })
    .format(base)
    .slice(0, 3);
  const index = Math.max(0, WEEKDAY_LABELS.indexOf(label as (typeof WEEKDAY_LABELS)[number]));
  return new Date(base.getTime() - index * DAY + weekOffset * 7 * DAY);
}

export function weekEnd(weekOffset = 0, now = new Date()): Date {
  return new Date(weekStart(weekOffset, now).getTime() + 7 * DAY);
}

/** Seven UTC+1 midnights starting at the week's Monday — the agenda strip. */
export function weekDays(weekOffset = 0, now = new Date()): Date[] {
  const start = weekStart(weekOffset, now);
  return Array.from({ length: 7 }, (_, index) => new Date(start.getTime() + index * DAY));
}

export function isoWeekKey(weekOffset = 0, now = new Date()): string {
  const start = weekStart(weekOffset, now);
  const p = watParts(start);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Parses `?week=YYYY-MM-DD` back into a week start. Anything malformed returns
 * `null` and the caller falls through to the offset form, so a hand-edited URL can
 * never produce an unbounded read. */
export function weekStartFromKey(key: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const at = new Date(`${key}T00:00:00+01:00`);
  return Number.isNaN(at.getTime()) ? null : at;
}

/* ── Rows ───────────────────────────────────────────────────────────────── */

export type AdminSessionRow = {
  id: string;
  cohortId: string;
  modulePosition: number;
  title: string;
  facilitator: string;
  startsAt: Date;
  endsAt: Date;
  status: ClassSessionDoc["status"];
  /** The stored link, empty when none was ever pasted or provisioned. */
  meetUrl: string;
  /** A Google Calendar event id proves the link came from provisioning, not typing. */
  meetEventId: string | null;
  /** Students active on the cohort — the denominator for a mark sheet. */
  rosterSize: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  /** Marks recorded by anyone, for any state. Zero on a finished class is the gap. */
  recorded: number;
  /** Held (or cancelled) but with nothing recorded against it. */
  unrecorded: boolean;
  /** True once the end time has passed in Lagos. */
  isPast: boolean;
};

function countsOf(records: AttendanceDoc[]): Record<AttendanceDoc["status"], number> {
  const out = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const row of records) out[row.status] += 1;
  return out;
}

function toRow(
  session: ClassSessionDoc,
  records: AttendanceDoc[],
  rosterSize: number,
  now: Date,
): AdminSessionRow {
  const counts = countsOf(records);
  const recorded = records.length;
  const isPast = session.endsAt <= now;
  return {
    id: String(session._id),
    cohortId: String(session.cohortId),
    modulePosition: session.modulePosition,
    title: session.title,
    facilitator: session.facilitator,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    status: session.status,
    meetUrl: session.meetUrl,
    meetEventId: session.meetEventId ?? null,
    rosterSize,
    ...counts,
    recorded,
    // A cancelled class owes nobody a mark sheet; a held one does.
    unrecorded: session.status !== "cancelled" && isPast && recorded === 0,
    isPast,
  };
}

/**
 * One cohort's classes inside a date range, chronological, capped.
 *
 * `q` filters titles and facilitators after the read rather than as a regex in the
 * query: the window is already small (a week, at most `MAX_WEEK_ROWS` rows), and a
 * `$text`/regex match would fight the `{ cohortId, startsAt }` index for no gain.
 */
export async function weekSessions(input: {
  cohortId: ObjectId | null;
  from: Date;
  to: Date;
  q?: string;
  limit?: number;
  now?: Date;
}): Promise<{ rows: AdminSessionRow[]; truncated: boolean }> {
  const now = input.now ?? new Date();
  const limit = Math.min(MAX_WEEK_ROWS, Math.max(1, Math.floor(input.limit ?? MAX_WEEK_ROWS)));
  const { sessions, attendance, enrollments } = await collections();

  const filter: Document = { startsAt: { $gte: input.from, $lt: input.to } };
  if (input.cohortId) filter.cohortId = input.cohortId;

  const found = await sessions.find(filter).sort({ startsAt: 1 }).limit(limit).toArray();
  if (found.length === 0) return { rows: [], truncated: false };

  const ids = found.map((row) => row._id!).filter((id) => Boolean(id));
  const cohortIds = [...new Set(found.map((row) => String(row.cohortId)))].flatMap((key) =>
    ObjectId.isValid(key) ? [new ObjectId(key)] : [],
  );

  const [records, enrolled] = await Promise.all([
    attendance.find({ sessionId: { $in: ids } }).toArray(),
    enrollments
      .find({ cohortId: { $in: cohortIds }, status: "active" }, { projection: { cohortId: 1 } })
      .limit(5000)
      .toArray(),
  ]);

  const bySession = new Map<string, AttendanceDoc[]>();
  for (const row of records) {
    const key = String(row.sessionId);
    const bucket = bySession.get(key);
    if (bucket) bucket.push(row);
    else bySession.set(key, [row]);
  }
  const rosterByCohort = new Map<string, number>();
  for (const row of enrolled) {
    const key = String(row.cohortId);
    rosterByCohort.set(key, (rosterByCohort.get(key) ?? 0) + 1);
  }

  let rows = found.map((session) =>
    toRow(session, bySession.get(String(session._id)) ?? [], rosterByCohort.get(String(session.cohortId)) ?? 0, now),
  );

  const needle = input.q?.trim().toLowerCase() ?? "";
  if (needle) {
    rows = rows.filter((row) =>
      `${row.title} ${row.facilitator} ${row.modulePosition}`.toLowerCase().includes(needle),
    );
  }

  return { rows, truncated: found.length >= limit };
}

/**
 * The whole timetable for one cohort, oldest first, capped. Used by the detail
 * page's "nearby sessions" rail and by the unsynced/unrecorded aggregates, where a
 * seven-day window would be too narrow to be honest about.
 */
export async function cohortSessions(
  cohortId: ObjectId,
  limit = 120,
): Promise<ClassSessionDoc[]> {
  const { sessions } = await collections();
  return sessions
    .find({ cohortId })
    .sort({ startsAt: 1 })
    .limit(Math.min(200, Math.max(1, Math.floor(limit))))
    .toArray();
}

/* ── Aggregates for the Stat tiles ──────────────────────────────────────── */

export type TimetableStats = {
  /** Sessions inside the viewed week, cancelled ones included. */
  weekTotal: number;
  weekUpcoming: number;
  weekCancelled: number;
  /** Active students on the cohort the week is read for; 0 when unscoped. */
  rosterSize: number;
  /** Upcoming scheduled/live classes with no Meet link at all. */
  missingMeet: number;
  /** Classes that have ended with no attendance row behind them. */
  unrecordedSessions: number;
  /** Marks recorded across the viewed week. */
  marksRecorded: number;
  /** Cancelled classes inside the scanned horizon. */
  cancelledTotal: number;
  /** How far back the scan reached, for the tile's honesty footnote. */
  horizonDays: number;
  /** True when a scan hit its cap, so a count may be a floor rather than a total. */
  partial: boolean;
};

/** Row ceiling on the horizon scans — six weeks' worth of classes is plenty. */
const SCAN_LIMIT = MAX_WEEK_ROWS * 6;

/**
 * Everything the four tiles report.
 *
 * The unsynced/unrecorded figures deliberately do *not* follow the week filter: an
 * office looking at next week still needs to know that a class from three weeks ago
 * was never marked. They scan a horizon of recent sessions instead, and say so when
 * the horizon was too short to be complete.
 */
export async function timetableStats(input: {
  cohortId: ObjectId | null;
  weekRows: number;
  upcoming: number;
  cancelled: number;
  marksRecorded: number;
  rosterSize: number;
  horizonDays?: number;
  now?: Date;
}): Promise<TimetableStats> {
  const now = input.now ?? new Date();
  const horizon = Math.min(240, Math.max(7, Math.floor(input.horizonDays ?? 120)));
  const { sessions } = await collections();

  const scanned = await sessions
    .find(
      {
        ...(input.cohortId ? { cohortId: input.cohortId } : {}),
        startsAt: { $gte: new Date(now.getTime() - horizon * DAY) },
      },
      { projection: { startsAt: 1, status: 1, meetUrl: 1 } },
    )
    .sort({ startsAt: -1 })
    .limit(SCAN_LIMIT)
    .toArray();

  const missingMeet = scanned.filter(
    (row) =>
      (row.status === "scheduled" || row.status === "live") &&
      row.startsAt >= now &&
      !row.meetUrl.trim(),
  ).length;
  const cancelledTotal = scanned.filter((row) => row.status === "cancelled").length;

  return {
    weekTotal: input.weekRows,
    weekUpcoming: input.upcoming,
    weekCancelled: input.cancelled,
    rosterSize: input.rosterSize,
    missingMeet,
    unrecordedSessions: await unrecordedCount(input.cohortId, now),
    marksRecorded: input.marksRecorded,
    cancelledTotal,
    horizonDays: horizon,
    partial: scanned.length >= SCAN_LIMIT,
  };
}

/**
 * Finished classes with zero attendance rows. One aggregation over the marks keyed
 * by the capped session ids, rather than a query per class.
 */
async function unrecordedCount(cohortId: ObjectId | null, now: Date): Promise<number> {
  const { sessions, attendance } = await collections();
  const finished = await sessions
    .find(
      {
        ...(cohortId ? { cohortId } : {}),
        status: { $in: ["completed", "scheduled", "live"] },
        endsAt: { $lte: now },
      },
      { projection: { _id: 1 } },
    )
    .sort({ endsAt: -1 })
    .limit(SCAN_LIMIT)
    .toArray();
  if (finished.length === 0) return 0;

  const ids = finished.map((row) => row._id!).filter((id) => Boolean(id));
  const marked = await attendance
    .aggregate<{ _id: ObjectId; n: number }>([
      { $match: { sessionId: { $in: ids } } },
      { $group: { _id: "$sessionId", n: { $sum: 1 } } },
    ])
    .toArray();
  const withMarks = new Set(marked.map((row) => String(row._id)));
  return ids.filter((id) => !withMarks.has(String(id))).length;
}

/* ── Detail page read ───────────────────────────────────────────────────── */

export type SessionAttendee = {
  userId: string;
  regId: string;
  name: string;
  email: string;
  status: MarkState;
  checkInAt: Date | null;
  note: string | null;
  method: AttendanceDoc["method"] | null;
};

export type AdminSessionDetail = {
  session: ClassSessionDoc;
  cohort: CohortDoc | null;
  attendees: SessionAttendee[];
  counts: {
    roster: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    unrecorded: number;
  };
  nearby: AdminSessionRow[];
};

/**
 * One class, everyone on its roster, and the two sessions either side of it.
 * Returns `null` for an unknown or malformed id so the route can call `notFound()`
 * rather than rendering an empty shell around a missing document.
 */
export async function adminSessionDetail(id: string): Promise<AdminSessionDetail | null> {
  if (!ObjectId.isValid(id)) return null;
  const oid = new ObjectId(id);
  const { sessions, attendance, enrollments, students, cohorts } = await collections();
  const session = await sessions.findOne({ _id: oid });
  if (!session) return null;

  const now = new Date();
  // The rail shows the class in context: a week either side of it, capped. Two reads
  // rather than one `Promise.all`, because the marks read is keyed by the ids the
  // neighbouring-sessions read produces.
  const windowFrom = new Date(session.startsAt.getTime() - 7 * DAY);
  const [enrolled, records, cohort, siblings] = await Promise.all([
    enrollments.find({ cohortId: session.cohortId, status: "active" }).limit(1000).toArray(),
    attendance.find({ sessionId: oid }).limit(1000).toArray(),
    cohorts.findOne({ _id: session.cohortId }),
    sessions
      .find({ cohortId: session.cohortId, startsAt: { $gte: windowFrom } })
      .sort({ startsAt: 1 })
      .limit(20)
      .toArray(),
  ]);
  const siblingIds = siblings.map((row) => row._id!).filter((id) => Boolean(id));
  const siblingRecords =
    siblingIds.length === 0
      ? ([] as AttendanceDoc[])
      : await attendance.find({ sessionId: { $in: siblingIds } }).limit(5000).toArray();

  const recordByUser = new Map(records.map((row) => [row.userId, row]));
  const studentRows = await students
    .find({ userId: { $in: enrolled.map((row) => row.userId) } }, { projection: { userId: 1, fullName: 1, email: 1, regId: 1 } })
    .limit(1000)
    .toArray();
  const studentByUser = new Map(studentRows.map((row) => [row.userId, row]));

  const attendees: SessionAttendee[] = enrolled.map((row) => {
    const record = recordByUser.get(row.userId);
    const student = studentByUser.get(row.userId);
    return {
      userId: row.userId,
      regId: record?.regId || student?.regId || "",
      name: row.name || student?.fullName || "Unnamed student",
      email: row.email || student?.email || "",
      status: record?.status ?? "unrecorded",
      checkInAt: record?.checkInAt ?? null,
      note: record?.note ?? null,
      method: record?.method ?? null,
    };
  });

  const counts = countsOf(records);
  const siblingBySession = new Map<string, AttendanceDoc[]>();
  for (const row of siblingRecords) {
    const key = String(row.sessionId);
    const bucket = siblingBySession.get(key);
    if (bucket) bucket.push(row);
    else siblingBySession.set(key, [row]);
  }

  return {
    session,
    cohort,
    attendees,
    counts: {
      roster: enrolled.length,
      ...counts,
      unrecorded: Math.max(0, enrolled.length - records.length),
    },
    nearby: siblings.map((row) =>
      toRow(row, siblingBySession.get(String(row._id)) ?? [], enrolled.length, now),
    ),
  };
}

/* ── Cohort picker ──────────────────────────────────────────────────────── */

export type TimetableCohortOption = {
  id: string;
  name: string;
  year: number;
  status: CohortDoc["status"];
};

/** Newest first, capped: the selector on the timetable is a handful of cohorts at most. */
export async function timetableCohorts(limit = 20): Promise<TimetableCohortOption[]> {
  const { cohorts } = await collections();
  const rows = await cohorts
    .find({}, { projection: { name: 1, year: 1, status: 1 } })
    .sort({ year: -1 })
    .limit(Math.min(50, Math.max(1, Math.floor(limit))))
    .toArray();
  return rows.map((row) => ({
    id: String(row._id),
    name: row.name,
    year: row.year,
    status: row.status,
  }));
}

/**
 * Which cohort the timetable opens on. An explicit, well-formed id always wins;
 * otherwise the live cohort, otherwise the newest. `null` means "every cohort" —
 * used only when there is nothing to select, never as a way to read unscoped.
 */
export async function pickTimetableCohort(cohortId?: string | null): Promise<string | null> {
  const options = await timetableCohorts();
  const wanted = cohortId?.trim() ?? "";
  if (wanted && options.some((option) => option.id === wanted)) return wanted;
  const active = options.find((option) => option.status === "active");
  if (active) return active.id;
  return options[0]?.id ?? null;
}

export async function activeRosterSize(cohortId: ObjectId | null): Promise<number> {
  if (!cohortId) return 0;
  const { enrollments } = await collections();
  return enrollments.countDocuments({ cohortId, status: "active" }, { limit: 2000 });
}

/** Re-exported so the new-session page can prefill the cohort an office is working on. */
export async function defaultTimetableCohort(): Promise<CohortDoc | null> {
  return currentCohort();
}
