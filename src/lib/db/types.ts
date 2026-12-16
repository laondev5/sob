import type { ObjectId } from "mongodb";

export type Role = "student" | "instructor" | "admin" | "reviewer" | "super_admin";

export const STAFF_ROLES: Role[] = ["admin", "reviewer", "super_admin"];

/**
 * Everyone who may take a class and manage their own courses: instructors for
 * their assigned months, and staff for any month — including as themselves.
 */
export const TEACHING_ROLES: Role[] = ["instructor", ...STAFF_ROLES];

export interface UserDoc {
  _id?: ObjectId;
  id?: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  role?: Role | null;
  /** Set when the office issues a temporary password; cleared once the owner changes it. */
  mustChangePassword?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CohortDoc {
  _id?: ObjectId;
  name: string;
  year: number;
  startsAt: Date;
  endsAt: Date;
  regOpenAt: Date;
  regCloseAt: Date;
  status: "draft" | "open" | "active" | "completed";
  /** Template for a student registration id, e.g. `SOB/{cohort}/{seq:3}`. */
  idFormat: string;
  /** Template for a certificate serial printed on the award and typed into /verify. */
  certSerialFormat?: string;
  /**
   * Archived cohorts keep every record but disappear from /apply, the operational
   * pickers and the active list. Status is left untouched so restoring puts the
   * cohort back exactly as it was — this is the reversible alternative to deleting
   * a cohort that has history.
   */
  archivedAt?: Date | null;
  createdAt: Date;
}

export interface StudentDoc {
  _id?: ObjectId;
  userId: string;
  /**
   * `null` when the student was kept while their cohort was deleted. They keep
   * their account, registration number and marks, appear as "Unassigned" on the
   * roster, and can be placed on another cohort — which mints a new number from
   * that cohort's template.
   */
  cohortId: ObjectId | null;
  regId: string;
  fullName: string;
  email: string;
  status: "active" | "graduated" | "withdrawn" | "suspended";
  admittedAt: Date;
}

export interface EnrollmentDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  userId: string;
  name: string;
  email: string;
  status: "active" | "removed";
  createdAt: Date;
}

export interface ClassSessionDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  modulePosition: number;
  title: string;
  facilitator: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  meetUrl: string;
  meetEventId?: string;
  /**
   * Google's conference id for the space behind `meetUrl`. Keeping it means a
   * reschedule patches the same room instead of asking Google for a second one
   * that students would never be told about.
   */
  meetConferenceId?: string;
  /** Set when the link came from the Calendar API rather than a pasted URL. */
  meetProvisionedAt?: Date;
  /**
   * Whose Google account the Meet space was created on. A class is hosted by a
   * person, not by the school, so the link belongs to whoever's Gmail made it —
   * this is what tells us whose connection to use when the event is updated.
   */
  hostUserId?: string;
  status: "scheduled" | "live" | "completed" | "cancelled";
  createdAt: Date;
  /** Written by every admin edit; absent on rows seeded before the timetable existed. */
  updatedAt?: Date;
}

/**
 * A facilitator's own Google account, connected so their classes can be hosted on
 * their own Meet. The tokens are sealed with AES-256-GCM before they reach this
 * document (`src/lib/google/crypto.ts`), so a database dump hands over nothing a
 * thief can use without the app's `GOOGLE_TOKEN_KEY`.
 */
export interface GoogleConnectionDoc {
  _id?: ObjectId;
  /** One connection per staff user — re-connecting replaces the same row. */
  userId: string;
  googleEmail: string;
  /** Google's stable subject id. An email address can change hands; this cannot. */
  googleSub: string;
  /** `v1:<iv>:<tag>:<cipher>`, base64url. Never a plain token. */
  sealed: string;
  scopes: string[];
  /** The sealed access token's expiry, kept in the clear so a refresh can be scheduled. */
  expiresAt: Date;
  connectedAt: Date;
  updatedAt: Date;
  /**
   * Set when Google refuses the refresh token (revoked, password changed, policy).
   * The person has to consent again; nothing we do can fix it from the server.
   */
  needsAttention: string | null;
  eventsCreated: number;
}

export type NotificationType =
  | "class_reminder"
  | "class_change"
  | "assessment_reminder"
  | "assessment_open"
  | "assessment_submitted"
  | "assignment_published"
  | "assignment_deadline"
  | "assignment_graded"
  | "checkin_open"
  | "deadline"
  | "application_received"
  | "application_update"
  | "admission"
  | "result_published"
  | "certificate_issued"
  | "material_published"
  | "announcement"
  | "system";

export type EmailStatus = "pending" | "sending" | "sent" | "skipped" | "failed";

export interface NotificationDoc {
  _id?: ObjectId;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  dedupeKey: string;
  emailStatus: EmailStatus;
  /** Cached at creation time so the outbox never needs a join and still sends after the profile changes. */
  emailTo?: string | null;
  emailError?: string | null;
  emailClaimedAt?: Date | null;
  readAt: Date | null;
  emailAttempts: number;
  emailSentAt?: Date | null;
  createdAt: Date;
}

