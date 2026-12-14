/**
 * The draft shape for an assessment paper, in the strings a form actually needs.
 *
 * These mappers used to live in `assessment-sheet.tsx`, which is a client module —
 * so a Server Component calling them hit Next's "Attempted to call seedFromAssessment()
 * from the server but it is on the client" guard. Plain data conversion belongs on
 * both sides of the boundary, which is what this file is for.
 *
 * Nothing here may import the database: `db/types` is imported as a type only.
 */
import type { AssessmentDoc, AssessmentQuestionDoc } from "@/lib/db/types";

/** One editable row of the question bank, as the editor holds it. */
export type BankRow = {
  /** Absent on rows written before fill-the-gap existed — read as `mcq`. */
  type: "mcq" | "fill";
  prompt: string;
  options: string[];
  answer: number;
  /** Fill rows: every spelling that earns the mark. */
  accept: string[];
  caseSensitive: boolean;
  marks: number;
  hint: string;
};

/**
 * Lives here rather than beside the editor component: the paper page is a Server
 * Component and calling a function exported from a `"use client"` module throws
 * "Attempted to call rowsFromDocs() from the server" — proved by a 500 on
 * `/admin/assessments/[id]`.
 */
export function rowsFromDocs(docs: AssessmentQuestionDoc[]): BankRow[] {
  return docs.map((doc) => ({
    type: doc.type ?? "mcq",
    prompt: doc.prompt,
    options: doc.options,
    answer: doc.answer,
    accept: doc.accept ?? [],
    caseSensitive: doc.caseSensitive ?? false,
    marks: doc.marks,
    hint: doc.hint ?? "",
  }));
}

export type AssessmentSeed = {
  id?: string;
  cohortId: string;
  title: string;
  kind: AssessmentDoc["kind"];
  instructions: string;
  openAt: string;
  closeAt: string;
  durationMinutes: number;
  passMark: number;
  publishResultsAt: string;
  shuffle: boolean;
  status: AssessmentDoc["status"];
};

/** A Date → the `YYYY-MM-DDTHH:mm` a datetime-local input needs, in UTC+1. */
export function toLocalInput(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}:${pick("minute")}`;
}

export function seedFromAssessment(row: AssessmentDoc): AssessmentSeed {
  return {
    id: String(row._id),
    cohortId: String(row.cohortId),
    title: row.title,
    kind: row.kind,
    instructions: row.instructions,
    openAt: toLocalInput(row.openAt),
    closeAt: toLocalInput(row.closeAt),
    durationMinutes: row.durationMinutes,
    passMark: row.passMark,
    publishResultsAt: toLocalInput(row.publishResultsAt),
    shuffle: row.shuffle,
    status: row.status,
  };
}

export function emptySeed(cohortId: string): AssessmentSeed {
  const now = new Date();
  const open = new Date(now.getTime() + 7 * 86_400_000);
  const close = new Date(open.getTime() + 7 * 86_400_000);
  return {
    cohortId,
    title: "",
    kind: "quarter_1",
    instructions: "",
    openAt: toLocalInput(open),
    closeAt: toLocalInput(close),
    durationMinutes: 60,
    passMark: 45,
    publishResultsAt: toLocalInput(new Date(close.getTime() + 14 * 86_400_000)),
    shuffle: true,
    status: "draft",
  };
}
