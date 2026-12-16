import { z } from "zod";

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Not a valid record id");

export const checkInSchema = z.object({ sessionId: objectId });

export const attachmentSchema = z.object({
  key: z.string().min(8).max(200),
  filename: z.string().min(1).max(180),
  mime: z.string().min(4).max(120),
  bytes: z.number().int().min(1).max(64 * 1024 * 1024),
  uploadedAt: z.coerce.date(),
});

export const submitAssignmentSchema = z.object({
  assignmentId: objectId,
  text: z.string().trim().max(20_000, "That answer is longer than 20,000 characters."),
  uploads: z.array(attachmentSchema).max(5),
  idempotencyKey: z.string().min(8).max(120),
});

export const startExamSchema = z.object({ assessmentId: objectId });

/**
 * One answer to one question. `option` on a multiple-choice row, `text` on a
 * fill-the-gap row; an empty text is refused here so a cleared field cannot be
 * mistaken for an answer. The server additionally refuses whichever field does not
 * match the question's own type.
 */
export const examAnswerSchema = z
  .object({
    questionId: objectId,
    option: z.number().int().min(0).max(25).optional(),
    text: z.string().trim().max(400).optional(),
  })
  .refine((value) => value.option != null || Boolean(value.text), {
    message: "An answer needs a chosen option or a written answer.",
    path: ["option"],
  });

export const saveExamSchema = z.object({
  attemptId: objectId,
  answers: z.array(examAnswerSchema).max(200),
});

export const submitExamSchema = z.object({
  attemptId: objectId,
  answers: z.array(examAnswerSchema).max(200).optional(),
  auto: z.boolean().optional(),
});

export const gradeSchema = z.object({
  submissionId: objectId,
  mark: z.coerce.number().min(0).max(200),
  feedback: z.string().trim().max(4000),
});

export const setAttendanceSchema = z.object({
  cohortId: objectId,
  sessionId: objectId,
  userId: z.string().min(4).max(40),
  regId: z.string().max(60).optional(),
  status: z.enum(["present", "late", "absent", "excused"]),
  note: z.string().trim().min(3, "Give a reason — this is what the audit trail shows.").max(600),
});

/**
 * A question is one of two kinds and the stored row keeps both shapes side by
 * side (`options`/`answer` on MCQ, `accept` on a gap), so nothing downstream has
 * to branch on a union of documents. The correct option may never sit outside the
 * option list — an out-of-range index grades every student wrong.
 */
export const assessmentQuestionInput = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("mcq"),
      prompt: z.string().trim().min(4).max(1200),
      options: z.array(z.string().trim().min(1).max(400)).min(2).max(8),
      answer: z.number().int().min(0),
      marks: z.number().int().min(1).max(50),
      hint: z.string().trim().max(600).optional(),
    })
    .refine((value) => value.answer < value.options.length, {
      message: "The correct option number is outside the list.",
      path: ["answer"],
    }),
  z.object({
    type: z.literal("fill"),
    prompt: z.string().trim().min(4).max(1200),
    /** Every spelling that earns the mark; the first is shown as the model answer. */
    accept: z.array(z.string().trim().min(1).max(200)).min(1).max(10),
    caseSensitive: z.boolean().default(false),
    marks: z.number().int().min(1).max(50),
    hint: z.string().trim().max(600).optional(),
  }),
]);

export type AssessmentQuestionInput = z.infer<typeof assessmentQuestionInput>;

export const assessmentSchema = z.object({
  id: z.string().optional(),
  cohortId: objectId,
  title: z.string().trim().min(4).max(140),
  kind: z.enum(["quarter_1", "quarter_2", "final"]),
  instructions: z.string().trim().min(10).max(4000),
  openAt: z.coerce.date(),
  closeAt: z.coerce.date(),
  durationMinutes: z.coerce.number().int().min(10).max(300),
  passMark: z.coerce.number().int().min(1).max(100),
  publishResultsAt: z.coerce.date(),
  shuffle: z.boolean(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]),
  questions: z.array(assessmentQuestionInput).max(200).optional(),
}).refine((value) => value.closeAt > value.openAt, {
  message: "The paper must close after it opens.",
  path: ["closeAt"],
}).refine((value) => value.publishResultsAt >= value.closeAt, {
  message: "Results cannot be released before the paper closes.",
  path: ["publishResultsAt"],
});

