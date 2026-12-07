import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { programmeSetting, type ProgrammeSetting } from "./programme";
import type { AttendanceDoc, ClassSessionDoc } from "@/lib/db/types";

const MINUTE = 60_000;

/** Checking in after this much of the class has gone by counts as late, not present. */
export const LATE_AFTER_MS = 10 * MINUTE;

export type Window = {
  opensAt: Date;
  closesAt: Date;
  state: "upcoming" | "open" | "closing" | "closed";
};

/**
 * The self check-in window is deliberately generous at the end: a class that runs
 * over is not the student's problem, and an absence they cannot appeal from the
 * page in front of them is.
 */
export function checkInWindow(
  session: Pick<ClassSessionDoc, "startsAt" | "endsAt" | "status">,
  setting: Pick<ProgrammeSetting, "checkInOpenMinutes" | "checkInCloseMinutes">,
  now = new Date(),
): Window {
  const opensAt = new Date(session.startsAt.getTime() - setting.checkInOpenMinutes * MINUTE);
  const closesAt = new Date(session.endsAt.getTime() + setting.checkInCloseMinutes * MINUTE);
  const at = now.getTime();
  const state =
    session.status === "cancelled"
      ? "closed"
      : at < opensAt.getTime() || at > closesAt.getTime()
        ? "closed"
        : at <= session.endsAt.getTime()
          ? "open"
          : "closing";
  return { opensAt, closesAt, state };
}

export type AttendanceRow = {
  id: string;
  sessionId: string;
  title: string;
  modulePosition: number;
  startsAt: Date;
  endsAt: Date;
  facilitator: string;
  status: AttendanceDoc["status"] | "unrecorded";
  checkInAt: Date | null;
  method: AttendanceDoc["method"] | null;
  note: string | null;
};

export type AttendanceSummary = {
  rows: AttendanceRow[];
  present: number;
  late: number;
  absent: number;
  excused: number;
  held: number;
  percent: number;
};

/**
 * Builds the picture from the timetable rather than from the attendance
 * collection: a class that was held and never marked should show as a gap the
 * student can see, not as a row that quietly does not exist.
 */
export async function studentAttendance(
  cohortId: ObjectId,
  userId: string,
  now = new Date(),
): Promise<AttendanceSummary> {
  const { sessions, attendance } = await collections();
  const [held, records] = await Promise.all([
    sessions
      .find({ cohortId, endsAt: { $lte: now }, status: { $ne: "cancelled" } })
      .sort({ startsAt: -1 })
      .limit(120)
      .toArray(),
    attendance.find({ cohortId, userId }).toArray(),
  ]);

  const bySession = new Map(records.map((row) => [String(row.sessionId), row]));
  const rows: AttendanceRow[] = held.map((session) => {
    const record = session._id ? bySession.get(String(session._id)) : undefined;
    return {
      id: record ? String(record._id) : `pending:${session._id}`,
      sessionId: String(session._id),
      title: session.title,
      modulePosition: session.modulePosition,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      facilitator: session.facilitator,
      status: record?.status ?? "unrecorded",
      checkInAt: record?.checkInAt ?? null,
      method: record?.method ?? null,
      note: record?.note ?? null,
    };
  });

  const count = (status: AttendanceDoc["status"]) =>
    rows.filter((row) => row.status === status).length;
  const present = count("present");
  const late = count("late");
  const excused = count("excused");
  const absent = count("absent");
  const marked = present + late + absent + excused;
  // Being late is worth half a mark: it separates "turned up" from "missed it"
  // without pretending a 40-minute arrival was on time.
  const percent = marked === 0 ? 0 : Math.round(((present + late * 0.5) / marked) * 100);

  return { rows, present, late, absent, excused, held: rows.length, percent };
}

export type CheckInResult =
  | { kind: "recorded"; status: "present" | "late"; opensAt: Date; closesAt: Date }
  | { kind: "already"; status: AttendanceDoc["status"] }
  | {
      kind: "rejected";
      reason: "not_open" | "too_late" | "cancelled" | "no_session";
      opensAt?: Date;
      closesAt?: Date;
    };

/**
 * Self check-in. The unique {sessionId, userId} index is what stops a double
 * press from creating two rows; the pre-read only exists so an already-marked
 * student gets their status back instead of a generic failure.
 */
