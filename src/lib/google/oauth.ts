import "server-only";
import {
  GOOGLE_AUTH_ENDPOINT,
  GOOGLE_REVOKE_ENDPOINT,
  GOOGLE_SCOPES,
  GOOGLE_TOKEN_ENDPOINT,
  googleConfig,
} from "./config";

/**
 * Everything that talks to Google's OAuth endpoints. There is no client library
 * here on purpose: four POSTs to two endpoints is less surface than a dependency,
 * and the failure modes we care about (revoked consent, expired code, clock skew)
 * are all things we have to handle ourselves anyway.
 */

export type GoogleTokens = {
  access_token: string;
  refresh_token?: string;
  /** Seconds; Google normally returns 3599. */
  expires_in?: number;
  scope?: string;
  id_token?: string;
  token_type?: string;
};

export type GoogleIdentity = {
  email: string | null;
  sub: string;
  name: string | null;
  picture: string | null;
  /** The OIDC nonce the id token was minted for — must match the one we sent. */
  nonce: string | null;
};

export type TokenFailure = {
  error: "not_configured" | "rejected" | "network";
  /** Google's own code (`invalid_grant`, `access_denied`…), safe to log. */
  code: string;
  message: string;
};

export function authorizeUrl(input: { state: string; nonce: string }): string | null {
  const config = googleConfig();
  if (!config) return null;
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: input.state,
    nonce: input.nonce,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

/**
 * `access_type=offline` plus `prompt=consent` is what makes Google return a
 * refresh token at all — and it returns it only on the *first* consent for a
 * client/user pair. Re-connecting later yields no `refresh_token` field, so the
 * caller must keep the one it already has rather than overwrite it with nothing.
 */
export async function exchangeCode(code: string): Promise<GoogleTokens | TokenFailure> {
  const config = googleConfig();
  if (!config) return { error: "not_configured", code: "not_configured", message: "Google sign-in is not configured." };
  // Google validates redirect_uri at this step too; omitting it is `invalid_request`,
  // which reads like a credential problem and sends you looking in the wrong place.
  return postToken({ grant_type: "authorization_code", code, redirect_uri: config.redirectUri });
}

export async function refreshAccessToken(refreshToken: string): Promise<GoogleTokens | TokenFailure> {
  return postToken({ grant_type: "refresh_token", refresh_token: refreshToken });
}

async function postToken(form: Record<string, string>): Promise<GoogleTokens | TokenFailure> {
  const config = googleConfig();
  if (!config) return { error: "not_configured", code: "not_configured", message: "Google sign-in is not configured." };
  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...form,
      }).toString(),
      cache: "no-store",
    });
  } catch {
    return { error: "network", code: "network", message: "Google could not be reached." };
  }
  const payload = (await response.json().catch(() => null)) as
    | (GoogleTokens & { error?: string; error_description?: string })
    | null;
  if (!response.ok || !payload || payload.error) {
    return {
      error: "rejected",
      code: payload?.error ?? `http_${response.status}`,
      message: payload?.error_description ?? "Google refused that request.",
    };
  }
  return payload;
}

/**
 * Google's docs note the refresh token can arrive in a later response rather than
 * the first, which is why this returns the input back when a field is missing.
 */
export function mergeTokens(previous: GoogleTokens | null, next: GoogleTokens): GoogleTokens {
  return {
    access_token: next.access_token,
    refresh_token: next.refresh_token ?? previous?.refresh_token,
    expires_in: next.expires_in ?? previous?.expires_in,
    scope: next.scope ?? previous?.scope,
    id_token: next.id_token ?? previous?.id_token,
    token_type: next.token_type ?? previous?.token_type,
  };
}

/**
 * Best-effort: revoking is polite, and its failure must not trap a person in a
 * connection they have asked to remove.
 */
export async function revokeToken(token: string): Promise<boolean> {
  try {
    const response = await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, {
      method: "GET",
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * The id token is only read to know *who* consented. Its signature is not checked
 * because the token arrived directly from Google's token endpoint over TLS, which
 * is the same assurance a signature would give us, and the nonce is still
 * compared so a token minted for another flow cannot be replayed here.
 */
export function identityFromIdToken(idToken: string | undefined): GoogleIdentity | null {
  if (!idToken) return null;
  const parts = idToken.split(".");
  const payload = parts[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
      sub?: string;
      name?: string;
      picture?: string;
      nonce?: string;
    };
    if (!claims.sub) return null;
    return {
      email: claims.email ?? null,
      sub: claims.sub,
      name: claims.name ?? null,
      picture: claims.picture ?? null,
      nonce: claims.nonce ?? null,
    };
  } catch {
    return null;
  }
}

/** A human answer for the one failure a person can actually do something about. */
export function explainTokenFailure(failure: TokenFailure): string {
  if (failure.code === "access_denied") return "You declined the request, so nothing was connected.";
  if (failure.code === "invalid_grant") {
    return "Google refused that authorisation — it had already been used or had expired. Start the connection again.";
  }
  if (failure.error === "network") {
    return "We could not reach Google. Check your connection and try again.";
  }
  return "Google would not complete that connection. Try again, or paste the Meet link instead.";
}
