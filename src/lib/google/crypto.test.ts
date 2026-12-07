import { beforeAll, describe, expect, it } from "vitest";
import { openTokens, safeEqual, sealTokens } from "@/lib/google/crypto";

/**
 * The one property that matters about this module: everything it writes can be read
 * back, and nothing that was not written by this exact key can be. A seal that fails
 * returns null instead of throwing, because a row written before `GOOGLE_TOKEN_KEY`
 * changed has to surface as "not connected" rather than a 500 on the timetable.
 */

const SECRET = "a".repeat(32);

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = SECRET;
  delete process.env.GOOGLE_TOKEN_KEY;
});

describe("sealTokens / openTokens", () => {
  it("round-trips the whole bundle", () => {
    const payload = {
      access_token: "ya29.access",
      refresh_token: "1//refresh",
      scope: "openid email",
      expires_in: 3599,
      id_token: "eyJhbGciOi",
    };
    expect(openTokens(sealTokens(payload))).toEqual(payload);
  });

  it("writes a versioned, four-part envelope", () => {
    const parts = sealTokens({ access_token: "x" }).split(".");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("v1");
    // 12-byte IV and 16-byte GCM tag, base64url.
    expect(Buffer.from(parts[1]!, "base64url")).toHaveLength(12);
    expect(Buffer.from(parts[2]!, "base64url")).toHaveLength(16);
  });

  it("never repeats a ciphertext for the same token", () => {
    const payload = { access_token: "same-every-time" };
    expect(sealTokens(payload)).not.toBe(sealTokens(payload));
    expect(openTokens(sealTokens(payload))?.access_token).toBe("same-every-time");
  });

  it("refuses a tampered ciphertext", () => {
    const sealed = sealTokens({ access_token: "secret", refresh_token: "also-secret" });
    const [v, iv, tag, body] = sealed.split(".");
    const bytes = Buffer.from(body!, "base64url");
    bytes[0] ^= 0xff;
    expect(openTokens([v, iv, tag, bytes.toString("base64url")].join("."))).toBeNull();
  });

  it("refuses a ciphertext swapped in from another bundle", () => {
    const mine = sealTokens({ access_token: "mine" });
    const theirs = sealTokens({ access_token: "theirs", refresh_token: "stolen" });
    const [v, iv, tag] = mine.split(".");
    const foreign = theirs.split(".")[3]!;
    expect(openTokens([v, iv, tag, foreign].join("."))).toBeNull();
  });

  it("refuses anything that is not a seal", () => {
    expect(openTokens(null)).toBeNull();
    expect(openTokens("")).toBeNull();
    expect(openTokens("v1.aaa.bbb.ccc")).toBeNull();
    expect(openTokens("plain-text-refresh-token")).toBeNull();
    // A future format must not be guessed at with today's key.
    expect(openTokens(sealTokens({ access_token: "x" }).replace(/^v1\./, "v2."))).toBeNull();
  });

  it("does not leak the plaintext into the seal", () => {
    const sealed = sealTokens({ access_token: "hunter2-access", refresh_token: "hunter2-refresh" });
    expect(sealed).not.toContain("hunter2");
    expect(Buffer.from(sealed.split(".")[3]!, "base64url").toString("utf8")).not.toContain("hunter2");
  });
});

describe("safeEqual", () => {
  it("compares by value, not reference", () => {
    expect(safeEqual("state-value", "state-value")).toBe(true);
    expect(safeEqual("state-value", "state-valux")).toBe(false);
    // A length mismatch must not be reported as "equal" and must not throw.
    expect(safeEqual("short", "much-longer-value")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});