export interface EmailLogDoc {
  _id?: ObjectId;
  to: string;
  subject: string;
  template: string;
  status: "sent" | "failed" | "skipped";
  providerId?: string | null;
  error?: string | null;
  userId?: string;
  payload?: Record<string, unknown>;
  createdAt: Date;
}

export interface CronRunDoc {
  _id?: ObjectId;
  source: string;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  results: Record<string, unknown>;
  ok: boolean;
}

export interface CounterDoc {
  _id: string;
  seq: number;
}

/** One month of the curriculum. `cohortId: null` means the shared programme syllabus. */
export interface ModuleDoc {
  _id?: ObjectId;
  cohortId: ObjectId | null;
  position: number;
  title: string;
  short: string;
  summary: string;
  facilitator: string;
  icon: string;
  topics: string[];
  outcomes: string[];
  /** Facilitator guide: what the session teaches, and the applied activity learners do. */
  teach?: string[];
  activities?: string[];
  /** The instructor account that owns this month; null/absent means unassigned. */
  instructorId?: string | null;
  isAssessment: boolean;
  createdAt: Date;
}

export type PublicationBlock =
  | { type: "p"; text: string }
  | { type: "h2"; text: string }
  | { type: "quote"; text: string };

export interface PublicationDoc {
  _id?: ObjectId;
  slug: string;
  title: string;
  excerpt: string;
  category: "announcement" | "field_notes" | "facilitators" | "research";
  coverImage?: string | null;
  coverAlt?: string | null;
  author: string;
  body: PublicationBlock[];
  tags: string[];
  status: "draft" | "published";
  publishedAt: Date;
  seoDescription: string;
  createdAt: Date;
  updatedAt: Date;
}

/* ── Admissions ─────────────────────────────────────────────────────────── */

/**
 * A file held in the private R2 bucket. The object key is generated server-side
 * and never taken from the client, so a submitted path cannot escape its prefix.
 * `confirmed` means a record points at it; anything still `pending` past
 * `expiresAt` is swept by the cron job so abandoned uploads do not accumulate.
 */
export interface UploadDoc {
  _id?: ObjectId;
  key: string;
  ownerType: "application" | "submission" | "avatar" | "material" | "publication" | "certificate";
  ownerId?: string | null;
  uploadedBy: string;
  filename: string;
  mime: string;
  bytes: number;
  sha256: string;
  status: "pending" | "confirmed" | "swept";
  expiresAt: Date;
  createdAt: Date;
}

export interface ApplicationAttachment {
  key: string;
  filename: string;
  mime: string;
  bytes: number;
  uploadedAt: Date;
}

export type ApplicationStatus =
  | "submitted"
  | "under_review"
  | "shortlisted"
  | "admitted"
  | "rejected"
  | "waitlisted";

export const APPLICATION_DECISIONS: ApplicationStatus[] = [
  "admitted",
  "rejected",
  "waitlisted",
];

export interface ApplicationDoc {
  _id?: ObjectId;
  /** Shown to the applicant and used to track the submission, e.g. `SOB/C2027/014`. */
  ref: string;
  cohortId: ObjectId;
  fullName: string;
  /** Stored lower-cased because it is the duplicate key and the lookup column. */
  email: string;
  phone: string;
  whatsapp?: string | null;
  country: string;
  city: string;
  dob: Date;
  qualification: string;
  reason: string;
  olevel: ApplicationAttachment;
  photo: ApplicationAttachment;
  consent: true;
  status: ApplicationStatus;
  reviewNotes?: string | null;
  reviewerId?: string | null;
  reviewedAt?: Date | null;
  decisionNote?: string | null;
  decidedBy?: string | null;
  decidedAt?: Date | null;
  /** Set when admitted so the application and the student record point at each other. */
  studentUserId?: string | null;
  /** Minted at admission, before the applicant has activated an account. */
  regId?: string | null;
  submittedAt: Date;
  updatedAt: Date;
}

/* ── Academic delivery ──────────────────────────────────────────────────── */

/** Reading list, slides, scheme of work — either an external URL or a private upload. */
export interface MaterialDoc {
  _id?: ObjectId;
  cohortId: ObjectId | null;
  moduleId: ObjectId | null;
  title: string;
  kind: "slides" | "reading" | "video" | "scheme" | "link";
  url?: string | null;
  uploadKey?: string | null;
  filename?: string | null;
  bytes?: number | null;
  note?: string | null;
  uploadedBy: string;
  published: boolean;
  createdAt: Date;
}

export interface AssignmentDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  moduleId: ObjectId | null;
  title: string;
  brief: string;
  marks: number;
  openAt: Date;
  dueAt: Date;
  maxUploads: number;
  status: "draft" | "published" | "closed";
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type SubmissionStatus = "submitted" | "late" | "graded" | "returned";

