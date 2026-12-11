import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { notify } from "@/lib/notifications";
import type {
  AssessmentDoc,
  AssessmentQuestionDoc,
  ExamAnswer,
  ExamAttemptDoc,
} from "@/lib/db/types";
import type { AssessmentQuestionInput } from "@/lib/validation/academic";

const MINUTE = 60_000;

export type AssessmentListItem = {
  id: string;
  title: string;
  kind: AssessmentDoc["kind"];
  instructions: string;
  openAt: Date;
  closeAt: Date;
  /** When marks reach the student — the date every "results release" sentence must print. */
  publishResultsAt: Date;
  durationMinutes: number;
  passMark: number;
  questionCount: number;
  totalMarks: number;
  state: "unpublished" | "scheduled" | "open" | "closing" | "closed";
  attempt: {
    id: string;
    status: ExamAttemptDoc["status"];
    startedAt: Date;
    submittedAt: Date | null;
    answered: number;
    marks: number | null;
    maxMarks: number | null;
    percent: number | null;
    expiresAt: Date | null;
  } | null;
  /** Results are withheld until the facilitator's publish date, even after the paper closes. */
  resultsVisible: boolean;
};

/**
 * Everything a student can be told about the papers on their cohort. Counts and
 * totals come from the question collection; the correct options never leave it.
 */
export async function listAssessmentsForStudent(
  cohortId: ObjectId,
  userId: string,
  now = new Date(),
): Promise<AssessmentListItem[]> {
  const { assessments, questions, attempts } = await collections();
  const [papers, mine] = await Promise.all([
    assessments
      .find({ cohortId, status: { $ne: "draft" } })
      .sort({ openAt: 1 })
      .limit(20)
      .toArray(),
    attempts.find({ cohortId, userId }).toArray(),
  ]);

  const ids = papers.map((paper) => paper._id!).filter(Boolean);
  const bank = ids.length
    ? await questions.find({ assessmentId: { $in: ids } }, { projection: { assessmentId: 1, marks: 1 } }).toArray()
    : [];
  const counts = new Map<string, { questions: number; marks: number }>();
  for (const row of bank) {
    const key = String(row.assessmentId);
    const current = counts.get(key) ?? { questions: 0, marks: 0 };
    current.questions += 1;
    current.marks += row.marks;
    counts.set(key, current);
  }

  const attemptByAssessment = new Map(mine.map((row) => [String(row.assessmentId), row]));

  return papers.map((paper) => {
    const id = String(paper._id);
    const tally = counts.get(id) ?? { questions: 0, marks: 0 };
    const attempt = attemptByAssessment.get(id);
    const expiresAt = attempt
      ? new Date(attempt.startedAt.getTime() + paper.durationMinutes * MINUTE)
      : null;
    const at = now.getTime();
    const state: AssessmentListItem["state"] =
      paper.status === "closed" || paper.status === "archived" || at > paper.closeAt.getTime()
        ? "closed"
        : at < paper.openAt.getTime()
          ? "scheduled"
          : expiresAt && at > expiresAt.getTime()
            ? "closing"
            : at > paper.closeAt.getTime()
              ? "closing"
              : "open";

    return {
      id,
      title: paper.title,
      kind: paper.kind,
      instructions: paper.instructions,
      openAt: paper.openAt,
      closeAt: paper.closeAt,
      publishResultsAt: paper.publishResultsAt,
      durationMinutes: paper.durationMinutes,
      passMark: paper.passMark,
      questionCount: tally.questions,
      totalMarks: tally.marks,
      state,
      attempt: attempt
        ? {
            id: String(attempt._id),
            status: attempt.status,
            startedAt: attempt.startedAt,
            submittedAt: attempt.submittedAt ?? null,
            answered: attempt.answers.length,
            marks: attempt.marks ?? null,
            maxMarks: attempt.maxMarks ?? null,
            percent: attempt.percent ?? null,
            expiresAt,
          }
        : null,
      resultsVisible: now >= paper.publishResultsAt,
    };
  });
}

export type PaperQuestion = {
  id: string;
  position: number;
  type: "mcq" | "fill";
  prompt: string;
  /** Empty on fill-the-gap rows. */
  options: string[];
  marks: number;
};

export type PaperView = {
  assessment: AssessmentDoc;
  attempt: ExamAttemptDoc;
  questions: PaperQuestion[];
  /** Client-side countdown only; the server grades against `expiresAt`, not this. */
  expiresAt: Date;
  remainingMs: number;
};

/**
 * Opens a paper, or resumes the attempt that already exists. A reload in the
 * middle of an exam must never start a second attempt or lose the answers, and
 * the unique {assessmentId, userId} index is what guarantees that.
 */