export async function checkIn(input: {
  cohortId: ObjectId;
  userId: string;
  regId: string;
  sessionId: string;
  now?: Date;
}): Promise<CheckInResult> {
  if (!ObjectId.isValid(input.sessionId)) return { kind: "rejected", reason: "no_session" };
  const now = input.now ?? new Date();
  const { sessions, attendance } = await collections();
  const session = await sessions.findOne({
    _id: new ObjectId(input.sessionId),
    cohortId: input.cohortId,
  });
  if (!session || !session._id) return { kind: "rejected", reason: "no_session" };

  const window = checkInWindow(session, await programmeSetting(), now);
  if (session.status === "cancelled") return { kind: "rejected", reason: "cancelled" };
  if (window.state === "upcoming") {
    return { kind: "rejected", reason: "not_open", opensAt: window.opensAt };
  }
  if (window.state === "closed") {
    return { kind: "rejected", reason: "too_late", closesAt: window.closesAt };
  }

  const existing = await attendance.findOne({ sessionId: session._id, userId: input.userId });
  if (existing) return { kind: "already", status: existing.status };

  const status: AttendanceDoc["status"] =
    now.getTime() <= session.startsAt.getTime() + LATE_AFTER_MS ? "present" : "late";

  try {
    await attendance.insertOne({
      cohortId: input.cohortId,
      sessionId: session._id,
      userId: input.userId,
      regId: input.regId,
      status,
      checkInAt: now,
      method: "self",
      note: null,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const row = await attendance.findOne({ sessionId: session._id, userId: input.userId });
      return row
        ? { kind: "already", status: row.status }
        : { kind: "rejected", reason: "not_open" };
    }
    throw error;
  }

  return { kind: "recorded", status, opensAt: window.opensAt, closesAt: window.closesAt };
}

/**
 * Closes the book on a finished class: everyone enrolled who never checked in is
 * marked absent. Called from the cron tick, so it has to survive being run twice
 * and running over a session that was already settled.
 */
export async function settleSessionAttendance(session: ClassSessionDoc, now = new Date()) {
  if (!session._id) return { sessionId: "", marked: 0, enrolled: 0 };
  const { attendance, enrollments, students } = await collections();
  const enrolled = await enrollments
    .find({ cohortId: session.cohortId, status: "active" })
    .toArray();
  const studentRows = await students
    .find({ userId: { $in: enrolled.map((row) => row.userId) } })
    .toArray();
  const regByUser = new Map(studentRows.map((row) => [row.userId, row.regId]));

  let marked = 0;
  for (const student of enrolled) {
    try {
      const result = await attendance.updateOne(
        { sessionId: session._id, userId: student.userId },
        {
          $set: { updatedAt: now },
          $setOnInsert: {
            cohortId: session.cohortId,
            sessionId: session._id,
            userId: student.userId,
            regId: regByUser.get(student.userId) ?? "",
            status: "absent",
            checkInAt: null,
            method: "admin",
            note: "No check-in was recorded before the window closed.",
            createdAt: now,
          },
        },
        { upsert: true },
      );
      if (result.upsertedCount > 0) marked += 1;
    } catch (error) {
      // A check-in landing at the same moment wins; the unique index is the arbiter.
      if ((error as { code?: number }).code === 11000) continue;
      throw error;
    }
  }

  return { sessionId: String(session._id), marked, enrolled: enrolled.length };
}

/** Marks every scheduled class that ended more than the grace window ago. */
export async function settleClosedSessions(now = new Date(), limit = 20) {
  const { sessions } = await collections();
  const setting = await programmeSetting();
  const cutoff = new Date(now.getTime() - setting.checkInCloseMinutes * MINUTE);
  const due = await sessions
    .find({ status: { $in: ["scheduled", "live", "completed"] }, endsAt: { $lte: cutoff } })
    .sort({ endsAt: -1 })
    .limit(limit)
    .toArray();

  const results = [];
  for (const session of due) {
    results.push(await settleSessionAttendance(session, now));
    if (session.status !== "completed") {
      await sessions.updateOne({ _id: session._id }, { $set: { status: "completed" } });
    }
  }
  return { sessions: results.length, marked: results.reduce((sum, row) => sum + row.marked, 0) };
}

export type AttendanceEditResult = {
  before: AttendanceDoc["status"] | "unrecorded";
  after: AttendanceDoc["status"];
};

/** Admin override — the only way a mark changes after the window shuts. */
export async function setAttendance(input: {
  cohortId: ObjectId;
  sessionId: string;
  userId: string;
  regId: string;
  status: AttendanceDoc["status"];
  note: string;
  actor: string;
  now?: Date;
}): Promise<AttendanceEditResult | null> {
  if (!ObjectId.isValid(input.sessionId)) return null;
  const now = input.now ?? new Date();
  const sessionId = new ObjectId(input.sessionId);
  const { attendance } = await collections();
  const existing = await attendance.findOne({ sessionId, userId: input.userId });
  const before = existing?.status ?? "unrecorded";

  const fields = {
    cohortId: input.cohortId,
    sessionId,
    userId: input.userId,
    regId: input.regId,
    status: input.status,
    method: "admin" as const,
    note: input.note,
    updatedBy: input.actor,
    updatedAt: now,
  };
  const changes =
    input.status === "absent" || input.status === "excused"
      ? { ...fields, checkInAt: null }
      : { ...fields, checkInAt: existing?.checkInAt ?? now };

  if (existing) await attendance.updateOne({ _id: existing._id }, { $set: changes });
  else await attendance.insertOne({ ...changes, createdAt: now });

  return { before, after: input.status };
}

export type SessionRosterRow = {
  userId: string;
  regId: string;
  name: string;
  email: string;
  status: AttendanceDoc["status"] | "unrecorded";
  checkInAt: Date | null;
  note: string | null;
};

export async function sessionRoster(sessionId: string): Promise<{
  session: ClassSessionDoc | null;
  rows: SessionRosterRow[];
}> {
  if (!ObjectId.isValid(sessionId)) return { session: null, rows: [] };
  const oid = new ObjectId(sessionId);
  const { sessions, attendance, enrollments, students } = await collections();
  const session = await sessions.findOne({ _id: oid });
  if (!session) return { session: null, rows: [] };

  const enrolled = await enrollments.find({ cohortId: session.cohortId, status: "active" }).toArray();
  const [records, studentRows] = await Promise.all([
    attendance.find({ sessionId: oid }).toArray(),
    students.find({ userId: { $in: enrolled.map((row) => row.userId) } }).toArray(),
  ]);
  const byUser = new Map(records.map((row) => [row.userId, row]));
  const regByUser = new Map(studentRows.map((row) => [row.userId, row.regId]));

  return {
    session,
    rows: enrolled.map((row) => {
      const record = byUser.get(row.userId);
      return {
        userId: row.userId,
        regId: record?.regId || regByUser.get(row.userId) || "",
        name: row.name,
        email: row.email,
        status: record?.status ?? "unrecorded",
        checkInAt: record?.checkInAt ?? null,
        note: record?.note ?? null,
      };
    }),
  };
}
