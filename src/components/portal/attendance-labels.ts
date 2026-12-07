/** Mirrors `AttendanceDoc["status"]` in `src/lib/db/types.ts`. Re-declared as
 * plain strings on purpose: this module is shared with client components, and the
 * types file sits behind `server-only`. */
export type AttendanceState = "present" | "late" | "absent" | "excused" | "unrecorded";

/**
 * One map for every page that shows a mark. A student comparing the module page
 * with the attendance log must not see "Not recorded" in one and "Pending" in the
 * other and wonder which is true.
 */
export const ATTENDANCE_LABEL: Record<AttendanceState, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  excused: "Excused",
  unrecorded: "Not marked",
};

export const ATTENDANCE_TONE: Record<
  AttendanceState,
  "success" | "warn" | "danger" | "neutral"
> = {
  present: "success",
  late: "warn",
  absent: "danger",
  excused: "neutral",
  unrecorded: "neutral",
};

export const ATTENDANCE_MEANING: Record<AttendanceState, string> = {
  present: "Counted in full toward the 70% gate",
  late: "Counts as half a session",
  absent: "Counts against the 70% gate",
  excused: "Does not count against you",
  unrecorded: "Awaiting your facilitator",
};