export interface SubmissionDoc {
  _id?: ObjectId;
  assignmentId: ObjectId;
  cohortId: ObjectId;
  userId: string;
  regId: string;
  text: string;
  uploads: ApplicationAttachment[];
  status: SubmissionStatus;
  wordCount: number;
  /** Retries of the same submit must not create a second record. */
  idempotencyKey: string;
  submittedAt: Date;
  mark?: number | null;
  feedback?: string | null;
  gradedBy?: string | null;
  gradedAt?: Date | null;
  updatedAt: Date;
}

export interface AssessmentDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  title: string;
  kind: "quarter_1" | "quarter_2" | "final";
  instructions: string;
  openAt: Date;
  closeAt: Date;
  durationMinutes: number;
  /** Percentage at which a student passes this paper. */
  passMark: number;
  /** Results stay hidden from students until this moment. */
  publishResultsAt: Date;
  shuffle: boolean;
  status: "draft" | "scheduled" | "open" | "closed" | "archived";
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionKind = "mcq" | "fill";

/**
 * Kept in its own collection because the correct option must never leave the
 * server while an assessment is open. Student queries cannot reach it at all.
 */
export interface AssessmentQuestionDoc {
  _id?: ObjectId;
  assessmentId: ObjectId;
  position: number;
  /** Absent on rows written before fill-the-gap questions existed — read as `mcq`. */
  type?: QuestionKind;
  prompt: string;
  /** Empty on `fill` rows. */
  options: string[];
  /** Correct option index on `mcq` rows; `-1` is stored on `fill` rows and never read. */
  answer: number;
  /** `fill` rows only: every spelling that earns the mark, compared after normalising. */
  accept?: string[];
  /** `fill` rows only: when true, the comparison keeps its case. Defaults to false. */
  caseSensitive?: boolean;
  marks: number;
  hint?: string | null;
}

/** One answer to one question: `option` on a multiple-choice row, `text` on a gap. */
export interface ExamAnswer {
  questionId: string;
  option?: number;
  text?: string;
}

export interface ExamAttemptDoc {
  _id?: ObjectId;
  assessmentId: ObjectId;
  cohortId: ObjectId;
  userId: string;
  regId: string;
  startedAt: Date;
  submittedAt?: Date | null;
  answers: ExamAnswer[];
  /**
   * Question ids in the order this attempt sees them. A shuffle that is
   * re-rolled on every render would make a student answer question 4 twice, so
   * the order is fixed when the attempt starts and stored here.
   */
  order?: string[];
  marks?: number | null;
  maxMarks?: number | null;
  percent?: number | null;
  status: "in_progress" | "submitted" | "graded";
  /** Resume-safe: reloading the page restores the same attempt, never a new one. */
  idempotencyKey: string;
  ip?: string | null;
  updatedAt: Date;
}

export interface ResultDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  userId: string;
  regId: string;
  firstAssessment?: number | null;
  secondAssessment?: number | null;
  finalExam?: number | null;
  assignmentAverage?: number | null;
  attendancePercent?: number | null;
  overall: number;
  grade: string;
  passed: boolean;
  certificateEligible: boolean;
  /** Only released students may read a published row. */
  published: boolean;
  publishedAt?: Date | null;
  computedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CertificateDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  userId: string;
  regId: string;
  holderName: string;
  programme: string;
  /** The string printed on the certificate and typed into `/verify`. */
  serial: string;
  /** Opaque random token behind the public verification URL. */
  verifyToken: string;
  award?: string | null;
  issuedAt: Date;
  issuedBy: string;
  status: "issued" | "revoked";
  revokedAt?: Date | null;
  revokedReason?: string | null;
}

/**
 * A single-use activation link sent with the admission email. The account is not
 * created at admission: the applicant picks their own password when they redeem
 * this, so no credential ever travels through email.
 */
export interface InvitationDoc {
  _id?: ObjectId;
  token: string;
  email: string;
  name: string;
  cohortId: ObjectId;
  regId: string;
  applicationId: ObjectId | null;
  invitedBy: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
}

/** One student's attendance of one live class. `sessionId` is a `class_sessions._id`. */
export interface AttendanceDoc {
  _id?: ObjectId;
  cohortId: ObjectId;
  sessionId: ObjectId;
  userId: string;
  regId: string;
  status: "present" | "late" | "absent" | "excused";
  checkInAt?: Date | null;
  method: "self" | "admin";
  /** Why an admin changed the record — required by the audit rule. */
  note?: string | null;
  updatedBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditDoc {
  _id?: ObjectId;
  actorId: string;
  actorEmail: string;
  actorRole: Role;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: Date;
}

/**
 * A mutation that a client may retry carries one of these. The document is
 * written first with `in_progress`; a second request with the same key reads the
 * stored result instead of performing the work twice.
 */
export interface IdempotencyDoc {
  _id: string;
  scope: string;
  userId: string;
  state: "in_progress" | "completed";
  result?: unknown;
  expiresAt: Date;
  createdAt: Date;
}
