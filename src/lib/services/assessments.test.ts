import { describe, expect, it } from "vitest";
import { cleanAnswers, fillMatches } from "./assessments";

describe("fillMatches", () => {
  it("ignores case and extra whitespace by default", () => {
    expect(fillMatches("  Niger   Delta ", ["niger delta"])).toBe(true);
  });

  it("keeps case when the question is marked case-sensitive", () => {
    expect(fillMatches("dna", ["DNA"], true)).toBe(false);
    expect(fillMatches("DNA", ["DNA"], true)).toBe(true);
  });

  it("accepts any listed spelling, and only a listed one", () => {
    expect(fillMatches("photo synthesis", ["photosynthesis", "photo synthesis"])).toBe(true);
    expect(fillMatches("photosinthesis", ["photosynthesis"])).toBe(false);
  });

  it("folds unicode compatibility forms but leaves punctuation alone", () => {
    expect(fillMatches("ﬁsh", ["fish"])).toBe(true);
    // A hyphen changes a formula or a name, so it is not guessed at.
    expect(fillMatches("photo-synthesis", ["photosynthesis"])).toBe(false);
  });
});

describe("cleanAnswers", () => {
  it("keeps option 0 — the falsy index that a truthiness check would drop", () => {
    expect(cleanAnswers([{ questionId: "q1", option: 0 }])).toEqual([{ questionId: "q1", option: 0 }]);
  });

  it("drops options outside the range the paper can contain", () => {
    expect(cleanAnswers([{ questionId: "q1", option: 26 }])).toEqual([]);
    expect(cleanAnswers([{ questionId: "q1", option: 1.5 }])).toEqual([]);
  });

  it("drops a gap answer that is only whitespace", () => {
    expect(cleanAnswers([{ questionId: "q1", text: "   " }])).toEqual([]);
  });

  it("trims a gap answer and caps its length", () => {
    const [row] = cleanAnswers([{ questionId: "q1", text: `  ${"a".repeat(500)}  ` }]);
    expect(row?.text).toHaveLength(400);
  });

  it("keeps one row per question, the last one winning", () => {
    expect(
      cleanAnswers([
        { questionId: "q1", option: 1 },
        { questionId: "q1", option: 3 },
      ]),
    ).toEqual([{ questionId: "q1", option: 3 }]);
  });
});
