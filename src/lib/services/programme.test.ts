import { describe, expect, it } from "vitest";
import { assessmentLabel, trackCells } from "./programme";
import type { ModuleDoc } from "@/lib/db/types";

function module(overrides: Partial<ModuleDoc> & { position: number }): ModuleDoc {
  return {
    cohortId: null,
    title: `Module ${overrides.position}`,
    short: `M${overrides.position}`,
    summary: "",
    facilitator: "",
    icon: "sprout",
    topics: [],
    outcomes: [],
    isAssessment: false,
    createdAt: new Date(0),
    ...overrides,
  };
}

describe("assessmentLabel", () => {
  it("numbers the two mid-programme assessments", () => {
    expect(assessmentLabel(3)).toBe("Assessment 1");
    expect(assessmentLabel(6)).toBe("Assessment 2");
  });

  it("names month nine the final exam", () => {
    expect(assessmentLabel(9)).toBe("Final exam");
  });
});

describe("trackCells", () => {
  it("uses the published module names when the curriculum is seeded", () => {
    const cells = trackCells([
      module({ position: 1, short: "Foundations" }),
      module({ position: 2, short: "Taxonomy", isAssessment: true }),
    ]);
    expect(cells).toEqual([
      { label: "M1", short: "Foundations", isAssessment: false },
      { label: "M2", short: "Assessment 1", isAssessment: true },
    ]);
  });

  it("falls back to the nine-month shape before any module exists", () => {
    const cells = trackCells([]);
    expect(cells).toHaveLength(9);
    expect(cells.map((cell) => cell.short)).toEqual([
      "Foundations",
      "Taxonomy",
      "Assessment 1",
      "Field methods",
      "Monitoring",
      "Assessment 2",
      "Policy",
      "Climate",
      "Final exam",
    ]);
    expect(cells.filter((cell) => cell.isAssessment).map((cell) => cell.label)).toEqual([
      "M3",
      "M6",
      "M9",
    ]);
  });
});