export async function openPaper(input: {
  cohortId: ObjectId;
  userId: string;
  regId: string;
  assessmentId: string;
  ip?: string | null;
  now?: Date;
}): Promise<{ kind: "ok"; view: PaperView } | { kind: "rejected"; reason: string }> {
  if (!ObjectId.isValid(input.assessmentId)) return { kind: "rejected", reason: "no_assessment" };
  const now = input.now ?? new Date();
  const { assessments, questions, attempts } = await collections();
  const assessment = await assessments.findOne({ _id: new ObjectId(input.assessmentId), cohortId: input.cohortId });
  if (!assessment || !assessment._id) return { kind: "rejected", reason: "no_assessment" };
  if (assessment.status === "draft" || assessment.status === "archived") {
    return { kind: "rejected", reason: "unpublished" };
  }
  if (assessment.status === "closed" || now.getTime() > assessment.closeAt.getTime()) {
    return { kind: "rejected", reason: "closed" };
  }

  let attempt = await attempts.findOne({
    assessmentId: assessment._id,
    userId: input.userId,
  });

  if (!attempt) {
    if (now.getTime() < assessment.openAt.getTime()) return { kind: "rejected", reason: "not_open" };
    const bank = await questions
      .find({ assessmentId: assessment._id }, { projection: { _id: 1 } })
      .sort({ position: 1 })
      .toArray();
    const order = bank.map((row) => String(row._id));
    if (assessment.shuffle) shuffleInPlace(order, hashSeed(`${assessment._id}:${input.userId}`));
    const doc: ExamAttemptDoc = {
      assessmentId: assessment._id,
      cohortId: input.cohortId,
      userId: input.userId,
      regId: input.regId,
      startedAt: now,
      submittedAt: null,
      answers: [],
      order,
      status: "in_progress",
      idempotencyKey: `exam:${assessment._id.toHexString()}:${input.userId}`,
      ip: input.ip ?? null,
      updatedAt: now,
    };
    try {
      const { insertedId } = await attempts.insertOne(doc);
      attempt = { ...doc, _id: insertedId };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const rival = await attempts.findOne({ assessmentId: assessment._id, userId: input.userId });
      if (!rival) return { kind: "rejected", reason: "busy" };
      attempt = rival;
    }
  }

  const questions_ = await loadOrdered(assessment, attempt);
  const expiresAt = new Date(attempt.startedAt.getTime() + assessment.durationMinutes * MINUTE);
  return {
    kind: "ok",
    view: {
      assessment,
      attempt,
      questions: questions_,
      expiresAt,
      remainingMs: Math.max(0, expiresAt.getTime() - now.getTime()),
    },
  };
}

/**
 * Read the paper a student has already started without touching anything.
 * `openPaper` creates the attempt, which starts the clock; a page render must
 * never do that, or merely loading the brief would consume exam time.
 */
export async function currentPaper(input: {
  cohortId: ObjectId;
  userId: string;
  assessmentId: string;
  now?: Date;
}): Promise<{ kind: "none" } | { kind: "ok"; view: PaperView }> {
  if (!ObjectId.isValid(input.assessmentId)) return { kind: "none" };
  const now = input.now ?? new Date();
  const { assessments, attempts } = await collections();
  const [assessment, attempt] = await Promise.all([
    assessments.findOne({ _id: new ObjectId(input.assessmentId), cohortId: input.cohortId }),
    attempts.findOne({ assessmentId: new ObjectId(input.assessmentId), userId: input.userId }),
  ]);
  if (!assessment || !attempt) return { kind: "none" };

  const expiresAt = new Date(attempt.startedAt.getTime() + assessment.durationMinutes * MINUTE);
  return {
    kind: "ok",
    view: {
      assessment,
      attempt,
      questions: await loadOrdered(assessment, attempt),
      expiresAt,
      remainingMs: Math.max(0, expiresAt.getTime() - now.getTime()),
    },
  };
}

/** Questions in the attempt's own order, with the answer stripped off every row. */
async function loadOrdered(
  assessment: AssessmentDoc,
  attempt: ExamAttemptDoc,
): Promise<PaperQuestion[]> {
  if (!assessment._id) return [];
  const { questions } = await collections();
  const bank = await questions.find({ assessmentId: assessment._id }).toArray();
  const byId = new Map(bank.map((row) => [String(row._id), row]));
  const ordered = (attempt.order ?? []).map((id) => byId.get(id)).filter(Boolean) as AssessmentQuestionDoc[];
  const rest = bank.filter((row) => !attempt.order?.includes(String(row._id)));
  return [...ordered, ...rest].map((row) => ({
    id: String(row._id),
    position: row.position,
    type: row.type ?? "mcq",
    prompt: row.prompt,
    options: row.options,
    marks: row.marks,
  }));
}