export const assignmentSchema = z.object({
  id: z.string().optional(),
  cohortId: objectId,
  moduleId: z.string().optional(),
  title: z.string().trim().min(4).max(140),
  brief: z.string().trim().min(20).max(8000),
  marks: z.coerce.number().int().min(1).max(200),
  openAt: z.coerce.date(),
  dueAt: z.coerce.date(),
  maxUploads: z.coerce.number().int().min(0).max(5),
  status: z.enum(["draft", "published", "closed"]),
}).refine((value) => value.dueAt > value.openAt, {
  message: "The deadline must be after the opening date.",
  path: ["dueAt"],
});

export const materialSchema = z.object({
  cohortId: objectId,
  moduleId: z.string().optional(),
  title: z.string().trim().min(3).max(140),
  kind: z.enum(["slides", "reading", "video", "scheme", "link"]),
  url: z.string().trim().url().max(2000).or(z.literal("")).optional(),
  note: z.string().trim().max(600).optional(),
  filename: z.string().max(180).optional(),
  bytes: z.number().int().min(1).max(200 * 1024 * 1024).optional(),
  uploadKey: z.string().max(200).optional(),
  published: z.boolean(),
}).refine((value) => value.kind === "link" ? Boolean(value.url) : true, {
  message: "A link material needs a URL.",
  path: ["url"],
}).refine((value) => value.kind === "link" ? true : Boolean(value.uploadKey), {
  message: "Upload the file before publishing this material.",
  path: ["uploadKey"],
});

export const moduleSchema = z.object({
  id: z.string().optional(),
  cohortId: z.string().optional(),
  /* Empty means the shared syllabus; a cohort id scopes the month to one cohort. */
  position: z.coerce.number().int().min(1).max(24),
  title: z.string().trim().min(3).max(140),
  short: z.string().trim().min(2).max(40),
  summary: z.string().trim().min(20).max(1200),
  facilitator: z.string().trim().min(3).max(120),
  icon: z.string().trim().min(2).max(40),
  topics: z.array(z.string().trim().min(2).max(160)).max(20),
  outcomes: z.array(z.string().trim().min(6).max(300)).max(12),
  teach: z.array(z.string().trim().min(2).max(200)).max(12).default([]),
  activities: z.array(z.string().trim().min(2).max(600)).max(12).default([]),
  instructorId: z.union([objectId, z.literal("")]).optional(),
  isAssessment: z.boolean(),
});

export const sessionSchema = z.object({
  id: z.string().optional(),
  cohortId: objectId,
  modulePosition: z.coerce.number().int().min(1).max(24),
  title: z.string().trim().min(3).max(140),
  facilitator: z.string().trim().min(3).max(120),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  timezone: z.string().trim().min(3).max(60),
  status: z.enum(["scheduled", "live", "completed", "cancelled"]),
  createMeet: z.boolean().optional(),
  /* Whose Gmail hosts the class. Staff may pick an instructor; an instructor may only be themselves. */
  hostUserId: objectId.optional(),
}).refine((value) => value.endsAt > value.startsAt, {
  message: "A class cannot end before it starts.",
  path: ["endsAt"],
});

export const issueCertificatesSchema = z.object({
  cohortId: objectId,
  publish: z.boolean().optional(),
});

export const revokeCertificateSchema = z.object({
  id: objectId,
  reason: z.string().trim().min(5).max(600),
});

/** The five award classes the results service can hand out, in band order. */
export const CERTIFICATE_AWARDS = ["Distinction", "Upper Credit", "Credit", "Lower Credit", "Pass"] as const;

/**
 * The face of a certificate, editable by the office. Only what is *printed* —
 * the serial and the verification token are minted once and never accepted from
 * a form, because a serial a clerk can retype is a serial that can collide.
 */
export const certificateSignatorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(80),
  signatureKey: z.string().trim().max(200).nullable(),
});

