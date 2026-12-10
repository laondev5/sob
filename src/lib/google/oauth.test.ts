import { afterEach, describe, expect, it, vi } from "vitest";
import { exchangeCode, refreshAccessToken } from "./oauth";

const KEYS = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "BETTER_AUTH_URL", "GOOGLE_REDIRECT_URI"] as const;
const before = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

function capture() {
  process.env.GOOGLE_CLIENT_ID = "client-id";
  process.env.GOOGLE_CLIENT_SECRET = "client-secret";
  process.env.BETTER_AUTH_URL = "http://localhost:3117";
  delete process.env.GOOGLE_REDIRECT_URI;

  const bodies: URLSearchParams[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(new URLSearchParams(String(init.body)));
      return new Response(JSON.stringify({ access_token: "at", expires_in: 3599 }), { status: 200 });
    }),
  );
  return bodies;
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of KEYS) {
    const value = before[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("exchangeCode", () => {
  /**
   * Omitting redirect_uri is what Google answers `invalid_request` to, and that reads
   * like a torn credential rather than a missing field. It was the one step of this
   * flow that had never run against Google until 9 Dec 2026, which is how the omission
   * survived: the connect route had only ever been proved up to the consent screen.
   */
  it("sends the same redirect_uri the authorize request used", async () => {
    const bodies = capture();
    const tokens = await exchangeCode("4/abc");

    expect("access_token" in tokens).toBe(true);
    const body = bodies[0]!;
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("4/abc");
    expect(body.get("redirect_uri")).toBe("http://localhost:3117/api/google/callback");
    expect(body.get("client_id")).toBe("client-id");
    expect(body.get("client_secret")).toBe("client-secret");
  });

  it("reports Google's own error code rather than inventing one", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    process.env.GOOGLE_CLIENT_SECRET = "client-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Bad code" }), { status: 400 })),
    );

    const result = await exchangeCode("4/abc");
    expect("error" in result && result.error).toBe("rejected");
    expect("error" in result && result.code).toBe("invalid_grant");
  });
});

describe("refreshAccessToken", () => {
  it("does not send a redirect_uri, which belongs only to the code exchange", async () => {
    const bodies = capture();
    await refreshAccessToken("refresh-token");
    const body = bodies[0]!;
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-token");
    expect(body.get("redirect_uri")).toBeNull();
  });
});
