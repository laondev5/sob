import { afterEach, describe, expect, it } from "vitest";
import { appOrigin, redirectUri } from "./config";

const KEYS = ["BETTER_AUTH_URL", "NEXT_PUBLIC_APP_URL", "GOOGLE_REDIRECT_URI"] as const;
const before = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) {
    const value = before[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("appOrigin", () => {
  it("prefers BETTER_AUTH_URL, because that is what every emailed link uses too", () => {
    process.env.BETTER_AUTH_URL = "https://schoolofbiodiversity.pigds.org";
    process.env.NEXT_PUBLIC_APP_URL = "https://pigds.org";
    expect(appOrigin()).toBe("https://schoolofbiodiversity.pigds.org");
  });

  it("falls back to NEXT_PUBLIC_APP_URL and then to a dev origin", () => {
    delete process.env.BETTER_AUTH_URL;
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3117";
    expect(appOrigin()).toBe("http://localhost:3117");
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(appOrigin()).toBe("http://localhost:3000");
  });

  it("drops a trailing slash so joining a path cannot produce //api", () => {
    process.env.BETTER_AUTH_URL = "https://schoolofbiodiversity.pigds.org/";
    expect(appOrigin()).toBe("https://schoolofbiodiversity.pigds.org");
    expect(redirectUri()).toBe("https://schoolofbiodiversity.pigds.org/api/google/callback");
  });

  /**
   * The production container binds 0.0.0.0:3000 and Next builds `request.url` from
   * that, so a redirect made from the request sends a browser to a host that does not
   * answer. Proved live on 7 Dec 2026, which is why the Google routes build from here.
   */
  it("is never the container's bind address", () => {
    process.env.BETTER_AUTH_URL = "https://schoolofbiodiversity.pigds.org";
    const fromRequestLike0000 = new URL("/admin/timetable?google=connected", "http://0.0.0.0:3000");
    expect(fromRequestLike0000.host).toBe("0.0.0.0:3000");
    expect(new URL("/admin/timetable?google=connected", appOrigin()).toString()).toBe(
      "https://schoolofbiodiversity.pigds.org/admin/timetable?google=connected",
    );
  });
});

describe("redirectUri", () => {
  it("derives from the app origin so it matches where the callback route actually lives", () => {
    process.env.BETTER_AUTH_URL = "http://localhost:3117";
    delete process.env.GOOGLE_REDIRECT_URI;
    expect(redirectUri()).toBe("http://localhost:3117/api/google/callback");
    expect(new URL(redirectUri()).origin).toBe(appOrigin());
  });

  it("lets an explicit value win, for a deployment behind another host", () => {
    process.env.BETTER_AUTH_URL = "https://schoolofbiodiversity.pigds.org";
    process.env.GOOGLE_REDIRECT_URI = " https://staging.pigds.org/api/google/callback ";
    expect(redirectUri()).toBe("https://staging.pigds.org/api/google/callback");
  });
});