export const certificateDesignSchema = z.object({
  title: z.string().trim().min(3).max(80),
  certifies: z.string().trim().min(3).max(80),
  logoKey: z.string().trim().max(200).nullable(),
  signatories: z.array(certificateSignatorySchema).max(3),
});

/**
 * Brand marks (the certificate logo, a signature) go to the **public** bucket
 * under `brand/`: they are printed on every issued certificate and the
 * verification page is public by design, so a private key would render broken
 * for every employer holding the link. The checks are still real — the bytes
 * have to agree with the declared type.
 */
export const certificateImageSchema = z.object({
  kind: z.enum(["logo", "signature"]),
  filename: z.string().trim().min(1).max(160),
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  bytes: z.number().int().positive().max(1_500_000),
  dataUrl: z.string().min(40).max(2_200_000),
});

export const publicationSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(6).max(160),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and dashes only.").max(180),
  excerpt: z.string().trim().min(20).max(320),
  category: z.enum(["announcement", "field_notes", "facilitators", "research"]),
  author: z.string().trim().min(3).max(120),
  tags: z.array(z.string().trim().min(2).max(40)).max(8),
  seoDescription: z.string().trim().min(30).max(300),
  status: z.enum(["draft", "published"]),
  publishedAt: z.coerce.date(),
  coverKey: z.string().max(200).optional(),
  blocks: z.array(z.discriminatedUnion("type", [
    z.object({ type: z.literal("p"), text: z.string().trim().min(1).max(6000) }),
    z.object({ type: z.literal("h2"), text: z.string().trim().min(2).max(200) }),
    z.object({ type: z.literal("quote"), text: z.string().trim().min(2).max(1200) }),
  ])).min(1).max(120),
});

export const settingsSchema = z.object({
  name: z.string().trim().min(3).max(120),
  timezone: z.string().trim().min(3).max(60),
  contactEmail: z.string().trim().email().max(160),
  checkInOpenMinutes: z.coerce.number().int().min(0).max(120),
  checkInCloseMinutes: z.coerce.number().int().min(0).max(240),
});

export const COHORT_STATUSES = ["draft", "open", "active", "completed"] as const;

/** `2027-02-01` — a Lagos calendar day, which is what `<input type="date">` emits. */
const LAGOS_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** `2027-01-15T23:59` — a Lagos wall-clock time, which a deadline needs and a start date does not. */
const LAGOS_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Correcting the face of an issued certificate. The serial is not in here on purpose. */
export const certificateEditSchema = z.object({
  id: objectId,
  holderName: z.string().trim().min(2).max(120),
  programme: z.string().trim().min(3).max(160),
  award: z.enum(CERTIFICATE_AWARDS).or(z.literal("")),
  issuedAt: z.string().trim().regex(LAGOS_DAY, "Pick the issue date as a calendar day."),
});

/**
 * The contract for `/admin/cohorts`. Dates are **Lagos calendar strings**, not ISO
 * instants, because the whole programme reads them that way: `startsAt` is printed as
 * "runs from 1 February", and a UTC midnight would render as 31 January here. The
 * action converts with `lagosInstant()` and refuses an unparseable stamp.
 *
 * `regCloseAt` carries a clock on purpose. A bare day is a genuine ambiguity for a
 * deadline — `scripts/bootstrap-cohort.ts` has to print a warning about it because the
 * command line cannot force a time, and "applications close on the 15th" meant the
 * *start* of the 15th. The form therefore cannot submit a dateless deadline at all.
 *
 * `status` is validated but the gate on going `open` is in the action: it needs the
 * stored row to know whether this is a change or a no-op, which the schema cannot see.
 */
