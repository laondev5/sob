import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/google/oauth";
import { createState } from "@/lib/google/state";
import { appOrigin, googleReady } from "@/lib/google/config";
import { getSession } from "@/lib/session";
import { isStaff, roleOf } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Where a person may be sent back to after consenting. Anything else is refused. */
const RETURN_TARGETS = ["/admin/timetable", "/admin/settings"] as const;

/**
 * Starts the Gmail connection. A facilitator's classes are hosted on their own
 * Google account, so this is per-user rather than a one-time install credential:
 * each teacher clicks it once, picks their account, and from then on the Meet
 * space for their classes is created by Google on their calendar.
 *
 * A signed `state` carries the user id and the return path, so the callback can
 * tell a redirect this person started from one planted by someone else.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.redirect(new URL("/sign-in?next=/admin/timetable", appOrigin()));
  }
  if (!isStaff(roleOf(session))) {
    return NextResponse.redirect(new URL("/portal?google=not_staff", appOrigin()));
  }
  if (!googleReady()) {
    return NextResponse.redirect(
      new URL("/admin/timetable?google=not_configured", appOrigin()),
    );
  }

  const url = new URL(request.url);
  const wanted = url.searchParams.get("returnTo") ?? "/admin/timetable";
  const returnTo = (RETURN_TARGETS as readonly string[]).includes(wanted) ? wanted : "/admin/timetable";

  const { state, nonce } = createState({ userId: session.user.id, returnTo });
  const target = authorizeUrl({ state, nonce });
  if (!target) {
    return NextResponse.redirect(new URL("/admin/timetable?google=not_configured", appOrigin()));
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
