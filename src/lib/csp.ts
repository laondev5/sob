/**
 * The Content-Security-Policy for every document this app serves.
 *
 * The policy is built from the environment rather than written out as a literal, because the hosts
 * it has to allow are exactly the hosts the credentials configure: the Sentry ingest origin, the
 * R2 bucket origin that a browser PUTs a presigned upload to, and the public image origin once a
 * CDN is switched on. A hand-copied list drifts the moment one of those changes, and the failure
 * mode is invisible — the app keeps working in development, where the header is the only thing
 * that was never tested, and uploads start failing in production.
 *
 * ## Enforcement is switched off, deliberately
 *
 * `script-src` carries a per-request nonce and no `unsafe-inline`, which is what the security
 * standard requires. A nonce only works on a page rendered per request: Next stamps its own inline
 * bootstrap scripts with the nonce it finds in the `x-nonce` request header, and a page that was
 * prerendered at build time has no way to know this request's value. So the header ships as
 * `-Report-Only`, which logs a browser-console violation instead of blocking the page.
 *
 * Changing `ENFORCE` below to `true` is the flip. Do it only after the portal has been clicked
 * through in a browser with violations visible, because on an exam page a wrong policy is not an
 * ugly page — it is a page where the submit button has stopped working.
 *
 * @see docs/standards/security.md  (CSP (nonce-based, no `unsafe-inline` in prod))
 */

const ENFORCE = false;

export const CSP_HEADER_NAME = ENFORCE
  ? "Content-Security-Policy"
  : "Content-Security-Policy-Report-Only";

function hostOf(url: string | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" ? `https://${parsed.host}` : null;
  } catch {
    return null;
  }
}

/** Direct uploads go to the bucket, not through the app, so the browser needs it as a fetch target. */
function r2Origin() {
  const account = process.env.R2_ACCOUNT_ID?.trim();
  return account ? `https://${account}.r2.cloudflarestorage.com` : null;
}

/**
 * @param nonce per-request value; Next uses it for its own inline scripts and nothing else can.
 * @param dev   React's dev-mode stack reconstruction uses `eval`, which production never does.
 */
export function buildCsp(nonce: string, dev: boolean) {
  const sentry = hostOf(process.env.NEXT_PUBLIC_SENTRY_DSN);
  const r2 = r2Origin();
  const cdn = hostOf(process.env.R2_PUBLIC_URL);

  const connect = ["'self'", sentry, r2].filter(Boolean).join(" ");
  const image = ["'self'", "blob:", "data:", r2, cdn].filter(Boolean).join(" ");

  return [
    "default-src 'self'",
    // `strict-dynamic` is what lets a nonce'd script load a delegated script without the second one
    // needing a nonce, which is how the SDK chunk graph works. Its side effect — host-source
    // expressions in `script-src` are ignored by any browser that sees a nonce — is why nothing
    // host-shaped belongs here.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React writes `style` attributes for anything dynamic (Radix positioning, Motion transforms).
    // Inline *styles* are not an injection risk the way inline scripts are: they cannot execute.
    `style-src 'self' 'unsafe-inline' 'nonce-${nonce}'`,
    `img-src ${image}`,
    "font-src 'self' data:",
    `connect-src ${connect}`,
    "worker-src 'self' blob:",
    // A PDF preview is an iframe pointing at a blob: URL minted from the fetched bytes.
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    // A form that could post to an attacker's origin makes every other rule moot.
    "form-action 'self'",
    // The certificate at /verify/[token] is meant to be framed by an employer's own tooling? No —
    // it is meant to be opened directly, and nothing on this site embeds a page of its own.
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
