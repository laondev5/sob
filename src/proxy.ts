import { NextResponse, type NextRequest } from "next/server";
import { CSP_HEADER_NAME, buildCsp } from "@/lib/csp";

/**
 * Edge-safe pre-check only: Better Auth sessions are verified in Server Components and Server
 * Actions (requireStaff / requireStudent), which are the source of truth. This avoids bouncing
 * authenticated users through a client redirect and never grants access on its own.
 */
function hasSessionCookie(req: NextRequest) {
  return req.cookies
    .getAll()
    .some((c) => c.name.endsWith(".session_token") && c.value.length > 20);
}

export function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(req.headers);
  // Next reads this and stamps its own inline bootstrap scripts with the matching nonce. Without
  // it the policy would block the scripts that hydrate the page, which is the whole reason this
  // header ships as Report-Only.
  requestHeaders.set("x-nonce", nonce);

  const { pathname, search } = req.nextUrl;
  const signedIn = hasSessionCookie(req);
  // Each side gets its own door, so a staff member is not asked to sign in on the
  // student page (and vice versa); the guards still decide afterwards, by role.
  if (!signedIn && pathname !== "/admin/sign-in" && pathname.startsWith("/admin")) {
    const url = req.nextUrl.clone();
    url.pathname = "/admin/sign-in";
    url.search = `?callbackUrl=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(url);
    redirect.headers.set(CSP_HEADER_NAME, csp);
    return redirect;
  }
  if (!signedIn && pathname.startsWith("/portal")) {
    const url = req.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = `?callbackUrl=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(url);
    redirect.headers.set(CSP_HEADER_NAME, csp);
    return redirect;
  }
  if (!signedIn && pathname !== "/instructor/sign-in" && pathname.startsWith("/instructor")) {
    const url = req.nextUrl.clone();
    url.pathname = "/instructor/sign-in";
    url.search = `?callbackUrl=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(url);
    redirect.headers.set(CSP_HEADER_NAME, csp);
    return redirect;
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set(CSP_HEADER_NAME, csp);
  return res;
}

export const config = {
  // Documents only. A hashed chunk, an uploaded image or a route handler never renders HTML, so
  // running a per-request nonce over them is pure overhead — and without this the proxy sits in
  // front of every asset the browser asks for.
  matcher: ["/((?!_next/|api/|favicon.ico|.*\\..*).*)"],
};
