import { describe, expect, it } from "vitest";
import { redactText, redactUrl, scrubEvent } from "./sentry-filter";

/**
 * These are not formatting tests. Every case here is a value that would
 * otherwise be written into a third-party error tracker: a bearer link that
 * anyone could redeem, a presigned URL that grants a bucket write until it
 * expires, an OAuth code that trades for a facilitator's mailbox.
 */
describe("redactUrl", () => {
  it("redacts a certificate verify token but keeps the route", () => {
    expect(redactUrl("https://sob.pigds.org/verify/3f9c1a7b42e08d5c61ab9f0e")).toBe(
      "https://sob.pigds.org/verify/[redacted]",
    );
  });

  it("leaves a printed serial alone — it is on the face of the certificate", () => {
    expect(redactUrl("https://sob.pigds.org/verify/SOB-2026-014")).toBe(
      "https://sob.pigds.org/verify/SOB-2026-014",
    );
  });

  it("redacts a base64url token of the shape randomToken() produces", () => {
    expect(redactUrl("https://sob.pigds.org/verify/kQ2x_9LmZvB7tR4wYp8sD3fHg6Jn0CvE")).toBe(
      "https://sob.pigds.org/verify/[redacted]",
    );
  });

  it("drops the entire query on the Google OAuth callback", () => {
    const out = redactUrl("https://sob.pigds.org/api/google/callback?code=4%2FaBc&state=x1y2z3");
    expect(out).toBe("https://sob.pigds.org/api/google/callback?[redacted]");
  });

  it("keeps filter names a support ticket needs but blanks their values", () => {
    const out = redactUrl("https://sob.pigds.org/admin/applications?status=pending&page=2&token=abc123def456");
    expect(out).toContain("status=pending");
    expect(out).toContain("page=2");
    expect(out).toMatch(/token=\[redacted]/);
  });

  it("redacts the admin search box, which is where a student's name is typed", () => {
    expect(redactUrl("https://sob.pigds.org/admin/students?q=Grace%20Okafor")).toBe(
      "https://sob.pigds.org/admin/students?q=[redacted]",
    );
  });

  it("survives a news slug so the issue still says which article broke", () => {
    expect(redactUrl("https://sob.pigds.org/news/biodiversity-workshop-2026")).toBe(
      "https://sob.pigds.org/news/biodiversity-workshop-2026",
    );
  });
});

describe("redactText", () => {
  it("strips an X-Amz-Signature pasted into a fetch error", () => {
    const out = redactText(
      "Failed to fetch (https://acct.r2.cloudflarestorage.com?X-Amz-Credential=AKIAXYZ&X-Amz-Signature=9f3ac4be5d)",
    );
    expect(out).not.toContain("9f3ac4be5d");
    expect(out).not.toContain("AKIAXYZ");
    expect(out).toContain("X-Amz-Signature=[redacted]");
  });

  it("keeps the domain of an address but not the person", () => {
    expect(redactText("no mailbox for grace.okafor@pigds.org")).toBe("no mailbox for g***@pigds.org");
  });

  it("drops a model provider key quoted into an error, whatever its shape", () => {
    for (const key of ["nvapi-AAAAAAAAAAAAAAAAAAAA1111", "sk-BBBBBBBBBBBBBBBBBBBB2222"]) {
      const out = redactText(`401 from the assistant provider: Bearer ${key}`);
      expect(out).not.toContain(key);
      expect(out).toContain("[redacted]");
    }
  });

  it("leaves a model name alone, because it is not a credential", () => {
    expect(redactText("404 for moonshotai/kimi-k3.1-pro")).toBe("404 for moonshotai/kimi-k3.1-pro");
  });
});

describe("scrubEvent", () => {
  it("reaches into breadcrumbs and exception messages, not just the request URL", () => {
    const event = {
      request: { url: "https://sob.pigds.org/verify/3f9c1a7b42e08d5c61ab9f0e", data: "email=a@pigds.org" },
      breadcrumbs: [
        { type: "xhr", message: "GET https://x/y?token=4f2a9c7be10d5a8f3b6c", data: { url: "https://x/verify/aaaabbbbccccddddeeee" } },
      ],
      exception: { values: [{ type: "Error", value: "expired for admin@pigds.org" }] },
    } as unknown as Parameters<typeof scrubEvent>[0];

    const out = scrubEvent(event);

    expect(out.request?.url).toBe("https://sob.pigds.org/verify/[redacted]");
    expect(out.request?.data).toBe("email=a***@pigds.org");
    expect(out.breadcrumbs?.[0]?.message).not.toContain("4f2a9c7be10d5a8f3b6c");
    expect((out.breadcrumbs?.[0]?.data as { url: string }).url).toBe("https://x/verify/[redacted]");
    expect(out.exception?.values?.[0]?.value).toBe("expired for a***@pigds.org");
  });
});
