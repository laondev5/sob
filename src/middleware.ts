import { NextResponse, type NextRequest } from "next/server";

/**
 * Edge-safe pre-check only: Better Auth sessions are verified in Server
 * Components and Server Actions (requireStaff / requireStudent), which are the
 * source of truth. This avoids bouncing authenticated users through a client
 * redirect and never grants access on its own.
 */
function hasSessionCookie(req: NextRequest) {
  return req.cookies.getAll().some((c) => c.name.endsWith(".session_token") && c.value.length > 20);
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isProtected = pathname.startsWith("/portal") || pathname.startsWith("/admin");
  if (!isProtected || hasSessionCookie(req)) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = `?callbackUrl=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/portal/:path*", "/admin/:path*"],
};
