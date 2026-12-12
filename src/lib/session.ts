import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Role } from "@/lib/db/types";
import { STAFF_ROLES } from "@/lib/db/types";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function requireUser(signInPath = "/sign-in") {
  const session = await getSession();
  if (!session) redirect(signInPath);
  return session;
}

export function roleOf(session: { user: { role?: string | null } }): Role {
  const role = session.user.role as Role | undefined | null;
  return role ?? "student";
}

export function isStaff(role: Role) {
  return STAFF_ROLES.includes(role);
}

export async function requireStudent() {
  const session = await requireUser();
  if (isStaff(roleOf(session))) redirect("/admin");
  return session;
}

export async function requireStaff() {
  const session = await requireUser("/admin/sign-in");
  if (!isStaff(roleOf(session))) redirect("/portal");
  return session;
}

/** Page-level guard: a staff member missing a required role is sent back to their own dashboard. */
export async function requireRole(...roles: Role[]) {
  const session = await requireUser();
  if (!roles.includes(roleOf(session))) {
    redirect(isStaff(roleOf(session)) ? "/admin" : "/portal");
  }
  return session;
}

/**
 * Action-level guard. Unlike `requireRole` this must not redirect — a server
 * action returning HTML breaks the client's typed result. It returns null and
 * the caller answers with `fail("forbidden", …)`.
 */
export async function guardRole(...roles: Role[]) {
  const session = await getSession();
  if (!session) return null;
  return roles.includes(roleOf(session)) ? session : null;
}

/**
 * A student may only ever touch their own row. Staff pass unconditionally;
 * a student passes only when the subject *is* them, which is decided from the
 * session, never from the id in the payload.
 */
export async function requireSelf(userId: string) {
  const session = await getSession();
  if (!session) return null;
  if (isStaff(roleOf(session))) return session;
  return session.user.id === userId ? session : null;
}
