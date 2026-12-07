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

export const examAnswerSchema = z.object({
  questionId: objectId,
  option: z.number().int().min(0).max(25),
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

export const assessmentQuestionInput = z.object({
  prompt: z.string().trim().min(4).max(1200),
  options: z.array(z.string().trim().min(1).max(400)).min(2).max(8),
  answer: z.number().int().min(0),
  marks: z.number().int().min(1).max(50),
  hint: z.string().trim().max(600).optional(),
});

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
  position: z.coerce.number().int().min(1).max(24),
  title: z.string().trim().min(3).max(140),
  short: z.string().trim().min(2).max(40),
  summary: z.string().trim().min(20).max(1200),
  facilitator: z.string().trim().min(3).max(120),
  icon: z.string().trim().min(2).max(40),
  topics: z.array(z.string().trim().min(2).max(160)).max(20),
  outcomes: z.array(z.string().trim().min(6).max(300)).max(12),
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

export const cohortSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(80),
  year: z.coerce.number().int().min(2020).max(2100),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  regOpenAt: z.coerce.date(),
  regCloseAt: z.coerce.date(),
  status: z.enum(["draft", "open", "active", "completed"]),
  idFormat: z.string().trim().min(4).max(60),
  certSerialFormat: z.string().trim().min(4).max(60).optional(),
});
