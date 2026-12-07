import { describe, expect, it } from "vitest";
import { NEWS_CATEGORY_LABEL, readMinutes } from "./publications";

const sentence =
  "The School of Biodiversity trains a new generation of conservation practitioners. ";

describe("readMinutes", () => {
  it("never reports a zero-minute read", () => {
    expect(readMinutes({ body: [{ type: "p", text: "Short and sweet." }] })).toBe(1);
  });

  it("estimates from the whole body, across every block", () => {
    const blocks = Array.from({ length: 12 }, (_, i) => ({
      type: "p" as const,
      text: sentence.repeat(i % 2 === 0 ? 12 : 9),
    }));
    expect(readMinutes({ body: blocks })).toBeGreaterThan(1);
  });
});

describe("NEWS_CATEGORY_LABEL", () => {
  it("humanises every stored category", () => {
    expect(NEWS_CATEGORY_LABEL.field_notes).toBe("Field notes");
    expect(Object.values(NEWS_CATEGORY_LABEL)).toEqual([
      "Announcement",
      "Field notes",
      "Facilitators",
      "Research",
    ]);
  });
});