/**
 * Deterministic per (assessment, student): the same person reloading the page
 * sees the same paper, and two students sitting the same paper are not handed
 * identical orderings to copy from.
 */
function hashSeed(value: string) {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function shuffleInPlace<T>(items: T[], seed: number) {
  let state = seed || 1;
  for (let i = items.length - 1; i > 0; i -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    const swap = items[i]!;
    items[i] = items[j]!;
    items[j] = swap;
  }
}

export type SaveResult =
  | { kind: "saved"; answered: number }
  | { kind: "rejected"; reason: "no_attempt" | "submitted" | "expired" | "foreign_question" };

/**
 * Autosave. Called on every answer change, so it must be cheap and safe to fire
 * twice; it never returns the paper, only how much of it is filled in.
 */
export async function saveAttemptAnswers(input: {
  attemptId: string;
  userId: string;
  answers: ExamAnswer[];
  now?: Date;
}): Promise<SaveResult> {
  if (!ObjectId.isValid(input.attemptId)) return { kind: "rejected", reason: "no_attempt" };
  const now = input.now ?? new Date();
  const { attempts, assessments } = await collections();
  const attempt = await attempts.findOne({ _id: new ObjectId(input.attemptId), userId: input.userId });
  if (!attempt) return { kind: "rejected", reason: "no_attempt" };
  if (attempt.status !== "in_progress") return { kind: "rejected", reason: "submitted" };

  const assessment = await assessments.findOne({ _id: attempt.assessmentId });
  if (!assessment) return { kind: "rejected", reason: "no_attempt" };
  if (now.getTime() > attemptDeadline(attempt, assessment)) {
    return { kind: "rejected", reason: "expired" };
  }

  const allowed = new Set(attempt.order ?? []);
  const cleaned = cleanAnswers(input.answers).filter(
    (answer) => allowed.size === 0 || allowed.has(answer.questionId),
  );

  await attempts.updateOne(
    { _id: attempt._id },
    { $set: { answers: cleaned, updatedAt: now } },
  );
  return { kind: "saved", answered: cleaned.length };
}

export function attemptDeadline(attempt: ExamAttemptDoc, assessment: AssessmentDoc) {
  return attempt.startedAt.getTime() + assessment.durationMinutes * MINUTE;
}

/**
 * A submission that races the clock — the runner fires at zero as the deadline
 * lands — must still be graded. Past this grace the payload is ignored and the
 * last autosave is what counts, so late typing cannot rewrite the paper.
 */
const LATE_SUBMIT_GRACE_MS = 2 * MINUTE;

/**
 * Whatever the client sent, keep only shapes the grader understands: an integer
 * option in range, or a non-empty gap answer, one row per question. Anything else
 * is dropped rather than stored, so a forged row cannot smuggle in a field the
 * grader reads differently.
 */
export function cleanAnswers(answers: ExamAnswer[]): ExamAnswer[] {
  const byQuestion = new Map<string, ExamAnswer>();
  for (const answer of answers) {
    if (!answer || typeof answer.questionId !== "string") continue;
    const option = answer.option;
    if (Number.isInteger(option) && option !== undefined && option >= 0 && option < 26) {
      byQuestion.set(answer.questionId, { questionId: answer.questionId, option });
      continue;
    }
    if (typeof answer.text === "string" && answer.text.trim()) {
      byQuestion.set(answer.questionId, {
        questionId: answer.questionId,
        text: answer.text.trim().slice(0, 400),
      });
    }
  }
  return [...byQuestion.values()].slice(0, 500);
}

/**
 * A gap answer is compared after folding Unicode, collapsing whitespace and
 * (unless the question is marked case-sensitive) lower-casing — so "Niger  Delta"
 * and "niger delta" both earn the mark without the facilitator listing every
 * spacing variant. Punctuation is left alone: an answer that is a formula should
 * not be guessed at.
 */
export function fillMatches(given: string, accept: string[], caseSensitive = false) {
  const fold = (value: string) => {
    const flat = value.normalize("NFKC").replace(/\s+/g, " ").trim();
    return caseSensitive ? flat : flat.toLowerCase();
  };
  const left = fold(given);
  return accept.some((answer) => fold(answer) === left);
}

export type SubmitAttemptResult =
  | { kind: "submitted"; marks: number; maxMarks: number; percent: number; auto: boolean }
  | { kind: "replay"; marks: number; maxMarks: number; percent: number }
  | { kind: "rejected"; reason: "no_attempt" | "blank" };

/**
 * Grades server-side from the question bank. The client never learns which
 * option was correct, so a submitted answer set can be replayed safely but
 * cannot be used to fish for the key.
 */
export async function submitAttempt(input: {
  attemptId: string;
  userId: string;
  answers?: ExamAnswer[];
  auto?: boolean;
  now?: Date;
}): Promise<SubmitAttemptResult> {
  if (!ObjectId.isValid(input.attemptId)) return { kind: "rejected", reason: "no_attempt" };
  const now = input.now ?? new Date();
  const { attempts, assessments, questions } = await collections();
  const attempt = await attempts.findOne({ _id: new ObjectId(input.attemptId), userId: input.userId });
  if (!attempt) return { kind: "rejected", reason: "no_attempt" };

  // A second press, or the countdown firing while the student also pressed
  // submit, must report the same mark rather than grade the paper twice.
  if (attempt.status !== "in_progress" && attempt.maxMarks) {
    return {
      kind: "replay",
      marks: attempt.marks ?? 0,
      maxMarks: attempt.maxMarks,
      percent: attempt.percent ?? 0,
    };
  }

  const assessment = await assessments.findOne({ _id: attempt.assessmentId });
  const bank = await questions.find({ assessmentId: attempt.assessmentId }).toArray();

  // The server, not the tab, owns the clock: a paper handed in long after its
  // deadline is graded from the last autosave, not from answers typed since.
  const late =
    assessment != null &&
    now.getTime() > attemptDeadline(attempt, assessment) + LATE_SUBMIT_GRACE_MS;
  const auto = Boolean(input.auto) || late;
  const chosen: ExamAnswer[] = !late && input.answers?.length
    ? cleanAnswers(input.answers)
    : attempt.answers;
  const byQuestion = new Map(chosen.map((answer) => [answer.questionId, answer]));

  let marks = 0;
  let maxMarks = 0;
  for (const question of bank) {
    maxMarks += question.marks;
    const given = byQuestion.get(String(question._id));
    if (!given) continue;
    if ((question.type ?? "mcq") === "fill") {
      if (given.text && fillMatches(given.text, question.accept ?? [], question.caseSensitive)) {
        marks += question.marks;
      }
    } else if (given.option != null && given.option === question.answer) {
      marks += question.marks;
    }
  }

  if (chosen.length === 0) return { kind: "rejected", reason: "blank" };

  const percent = maxMarks === 0 ? 0 : Math.round((marks / maxMarks) * 100);
  await attempts.updateOne(
    { _id: attempt._id },
    {
      $set: {
        answers: chosen,
        marks,
        maxMarks,
        percent,
        status: "submitted",
        submittedAt: now,
        updatedAt: now,
      },
    },
  );

  if (assessment) {
    await notify({
      userId: attempt.userId,
      type: "assessment_submitted",
      title: `${assessment.title} submitted`,
      body: auto
        ? "Time ran out and your answers were handed in automatically."
        : `Your paper is in. Marks are released on ${new Date(assessment.publishResultsAt).toDateString()}.`,
      href: "/portal/assessments",
      dedupeKey: `assessment-submitted:${attempt._id!.toHexString()}`,
    });
  }

  return { kind: "submitted", marks, maxMarks, percent, auto };
}

/** True when the clock beat the student, so the UI can warn before it fires. */
export function isExpired(attempt: ExamAttemptDoc, assessment: AssessmentDoc, now = new Date()) {
  return attempt.status === "in_progress" && now.getTime() > attemptDeadline(attempt, assessment);
}

export type AnswerReviewRow = {
  id: string;
  position: number;
  type: "mcq" | "fill";
  prompt: string;
  /** Empty on fill rows. */
  options: string[];
  /** MCQ only: the index that earns the mark. */
  correctOption: number | null;
  /** Fill only: every spelling that earns the mark. */
  accepted: string[];
  /** What the student chose (an index) or typed; `null` when left blank. */
  given: number | string | null;
  earned: number;
  marks: number;
  hint: string | null;
};

export type AttemptReview = {
  assessment: AssessmentDoc;
  rows: AnswerReviewRow[];
  marks: number;
  maxMarks: number;
};

/**
 * The paper as the student may see it once its results are released: their own
 * answer beside the correct one. Refused while the paper is still sitting or
 * before the release date, because the same questions may still be in use — the
 * publication gate on the assessment is the only thing that unlocks this.
 */
export async function reviewAttempt(input: {
  attemptId: string;
  userId: string;
  now?: Date;
}): Promise<AttemptReview | null> {
  if (!ObjectId.isValid(input.attemptId)) return null;
  const now = input.now ?? new Date();
  const { attempts, assessments, questions } = await collections();
  const attempt = await attempts.findOne({ _id: new ObjectId(input.attemptId), userId: input.userId });
  if (!attempt || attempt.status === "in_progress") return null;
  const assessment = await assessments.findOne({ _id: attempt.assessmentId });
  if (!assessment || now.getTime() < assessment.publishResultsAt.getTime()) return null;

  const bank = await questions.find({ assessmentId: attempt.assessmentId }).toArray();
  const byId = new Map(bank.map((row) => [String(row._id), row]));
  const ordered = (attempt.order ?? []).map((id) => byId.get(id)).filter(Boolean) as AssessmentQuestionDoc[];
  const rest = bank.filter((row) => !attempt.order?.includes(String(row._id)));
  const given = new Map(attempt.answers.map((answer) => [answer.questionId, answer]));

  let marks = 0;
  let maxMarks = 0;
  const rows: AnswerReviewRow[] = [...ordered, ...rest].map((question) => {
    const answer = given.get(String(question._id));
    const kind = question.type ?? "mcq";
    const earned =
      kind === "fill"
        ? answer?.text && fillMatches(answer.text, question.accept ?? [], question.caseSensitive)
          ? question.marks
          : 0
        : answer?.option != null && answer.option === question.answer
          ? question.marks
          : 0;
    marks += earned;
    maxMarks += question.marks;
    return {
      id: String(question._id),
      position: question.position,
      type: kind,
      prompt: question.prompt,
      options: question.options,
      correctOption: kind === "mcq" ? question.answer : null,
      accepted: kind === "fill" ? question.accept ?? [] : [],
      given: kind === "fill" ? answer?.text ?? null : answer?.option ?? null,
      earned,
      marks: question.marks,
      hint: question.hint ?? null,
    };
  });

  return { assessment, rows, marks, maxMarks };
}

/* ── Admin ──────────────────────────────────────────────────────────────── */

export async function listAssessments(cohortId: ObjectId | null) {
  const { assessments, questions, attempts } = await collections();
  const rows = await assessments
    .find(cohortId ? { cohortId } : {})
    .sort({ openAt: 1 })
    .limit(60)
    .toArray();
  return Promise.all(
    rows.map(async (row) => {
      const [count, submitted] = await Promise.all([
        questions.countDocuments({ assessmentId: row._id }),
        attempts.countDocuments({ assessmentId: row._id, status: { $ne: "in_progress" } }),
      ]);
      return { row, questionCount: count, submitted };
    }),
  );
}

/** The paper as staff see it, answers included. Never called from a student route. */
export async function findAssessment(id: string): Promise<AssessmentDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { assessments } = await collections();
  return assessments.findOne({ _id: new ObjectId(id) });
}

