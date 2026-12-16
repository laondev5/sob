import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { authorizeUrl } from "@/lib/google/oauth";
import { createState } from "@/lib/google/state";
import { appOrigin, googleReady } from "@/lib/google/config";
import { getSession, homeFor, isStaff, isTeaching, roleOf } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Where a person may be sent back to after consenting. Anything else is refused. */
const STAFF_TARGETS = ["/admin/timetable", "/admin/settings", "/instructor", "/instructor/calendar"] as const;
const INSTRUCTOR_TARGETS = ["/instructor", "/instructor/calendar"] as const;

/**
 * Keeps a return path inside the portals and, for staff, keeps an `?as=<id>` so a
 * connect started while viewing an instructor's workspace lands back on it.
 */
function cleanReturnTo(wanted: string, staff: boolean): string {
  const fallback = staff ? "/admin/timetable" : "/instructor";
  const targets: readonly string[] = staff ? STAFF_TARGETS : INSTRUCTOR_TARGETS;
  const [path = "", query = ""] = wanted.split("?");
  if (!targets.includes(path)) return fallback;
  const as = new URLSearchParams(query).get("as");
  return as && staff && ObjectId.isValid(as) ? `${path}?as=${as}` : path;
}

/**
 * Starts the Gmail connection. A facilitator's classes are hosted on their own
 * Google account, so this is per-user rather than a one-time install credential:
 * each teacher — instructor or staff — clicks it once, picks their account, and
 * from then on the Meet space for their classes is created on their calendar.
 *
 * A signed `state` carries the user id and the return path, so the callback can
 * tell a redirect this person started from one planted by someone else.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.redirect(new URL("/instructor/sign-in?callbackUrl=%2Finstructor", appOrigin()));
  }
  const role = roleOf(session);
  if (!isTeaching(role)) {
    return NextResponse.redirect(new URL(`${homeFor(role)}?google=not_staff`, appOrigin()));
  }
  const staff = isStaff(role);
  const fallback = staff ? "/admin/timetable" : "/instructor";
  if (!googleReady()) {
    return NextResponse.redirect(new URL(`${fallback}?google=not_configured`, appOrigin()));
  }

  const url = new URL(request.url);
  const returnTo = cleanReturnTo(url.searchParams.get("returnTo") ?? fallback, staff);

  const { state, nonce } = createState({ userId: session.user.id, returnTo });
  const target = authorizeUrl({ state, nonce });
  if (!target) {
    return NextResponse.redirect(new URL(`${fallback}?google=not_configured`, appOrigin()));
  }

  // A second, independent guard on top of the signed state: the callback checks
  // both, so a stolen state string cannot be replayed in another browser.
  const jar = await cookies();
  jar.set("sob_google_nonce", nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/google",
    maxAge: 600,
  });

  return NextResponse.redirect(target, { status: 302 });
}
