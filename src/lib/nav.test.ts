import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_NAV, STUDENT_NAV, crumbFor } from "./nav";

/**
 * A `planned` flag used to be a hand-kept list, which meant every page added had
 * to be remembered here too — and the test failed for a reason that had nothing
 * to do with the code. So the built routes are read off the disk instead: write
 * `src/app/(admin)/admin/audit/page.tsx` and the flag is the only thing left to
 * clear.
 */
function builtRoutes(): Set<string> {
  const found = new Set<string>();
  const groups = readdirSync("src/app", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  for (const group of groups) {
    const base = group.startsWith("(") ? "" : `/${group}`;
    if (existsSync(join("src/app", group, "page.tsx"))) found.add(base || "/");
    const walk = (dir: string, prefix: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const segment = entry.name.startsWith("(") ? prefix : `${prefix}/${entry.name}`;
        if (existsSync(join(dir, entry.name, "page.tsx"))) found.add(segment);
        walk(join(dir, entry.name), segment);
      }
    };
    walk(join("src/app", group), base);
  }
  return found;
}

describe("crumbFor", () => {
  it("labels the portal root as Overview, not as a prefix match", () => {
    expect(crumbFor("/portal")).toBe("Overview");
  });

  it("labels nested routes by their longest matching section", () => {
    expect(crumbFor("/portal/notifications")).toBe("Notifications");
    expect(crumbFor("/portal/assessments/4/attempt")).toBe("Assessments");
  });

  it("falls back to Overview for an unknown path", () => {
    expect(crumbFor("/portal/does-not-exist")).toBe("Overview");
  });
});

describe("STUDENT_NAV", () => {
  it("has no duplicate hrefs", () => {
    const hrefs = STUDENT_NAV.flatMap((section) => section.items.map((item) => item.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("marks only routes that have no page as planned", () => {
    const routes = builtRoutes();
    for (const item of STUDENT_NAV.flatMap((section) => section.items)) {
      expect(Boolean(item.planned), `${item.href} planned flag disagrees with the page on disk`).toBe(!routes.has(item.href));
    }
  });
});

describe("ADMIN_NAV", () => {
  it("has no duplicate hrefs", () => {
    const hrefs = ADMIN_NAV.flatMap((section) => section.items.map((item) => item.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("marks only routes that have no page as planned", () => {
    const routes = builtRoutes();
    for (const item of ADMIN_NAV.flatMap((section) => section.items)) {
      expect(Boolean(item.planned), `${item.href} planned flag disagrees with the page on disk`).toBe(!routes.has(item.href));
    }
    // Staff sign-in redirects here, so this one may never be missing.
    expect(routes.has("/admin")).toBe(true);
  });

  it("resolves admin crumbs against the admin nav, not the student nav", () => {
    expect(crumbFor("/admin", ADMIN_NAV)).toBe("Overview");
    expect(crumbFor("/admin/news", ADMIN_NAV)).toBe("News & publications");
    expect(crumbFor("/admin", STUDENT_NAV)).toBe("Overview");
  });
});
