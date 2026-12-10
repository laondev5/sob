import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CSP_HEADER_NAME, buildCsp } from "./csp";

/**
 * A CSP that silently loses a host is an outage on the deployed box and nothing on a laptop, so
 * the tests assert on the hosts rather than on the whole string.
 */
const ENV_KEYS = [
  "NEXT_PUBLIC_SENTRY_DSN",
  "R2_ACCOUNT_ID",
  "R2_PUBLIC_URL",
] as const;

const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.NEXT_PUBLIC_SENTRY_DSN =
    "https://1111111@o2222222.ingest.de.sentry.io/4502222222";
  process.env.R2_ACCOUNT_ID = "abc123acct";
  delete process.env.R2_PUBLIC_URL;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const directive = (header: string, name: string) =>
  header.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("buildCsp", () => {
  it("carries the nonce into script-src and never falls back to unsafe-inline", () => {
    const scriptSrc = directive(buildCsp("NONCE123", false), "script-src");
    expect(scriptSrc).toContain("'nonce-NONCE123'");
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("unsafe-inline");
  });

  it("allows the Sentry ingest origin derived from the browser DSN", () => {
    expect(directive(buildCsp("n", false), "connect-src")).toContain(
      "https://o2222222.ingest.de.sentry.io",
    );
  });

  it("allows the R2 origin that a presigned browser upload PUTs to", () => {
    const connect = directive(buildCsp("n", false), "connect-src");
    expect(connect).toContain("https://abc123acct.r2.cloudflarestorage.com");
    expect(directive(buildCsp("n", false), "img-src")).toContain(
      "https://abc123acct.r2.cloudflarestorage.com",
    );
  });

  it("adds the CDN to img-src only once one is configured", () => {
    expect(directive(buildCsp("n", false), "img-src")).not.toContain("pigds.org");
    process.env.R2_PUBLIC_URL = "https://cdn.schoolofbiodiversity.pigds.org";
    expect(directive(buildCsp("n", false), "img-src")).toContain(
      "https://cdn.schoolofbiodiversity.pigds.org",
    );
  });

  it("drops a DSN or account that is empty, rather than emitting https://undefined", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = "";
    process.env.R2_ACCOUNT_ID = "";
    const header = buildCsp("n", false);
    expect(header).not.toContain("undefined");
    expect(directive(header, "connect-src")).toBe("connect-src 'self'");
  });

  it("refuses an http DSN instead of whitelisting a cleartext origin", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN =
      "http://1111111@o2222222.ingest.de.sentry.io/4502222222";
    expect(directive(buildCsp("n", false), "connect-src")).not.toContain("sentry");
  });

  it("keeps eval and plaintext downgrade out of production, and in where React needs them", () => {
    expect(buildCsp("n", true)).toContain("'unsafe-eval'");
    expect(buildCsp("n", true)).not.toContain("upgrade-insecure-requests");
    expect(buildCsp("n", false)).not.toContain("'unsafe-eval'");
    expect(buildCsp("n", false)).toContain("upgrade-insecure-requests");
  });

  it("closes the primitives an injected page would reach for", () => {
    const header = buildCsp("n", false);
    expect(header).toContain("object-src 'none'");
    expect(header).toContain("base-uri 'self'");
    expect(header).toContain("form-action 'self'");
    expect(header).toContain("frame-ancestors 'none'");
  });

  it("lets a fetched document be framed from its blob, and nothing else", () => {
    expect(directive(buildCsp("n", false), "frame-src")).toBe("frame-src 'self' blob:");
  });
});

describe("CSP_HEADER_NAME", () => {
  // Flip ENFORCE in csp.ts and this test is the thing that changes: an enforced policy must be a
  // decision in a diff, never a value in an env file nobody reads.
  it("is report-only until the portal has been clicked through with violations visible", () => {
    expect(CSP_HEADER_NAME).toBe("Content-Security-Policy-Report-Only");
  });
});
