import type { ErrorEvent } from "@sentry/nextjs";

/**
 * Sentry is a third-party store of our error payloads, and this app handles
 * student identities, exam answers and bearer tokens. The SDK's built-in
 * denylist only matches *key names* (token, key, auth…), so it does not see a
 * secret sitting in a URL path or in an error message. This module closes the
 * gaps that matter here: tokens carried in a path, presigned-S3 and OAuth query
 * parameters, email addresses in free text, and provider API keys quoted whole.
 */

/** Routes where every query parameter is either a credential or personal data. */
const BEARER_PATHS = ["/api/google/callback", "/auth/callback", "/verify/"];

/**
 * 20+ characters with no hyphen. `randomToken(24)`, an ObjectId and a
 * better-auth verification value all match; a news slug or a `SOB-2026-014`
 * serial keeps its hyphens and stays readable in the issue.
 */
const OPAQUE_SEGMENT = /^[A-Za-z0-9_]{20,}$/;
const LONG_HEX = /^[0-9a-f]{16,}$/i;

/** Query keys whose value never leaves the process. Partial, case-insensitive. */
const SENSITIVE_QUERY = /(token|secret|password|passwd|pwd|signature|amz|jwt|bearer|session|sid|code|state|email|phone|auth|key|api[-_]?key|csrf|q)$/i;

const SECRET_IN_TEXT =
  /([?&](?:x-amz-signature|x-amz-credential|signature|token|code|state|key|k|sig)=)([^&#\s"')]+)/gi;
const EMAIL_IN_TEXT = /([A-Za-z0-9._%+-])([A-Za-z0-9._%+-]*)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;

/**
 * Provider keys pasted into a URL, a proxy error or a `cause` chain. Matched by
 * shape rather than by context because the only way one reaches an error
 * message is by being quoted out of somewhere we did not think to guard.
 */
const TOKEN_IN_TEXT = /\b(?:nvapi|sk|re|sntrys)[-_][A-Za-z0-9_-]{12,}/g;

function isSecret(segment: string): boolean {
  return LONG_HEX.test(segment) || OPAQUE_SEGMENT.test(segment);
}

/** Keeps the host and route shape, drops anything that authorises a request. */
export function redactUrl(raw: string): string {
  const [beforeHash] = raw.split("#");
  const origin = beforeHash.match(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i)?.[0] ?? "";
  const withoutOrigin = beforeHash.slice(origin.length);
  const [path, query] = withoutOrigin.split("?");

  const cleanPath = path
    .split("/")
    .map((segment) => (isSecret(segment) ? "[redacted]" : segment))
    .join("/");

  const lower = cleanPath.toLowerCase();
  if (!query || BEARER_PATHS.some((route) => lower.includes(route))) {
    return `${origin}${cleanPath}${query ? "?[redacted]" : ""}`;
  }

  const kept = query
    .split("&")
    .filter(Boolean)
    .map((pair) => {
      const [name] = pair.split("=");
      return SENSITIVE_QUERY.test(name) ? `${name}=[redacted]` : pair;
    })
    .join("&");

  return `${origin}${cleanPath}${kept ? `?${kept}` : ""}`;
}

/**
 * Error messages quote the URL they failed on, so a presigned upload PUT that
 * 403s would otherwise paste its signature into the issue title. Emails are
 * reduced to `a***@domain`: enough to spot a typo'd tenant, not enough to
 * identify the student.
 */
export function redactText(value: string): string {
  return value
    .replace(SECRET_IN_TEXT, "$1[redacted]")
    .replace(TOKEN_IN_TEXT, "[redacted]")
    .replace(EMAIL_IN_TEXT, "$1***@$3");
}

/** Shared by all three runtimes so the policy cannot drift between them. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request?.url) event.request.url = redactUrl(event.request.url);
  if (event.request?.data && typeof event.request.data === "string") {
    event.request.data = redactText(event.request.data);
  }
  if (event.transaction) event.transaction = redactUrl(event.transaction);

  for (const crumb of event.breadcrumbs ?? []) {
    const data = crumb.data as Record<string, unknown> | undefined;
    if (data?.url && typeof data.url === "string") data.url = redactUrl(data.url);
    if (data?.["query string"] && typeof data["query string"] === "string") {
      data["query string"] = redactUrl(`https://x/${data["query string"]}`).split("?")[1] ?? "";
    }
    if (typeof crumb.message === "string") crumb.message = redactText(crumb.message);
  }

  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = redactText(value.value);
  }

  return event;
}

/**
 * Noise that is not our bug: browser extensions execute inside our pages and
 * throw as if they did; a chunk fetch that dies on a dropped connection is the
 * "bad connection" failure mode itself, which the UI already handles.
 */
export const IGNORED_ERRORS = [
  "ResizeObserver loop",
  "Failed to fetch dynamically imported module",
  "Loading chunk",
  "Loading CSS chunk",
  "Next.js can't recognize the imported",
  /^NEXT_NOT_FOUND$/,
  /^DYNAMIC_SERVER_USAGE$/,
  /^ERR_PRERENDER_DYNAMIC/,
  "error while evaluating", // Dev-overlay chatter in `next dev`
];

export const DENY_URLS = [
  /^extensions\//i,
  /^chrome:\/\//i,
  /^chrome-extension:\/\//i,
  /^moz-extension:\/\//i,
  /^webpack-extension-/,
  /sentry[^/]*\.io\//i, // our own SDK, reported from its worker
];

/**
 * `dataCollection` is the v11 replacement for `sendDefaultPii`, and unlike a
 * `beforeSend` hook it stops the SDK gathering the value in the first place.
 *
 * `databaseQueryData` is the one that matters for us: without it, Mongo spans
 * carry the bound parameters *and* the returned documents — student rows,
 * application answers, exam scripts. `httpBodies` is off for the same reason on
 * the apply wizard and the exam submit, and `genAI` keeps model and token
 * metadata (always collected) while dropping the prompt text of `/api/chat`.
 */
export const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: true, response: false },
  httpBodies: [] as never[],
  urlQueryParams: { deny: ["token", "code", "state", "email", "amz", "signature"] },
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 0,
};
