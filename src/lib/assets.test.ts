import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Three deck images kept pointing at deleted media files for a whole afternoon,
 * and `tsc --noEmit` plus 151 tests said nothing — a string literal is not a
 * symbol, so the compiler has no idea a file is behind it. This reads the
 * references off the source instead, so renaming or removing an asset fails the
 * suite rather than the page.
 */
function sources(dir: string, into: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sources(path, into);
    // A test's own fixture paths are not page references, and this file in
    // particular would otherwise spend its time failing on its own examples.
    else if (/\.(tsx?|css)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) into.push(path);
  }
  return into;
}

/** An absolute, quoted path under public/ that names one real file. */
const REFERENCE = /["'`](\/(?:media|images|brand|fonts)\/[A-Za-z0-9._/-]+)["'`]/g;

function referenced(): { file: string; asset: string }[] {
  const found: { file: string; asset: string }[] = [];
  for (const file of sources("src")) {
    for (const match of readFileSync(file, "utf8").matchAll(REFERENCE)) {
      if (match[1].includes("[") || match[1].includes("$")) continue;
      found.push({ file, asset: match[1] });
    }
  }
  return found;
}

const missing = referenced().filter(({ asset }) => !existsSync(join("public", asset.slice(1))));

describe("local asset references", () => {
  it("finds something to check", () => {
    expect(referenced().length).toBeGreaterThan(0);
  });

  /**
   * One assertion rather than one per reference: a list of every broken path in
   * the failure message beats a suite of twelve where only the first is reported.
   */
  it("only points at files that exist in public/", () => {
    expect(
      missing.map(({ file, asset }) => `${file} → ${asset}`),
      "referenced assets missing from public/",
    ).toEqual([]);
  });
});