export async function questionBank(assessmentId: string): Promise<AssessmentQuestionDoc[]> {
  if (!ObjectId.isValid(assessmentId)) return [];
  const { questions } = await collections();
  return questions.find({ assessmentId: new ObjectId(assessmentId) }).sort({ position: 1 }).toArray();
}

/** One stored shape for both question kinds, so readers never branch on a union. */
export function storedQuestion(
  row: AssessmentQuestionInput,
): Omit<AssessmentQuestionDoc, "_id" | "assessmentId" | "position"> {
  if (row.type === "fill") {
    return {
      type: "fill",
      prompt: row.prompt,
      options: [],
      answer: -1,
      accept: row.accept,
      caseSensitive: row.caseSensitive,
      marks: row.marks,
      hint: row.hint ?? null,
    };
  }
  return {
    type: "mcq",
    prompt: row.prompt,
    options: row.options,
    answer: row.answer,
    marks: row.marks,
    hint: row.hint ?? null,
  };
}

export async function replaceQuestionBank(
  assessmentId: ObjectId,
  rows: Array<Omit<AssessmentQuestionDoc, "_id" | "assessmentId" | "position">>,
) {
  const { questions } = await collections();
  await questions.deleteMany({ assessmentId });
  if (rows.length > 0) {
    await questions.insertMany(
      rows.map((row, index) => ({ ...row, assessmentId, position: index + 1 })),
    );
  }
  return rows.length;
}

export async function attemptBreakdown(assessmentId: string) {
  if (!ObjectId.isValid(assessmentId)) return [];
  const { attempts } = await collections();
  return attempts
    .find({ assessmentId: new ObjectId(assessmentId) })
    .sort({ percent: -1 })
    .limit(500)
    .toArray();
}
