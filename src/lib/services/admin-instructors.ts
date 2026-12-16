import "server-only";
import { collections } from "@/lib/db/collections";
import { STAFF_ROLES, type Role } from "@/lib/db/types";

export type InstructorAdminRow = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  /** Still signing in with the temporary password the office issued. */
  mustChangePassword: boolean;
  connected: boolean;
  googleEmail: string | null;
  needsAttention: string | null;
  /** Months assigned to this instructor. */
  courses: number;
  /** Sessions this instructor's Google account hosts (all time / still ahead). */
  classesHosted: number;
  classesAhead: number;
};

export type InstructorsSnapshot = {
  rows: InstructorAdminRow[];
  /** How many staff accounts can also enter the instructor workspace. */
  staffCount: number;
  totals: {
    instructors: number;
    connected: number;
    courses: number;
    classesAhead: number;
  };
};

/**
 * One bounded read for `/admin/instructors`: the instructor accounts, their Google
 * connection state, the months assigned to them and the classes they host. Three
 * collection reads in total, never a query per row.
 */
export async function instructorsSnapshot(): Promise<InstructorsSnapshot> {
  const { users, modules, sessions, googleConnections } = await collections();
  const [rows, staffCount] = await Promise.all([
    users
      .find({ role: "instructor" }, { projection: { _id: 1, name: 1, email: 1, createdAt: 1, mustChangePassword: 1 } })
      .sort({ name: 1 })
      .limit(200)
      .toArray(),
    users.countDocuments({ role: { $in: STAFF_ROLES as Role[] } }),
  ]);
  const ids = rows.map((row) => String(row._id));
  if (rows.length === 0) {
    return {
      rows: [],
      staffCount,
      totals: { instructors: 0, connected: 0, courses: 0, classesAhead: 0 },
    };
  }

  const now = new Date();
  const [connections, moduleRows, sessionRows] = await Promise.all([
    googleConnections
      .find({ userId: { $in: ids } }, { projection: { userId: 1, googleEmail: 1, needsAttention: 1 } })
      .toArray(),
    modules
      .find({ instructorId: { $in: ids } }, { projection: { instructorId: 1 } })
      .limit(500)
      .toArray(),
    sessions
      .find(
        { hostUserId: { $in: ids } },
        { projection: { hostUserId: 1, startsAt: 1, status: 1 } },
      )
      .limit(5000)
      .toArray(),
  ]);

  const connectionByUser = new Map(connections.map((row) => [row.userId, row]));
  const coursesByUser = new Map<string, number>();
  for (const row of moduleRows) {
    if (!row.instructorId) continue;
    coursesByUser.set(row.instructorId, (coursesByUser.get(row.instructorId) ?? 0) + 1);
  }
  const hostedByUser = new Map<string, { total: number; ahead: number }>();
  for (const row of sessionRows) {
    if (!row.hostUserId) continue;
    const current = hostedByUser.get(row.hostUserId) ?? { total: 0, ahead: 0 };
    current.total += 1;
    if (row.startsAt >= now && row.status !== "cancelled") current.ahead += 1;
    hostedByUser.set(row.hostUserId, current);
  }

  const list: InstructorAdminRow[] = rows.map((row) => {
    const id = String(row._id);
    const connection = connectionByUser.get(id);
    const hosted = hostedByUser.get(id) ?? { total: 0, ahead: 0 };
    return {
      id,
      name: row.name,
      email: row.email,
      createdAt: row.createdAt,
      mustChangePassword: row.mustChangePassword === true,
      connected: Boolean(connection),
      googleEmail: connection?.googleEmail ?? null,
      needsAttention: connection?.needsAttention ?? null,
      courses: coursesByUser.get(id) ?? 0,
      classesHosted: hosted.total,
      classesAhead: hosted.ahead,
    };
  });

  return {
    rows: list,
    staffCount,
    totals: {
      instructors: list.length,
      connected: list.filter((row) => row.connected).length,
      courses: list.reduce((sum, row) => sum + row.courses, 0),
      classesAhead: list.reduce((sum, row) => sum + row.classesAhead, 0),
    },
  };
}
