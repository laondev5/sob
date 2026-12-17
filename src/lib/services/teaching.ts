import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { TEACHING_ROLES, type ModuleDoc, type Role } from "@/lib/db/types";
import { isStaff, roleOf } from "@/lib/session";

/**
 * Who a teaching request acts for.
 *
 * An instructor always acts as themselves. Staff may enter the instructor
 * workspace as themselves — overseeing every course and hosting classes on
 * their own admin Google account — or as a chosen instructor (`?as=<userId>`),
 * which is how the office posts, reviews and schedules on a teacher's behalf
 * without borrowing their password.
 */
export type TeachingScope = {
  actorId: string;
  actorName: string;
  actorEmail: string;
  actorRole: Role;
  isStaff: boolean;
  /** Whose courses this request is about: the instructor's id, or the staff member's own. */
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  actingAs: boolean;
  /** True when staff entered the workspace as themselves: every course and class is in view. */
  overseesAll: boolean;
};

export type SessionLike = {
  user: { id: string; name?: string | null; email: string; role?: string | null };
};

export type InstructorOption = { id: string; name: string; email: string };

export async function teachingScope(
  session: SessionLike,
  asParam?: string | null,
): Promise<TeachingScope> {
  const role = roleOf(session);
  const staff = isStaff(role);
  const base: TeachingScope = {
    actorId: session.user.id,
    actorName: session.user.name || session.user.email,
    actorEmail: session.user.email,
    actorRole: role,
    isStaff: staff,
    ownerId: session.user.id,
    ownerName: session.user.name || session.user.email,
    ownerEmail: session.user.email,
    actingAs: false,
    overseesAll: staff,
  };
  if (!staff) return base;

  const wanted = asParam?.trim() ?? "";
  if (!wanted || wanted === session.user.id || !ObjectId.isValid(wanted)) return base;
  const { users } = await collections();
  const target = await users.findOne({ _id: new ObjectId(wanted) });
  if (!target || (target.role ?? "student") !== "instructor") return base;
  return {
    ...base,
    ownerId: String(target._id),
    ownerName: target.name || target.email,
    ownerEmail: target.email,
    actingAs: true,
    overseesAll: false,
  };
}

/** Staff may change any month; an instructor only the months assigned to them. */
export function canManageModule(
  who: { id: string; role: Role },
  module: Pick<ModuleDoc, "instructorId">,
): boolean {
  if (isStaff(who.role)) return true;
  return Boolean(module.instructorId) && module.instructorId === who.id;
}

export function withAs(href: string, scope: Pick<TeachingScope, "actingAs" | "ownerId">): string {
  if (!scope.actingAs) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("as", scope.ownerId);
  return `${path}?${params.toString()}`;
}

/** The instructor accounts the office can assign a month to or view the workspace as. */
export async function instructorOptions(): Promise<InstructorOption[]> {
  const { users } = await collections();
  const rows = await users
    .find({ role: "instructor" }, { projection: { _id: 1, name: 1, email: 1 } })
    .sort({ name: 1 })
    .limit(200)
    .toArray();
  return rows
    .map((row) => ({ id: String(row._id), name: row.name, email: row.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function findInstructor(id: string): Promise<InstructorOption | null> {
  if (!ObjectId.isValid(id)) return null;
  const { users } = await collections();
  const row = await users.findOne({ _id: new ObjectId(id) });
  if (!row || (row.role ?? "student") !== "instructor") return null;
  return { id: String(row._id), name: row.name, email: row.email };
}

/** The months a material can attach to: every month for staff, only owned months for an instructor. */
export async function materialModuleOptions(
  who: { id: string; role: Role },
): Promise<Array<{ id: string; label: string }>> {
  const { modules } = await collections();
  const filter = isStaff(who.role) ? {} : { instructorId: who.id };
  const rows = await modules
    .find(filter, { projection: { _id: 1, position: 1, title: 1, cohortId: 1 } })
    .sort({ position: 1, cohortId: 1 })
    .limit(300)
    .toArray();
  return rows.map((row) => ({
    id: String(row._id),
    label: `Month ${String(row.position).padStart(2, "0")} · ${row.title}${row.cohortId ? " (cohort copy)" : ""}`,
  }));
}

/** Every account allowed to host a class, with whether its Google is connected. */
export async function teachingHosts(): Promise<
  Array<InstructorOption & { role: Role; connected: boolean; googleEmail: string | null }>
> {
  const { users, googleConnections } = await collections();
  const rows = await users
    .find({ role: { $in: TEACHING_ROLES } }, { projection: { _id: 1, name: 1, email: 1, role: 1 } })
    .limit(300)
    .toArray();
  const ids = rows.map((row) => String(row._id));
  const connections = await googleConnections
    .find({ userId: { $in: ids } }, { projection: { userId: 1, googleEmail: 1 } })
    .toArray();
  const byUser = new Map(connections.map((row) => [row.userId, row.googleEmail]));
  return rows
    .map((row) => ({
      id: String(row._id),
      name: row.name,
      email: row.email,
      role: (row.role ?? "student") as Role,
      connected: byUser.has(String(row._id)),
      googleEmail: byUser.get(String(row._id)) ?? null,
    }))
    .sort((a, b) => {
      const rank = (role: Role) => (role === "instructor" ? 0 : 1);
      return rank(a.role) - rank(b.role) || a.name.localeCompare(b.name);
    });
}

/**
 * The month a student reaches at a cohort position: the cohort's own copy wins
 * over the shared syllabus, exactly as `modulesForCohort` resolves the union.
 */
export async function moduleAtPosition(
  cohortId: ObjectId,
  position: number,
): Promise<ModuleDoc | null> {
  const { modules } = await collections();
  const rows = await modules
    .find({ position, $or: [{ cohortId }, { cohortId: null }] })
    .limit(2)
    .toArray();
  return (
    rows.find((row) => row.cohortId && String(row.cohortId) === String(cohortId)) ??
    rows.find((row) => !row.cohortId) ??
    null
  );
}
