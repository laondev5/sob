import { describe, expect, it } from "vitest";
import { blockersOf, type CohortCounts } from "@/lib/services/admin-cohorts";
import { assessmentQuestionInput, cohortSchema } from "./academic";

/** A form-shaped cohort that passes every rule, so each test only breaks one thing. */
function valid(overrides: Partial<Record<string, string | number>> = {}) {
  return {
    name: "School of Biodiversity · Cohort 3",
    year: 2027,
    startsAt: "2027-02-01",
    endsAt: "2027-10-31",
    regOpenAt: "2026-12-01",
    regCloseAt: "2027-01-15T23:59",
    status: "draft",
    idFormat: "SB27-{seq:3}",
    certSerialFormat: "SOB-27-{seq:4}",
    ...overrides,
  };
}

function issueFor(overrides: Partial<Record<string, string | number>>) {
  const result = cohortSchema.safeParse(valid(overrides));
  if (result.success) return null;
  const first = result.error.issues[0];
  return { path: String(first.path[0]), message: first.message };
}

describe("cohortSchema", () => {
  it("accepts a well-formed draft", () => {
    expect(cohortSchema.safeParse(valid()).success).toBe(true);
  });

  it("refuses a deadline that has no clock, on the deadline field", () => {
    /* The whole reason the form exists: `applications close on the 15th` was read as the
       start of the 15th by half the applicants. A date-only close cannot be submitted. */
    expect(issueFor({ regCloseAt: "2027-01-15" })).toMatchObject({ path: "regCloseAt" });
    expect(issueFor({ regCloseAt: "2027-01-15T23:59" })).toBeNull();
  });

  it("refuses a cohort that ends on or before it starts", () => {
    expect(issueFor({ endsAt: "2027-02-01" })).toMatchObject({ path: "endsAt" });
    expect(issueFor({ endsAt: "2027-01-01" })).toMatchObject({ path: "endsAt" });
  });

  it("refuses applications that close at or before they open, including the same minute", () => {
    expect(issueFor({ regCloseAt: "2026-11-01T23:59" })).toMatchObject({ path: "regCloseAt" });
    expect(issueFor({ regCloseAt: "2026-12-01T00:00" })).toMatchObject({ path: "regCloseAt" });
  });

  it("refuses a year that matches neither calendar date", () => {
    expect(issueFor({ year: 2030 })).toMatchObject({ path: "year" });
  });

  it("accepts a year that matches only one end of a cohort that straddles new year", () => {
    /* `getFullYear()` would break exactly here: 2027-01-01T00:00+01:00 is still 2026-12-31
       west of Greenwich, so the rule reads the digits off the string instead. */
    expect(cohortSchema.safeParse(valid({ startsAt: "2026-11-02", year: 2026 })).success).toBe(true);
    expect(cohortSchema.safeParse(valid({ startsAt: "2026-11-02", year: 2027 })).success).toBe(true);
  });

  it("refuses a date that does not exist on a calendar", () => {
    expect(issueFor({ startsAt: "2027-02-31" })).toMatchObject({ path: "startsAt" });
    expect(issueFor({ regCloseAt: "2027-06-31T23:59" })).toMatchObject({ path: "regCloseAt" });
  });

  it("refuses a registration template with no sequence token", () => {
    /* Without {seq} two students in one cohort are issued the same registration number,
       which then appears on their results, certificates and every audit row. */
    expect(issueFor({ idFormat: "SB27-STUDENT" })).toMatchObject({ path: "idFormat" });
    expect(cohortSchema.safeParse(valid({ idFormat: "SB27-{seq}" })).success).toBe(true);
    expect(cohortSchema.safeParse(valid({ idFormat: "{year}/{cohort}/{seq:4}" })).success).toBe(true);
  });

  it("refuses characters that would survive into a printed id", () => {
    expect(issueFor({ idFormat: "SB27-{seq:3}$(rm -rf /)" })).toMatchObject({ path: "idFormat" });
    expect(issueFor({ idFormat: "../{seq}" })).toMatchObject({ path: "idFormat" });
  });

  it("requires a name long enough to print", () => {
    expect(issueFor({ name: "  " })).toMatchObject({ path: "name" });
    expect(issueFor({ name: "A" })).toMatchObject({ path: "name" });
  });

  it("trims the name so a stored cohort has no invisible edge whitespace", () => {
    const parsed = cohortSchema.parse(valid({ name: "  Cohort 3  " }));
    expect(parsed.name).toBe("Cohort 3");
  });

  it("leaves the certificate template optional", () => {
    expect(cohortSchema.safeParse(valid({ certSerialFormat: "" })).success).toBe(true);
    expect(cohortSchema.safeParse(valid({ certSerialFormat: "SOB-27-{seq:4}" })).success).toBe(true);
    expect(issueFor({ certSerialFormat: "SOB 27 {seq}" })).toMatchObject({ path: "certSerialFormat" });
  });

  it("refuses a serial template with no {seq}, which would issue one number to the whole cohort", () => {
    expect(issueFor({ certSerialFormat: "SOB-2027-CERT" })).toMatchObject({
      path: "certSerialFormat",
      message: expect.stringContaining("{seq}"),
    });
    expect(cohortSchema.safeParse(valid({ certSerialFormat: "SOB-{cohort}-{seq:3}" })).success).toBe(true);
  });

  it("refuses an unknown status", () => {
    expect(issueFor({ status: "published" })).toMatchObject({ path: "status" });
  });
});

