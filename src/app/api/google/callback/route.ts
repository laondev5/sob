import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { appOrigin, googleReady } from "@/lib/google/config";
import { safeEqual } from "@/lib/google/crypto";
import { exchangeCode, identityFromIdToken } from "@/lib/google/oauth";
import { readState } from "@/lib/google/state";
import { saveConnection } from "@/lib/services/google";
import { getSession, isTeaching, roleOf } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Google's side of the Gmail connection. Everything the person consented to is
 * resolved here — the state signature, the session it belongs to, the OIDC nonce,
 * then the code exchange — and only then is anything written.
 *
 * The reason is sent back as a short code in the query string rather than Google's
 * own message, because that message is attacker-influenced text on the way to a
 * page that renders it.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const cookieNonce = jar.get("sob_google_nonce")?.value ?? "";
  jar.delete("sob_google_nonce");

  const state = readState(url.searchParams.get("state"));
  // `returnTo` may already carry a query (`/instructor?as=<id>`), so the notice is
  // merged through URLSearchParams rather than glued with a second `?`.
  const back = (code: string) => {
    const target = new URL(state?.returnTo ?? "/instructor", appOrigin());
    target.searchParams.set("google", code);
    return NextResponse.redirect(target);
  };

  if (!googleReady()) return back("not_configured");
  if (url.searchParams.get("error")) {
    return back(url.searchParams.get("error") === "access_denied" ? "denied" : "refused");
  }

  const code = url.searchParams.get("code");
  if (!code) return back("no_code");
  if (!state) return back("bad_state");

  const session = await getSession();
  if (!session || session.user.id !== state.userId) return back("wrong_user");
  if (!isTeaching(roleOf(session))) return back("not_staff");
  if (!cookieNonce || !safeEqual(cookieNonce, state.nonce)) return back("bad_nonce");

  const tokens = await exchangeCode(code);
  if ("error" in tokens) {
    console.error("[google] code exchange failed", tokens.code);
    // The person needs to know whether they declined or the app broke, and nothing
    // more: the raw Google description stays in the log.
    return back(tokens.code === "access_denied" ? "denied" : "refused");
  }

  const identity = identityFromIdToken(tokens.id_token);
  if (!identity) return back("no_identity");
  // A token minted for a different start cannot be dropped into this one.
  if (identity.nonce && !safeEqual(identity.nonce, state.nonce)) return back("bad_nonce");

  try {
    const saved = await saveConnection({ userId: session.user.id, identity, tokens });
    await audit({
      actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
      action: "google.connect",
      entity: "google_connection",
      entityId: session.user.id,
      after: {
        googleEmail: saved.doc.googleEmail,
        scopes: saved.doc.scopes.length,
        keptRefreshToken: saved.keptRefreshToken,
      },
      redact: true,
    });
    const done = new URL(state.returnTo, appOrigin());
    done.searchParams.set("google", "connected");
    return NextResponse.redirect(done);
  } catch (error) {
    console.error("[google] could not store the connection", error);
    return back("storage");
  }
}