export const cohortSchema = z
  .object({
    id: objectId.optional(),
    name: z
      .string()
      .trim()
      .min(2, "A cohort needs a name of at least two characters — applicants see it on the form.")
      .max(80, "Cohort names are capped at 80 characters so they survive the mobile card layout."),
    year: z.coerce
      .number()
      .int("The academic year is a whole number, e.g. 2027.")
      .min(2020, "That year looks too early. The programme runs from 2020.")
      .max(2100, "That year looks like a typo."),
    startsAt: z.string().regex(LAGOS_DAY, "Pick the day the cohort begins, e.g. 2027-02-01."),
    endsAt: z.string().regex(LAGOS_DAY, "Pick the day the cohort ends, e.g. 2027-10-31."),
    regOpenAt: z.string().regex(LAGOS_DAY, "Pick the day applications open."),
    regCloseAt: z
      .string()
      .regex(
        LAGOS_STAMP,
        "Applications close at a time, not a day. Give both, e.g. 2027-01-15T23:59 — a deadline printed without a clock is argued about later.",
      ),
    status: z.enum(COHORT_STATUSES),
    idFormat: z
      .string()
      .trim()
      .min(4, "A registration id template cannot be shorter than this.")
      .max(60, "Registration id templates are capped at 60 characters.")
      .regex(
        /^[A-Za-z0-9{][A-Za-z0-9{}_/:\-.]*$/,
        "Use letters, numbers, / - _ . : and tokens like {cohort} or {seq:3}.",
      )
      .refine(
        (value) => /\{seq(?::\d{1,2})?\}/.test(value),
        "The template needs a {seq} token, or two students in this cohort get the same registration number.",
      ),
    /* Empty means "derive it from the year", which is why both checks below tolerate it.
       A serial template without {seq} is worse than a typo: the first certificate is
       issued, `uniq_serial` then refuses every graduate after it, and the cohort stalls
       partway through a graduation ceremony. */
    certSerialFormat: z
      .string()
      .trim()
      .max(60, "Certificate serial templates are capped at 60 characters.")
      .refine(
        (value) => value === "" || /^[A-Za-z0-9{][A-Za-z0-9{}_/:\-.]*$/.test(value),
        "Use letters, numbers, / - _ . : and tokens like {cohort} or {seq:4}.",
      )
      .refine(
        (value) => value === "" || /\{seq(?::\d{1,2})?\}/.test(value),
        "The template needs a {seq} token, or two graduates share one certificate number and the second is refused.",
      )
      .optional(),
  })
  .superRefine((value, ctx) => {
    /* Lagos wall-clock, because these strings are Lagos days. The regex already proved the
       shape, so the remaining lie a date can tell is one that does not exist: V8 rolls
       31 February over to 3 March rather than refusing it, so the day is read back. */
    const at = (key: "startsAt" | "endsAt" | "regOpenAt" | "regCloseAt") => {
      const raw = value[key];
      const date = new Date(raw.length === 10 ? `${raw}T00:00:00+01:00` : `${raw}+01:00`);
      if (Number.isNaN(date.getTime())) return date;
      /* Read the day back off the instant. A stamped value keeps its own clock, so only
         the date half is compared. */
      const lagos = new Date(date.getTime() + 3_600_000).toISOString().slice(0, 10);
      if (lagos !== raw.slice(0, 10)) {
        ctx.addIssue({ code: "custom", path: [key], message: `${raw} is not a real date.` });
        return null;
      }
      return date;
    };
    const starts = at("startsAt");
    const ends = at("endsAt");
    const opens = at("regOpenAt");
    const closes = at("regCloseAt");

    if (starts && ends && ends.getTime() <= starts.getTime()) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "A cohort cannot end on or before the day it starts." });
    }
    if (opens && closes && closes.getTime() <= opens.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["regCloseAt"],
        message: "Applications cannot close at or before the moment they open.",
      });
    }
    // The year is read off the string, not off a Date: `getFullYear()` answers in the
    // server's zone, and 2027-01-01T00:00+01:00 is still 2026-12-31 west of Greenwich.
    const startYear = value.startsAt.slice(0, 4);
    const endYear = value.endsAt.slice(0, 4);
    if (Number(startYear) !== value.year && Number(endYear) !== value.year) {
      ctx.addIssue({
        code: "custom",
        path: ["year"],
        message: `Neither ${value.startsAt} nor ${value.endsAt} falls in ${value.year}, so the year will disagree with every date the portal prints.`,
      });
    }
  });

export type CohortInput = z.infer<typeof cohortSchema>;