describe("assessmentQuestionInput", () => {
  const mcq = {
    type: "mcq" as const,
    prompt: "Which gas do plants take in?",
    options: ["Oxygen", "Carbon dioxide"],
    answer: 1,
    marks: 2,
  };

  it("accepts a multiple-choice row whose correct option is inside the list", () => {
    expect(assessmentQuestionInput.safeParse(mcq).success).toBe(true);
  });

  it("refuses a correct option index outside the list — it would grade every student wrong", () => {
    const result = assessmentQuestionInput.safeParse({ ...mcq, answer: 2 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["answer"]);
  });

  it("accepts a fill-the-gap row with an accepted answer list, defaulting to case-insensitive", () => {
    const parsed = assessmentQuestionInput.parse({
      type: "fill",
      prompt: "The process by which plants make food is ______.",
      accept: ["photosynthesis"],
      marks: 2,
    });
    expect(parsed).toMatchObject({ type: "fill", caseSensitive: false });
  });

  it("refuses a gap row with no accepted answer, which nobody could ever score", () => {
    const result = assessmentQuestionInput.safeParse({
      type: "fill",
      prompt: "The process by which plants make food is ______.",
      accept: [],
      marks: 2,
    });
    expect(result.success).toBe(false);
  });

  it("refuses a row with no declared type, so old clients cannot smuggle past the union", () => {
    expect(
      assessmentQuestionInput.safeParse({
        prompt: mcq.prompt,
        options: mcq.options,
        answer: mcq.answer,
        marks: mcq.marks,
      }).success,
    ).toBe(false);
  });
});

describe("blockersOf", () => {
  const empty: CohortCounts = {
    students: 0,
    enrollments: 0,
    applications: 0,
    invitations: 0,
    sessions: 0,
    modules: 0,
    assignments: 0,
    assessments: 0,
    results: 0,
    certificates: 0,
  };

  it("says a cohort with nothing attached is safe to delete", () => {
    expect(blockersOf(empty)).toEqual([]);
  });

  it("names every collection a delete would strand", () => {
    expect(blockersOf({ ...empty, students: 12, results: 4 })).toEqual(["12 students", "4 results"]);
  });

  it("counts one application as a blocker, and says it in the singular", () => {
    expect(blockersOf({ ...empty, applications: 1 })).toEqual(["1 application"]);
  });

  it("counts an unaccepted invitation as a blocker — deleting would strand the activation link", () => {
    expect(blockersOf({ ...empty, invitations: 1 })).toEqual(["1 invitation"]);
  });

  it("keeps the two-word and -ment labels singular too", () => {
    expect(blockersOf({ ...empty, sessions: 1, enrollments: 1 })).toEqual([
      "1 enrolment",
      "1 class session",
    ]);
  });
});
