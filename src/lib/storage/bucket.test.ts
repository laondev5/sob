import { afterEach, describe, expect, it } from "vitest";
import { bucketFor, isValidKey, newKey, publicImageMime, storageDriver } from "@/lib/storage";

/**
 * The private/public split is the one place in storage where a mistake leaks an
 * applicant's certificate rather than breaking a page, so the rule that decides
 * it is tested from both directions: what routes public, and what must not.
 */
describe("bucketFor", () => {
  it("routes published news images to the public bucket", () => {
    expect(bucketFor("news/20261205/6f1c.webp")).toBe("public");
  });

  it("routes certificate brand marks to the public bucket", () => {
    // The verification page is public; a logo behind a signature URL would render broken there.
    expect(bucketFor("brand/20261211/logo.png")).toBe("public");
    expect(bucketFor("brand/20261211/signature-editor.png")).toBe("public");
  });

  it("keeps every applicant, student and staff file private", () => {
    for (const key of [
      "olevel-applicant-1/20261205/6f1c.pdf",
      "passport-applicant-1/20261205/6f1c.jpg",
      "avatar-user-9/20261205/6f1c.png",
      "submission-68a1/20261205/6f1c.docx",
      "material-68b2/20261205/scheme.pdf",
    ]) {
      expect(bucketFor(key)).toBe("private");
    }
  });

  it("mints news keys that route public and every other kind private", () => {
    expect(bucketFor(newKey("news", "photo.PNG"))).toBe("public");
    expect(bucketFor(newKey("olevel-applicant", "certificate.pdf"))).toBe("private");
  });
});

describe("publicImageMime", () => {
  it("names the type of every publishable image", () => {
    expect(publicImageMime("news/20261205/a.png")).toBe("image/png");
    expect(publicImageMime("news/20261205/a.jpg")).toBe("image/jpeg");
    expect(publicImageMime("news/20261205/a.jpeg")).toBe("image/jpeg");
    expect(publicImageMime("news/20261205/a.webp")).toBe("image/webp");
    expect(publicImageMime("news/20261205/A.PNG")).toBe("image/png");
  });

  it("refuses a private document even when the key is known exactly", () => {
    expect(publicImageMime("olevel-applicant-1/20261205/6f1c.pdf")).toBeNull();
    expect(publicImageMime("passport-applicant-1/20261205/6f1c.png")).toBeNull();
  });

  it("serves brand marks but still refuses a non-image under brand/", () => {
    expect(publicImageMime("brand/20261211/logo.png")).toBe("image/png");
    expect(publicImageMime("brand/20261211/seal.svg")).toBeNull();
  });

  it("refuses anything that is not an image inside the news prefix", () => {
    expect(publicImageMime("news/20261205/notes.txt")).toBeNull();
    expect(publicImageMime("news/20261205/diagram.pdf")).toBeNull();
    expect(publicImageMime("news/20261205/no-extension")).toBeNull();
  });
});

describe("isValidKey", () => {
  it("refuses a key that would climb out of its prefix", () => {
    expect(isValidKey("news/20261205/ok.png")).toBe(true);
    expect(isValidKey("news/../olevel-applicant-1/x.pdf")).toBe(false);
    expect(isValidKey("/olevel-applicant-1/x.pdf")).toBe(false);
    expect(isValidKey("olevel\\..\\x.pdf")).toBe(false);
  });
});

describe("storageDriver", () => {
  const original = {
    STORAGE_DRIVER: process.env.STORAGE_DRIVER,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_BUCKET_PRIVATE: process.env.R2_BUCKET_PRIVATE,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("stays on the filesystem while the private bucket is unconfigured", () => {
    delete process.env.STORAGE_DRIVER;
    process.env.R2_ACCESS_KEY_ID = "test-access-key";
    delete process.env.R2_BUCKET_PRIVATE;
    expect(storageDriver()).toBe("fs");
  });

  it("switches to S3 on the names .env.example declares", () => {
    delete process.env.STORAGE_DRIVER;
    process.env.R2_ACCESS_KEY_ID = "test-access-key";
    process.env.R2_BUCKET_PRIVATE = "sob-private";
    expect(storageDriver()).toBe("s3");
  });
});
