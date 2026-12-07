import type { Collection } from "mongodb";
import { getDb } from "./client";
import type {
  ApplicationDoc,
  AssessmentDoc,
  AssessmentQuestionDoc,
  AssignmentDoc,
  AttendanceDoc,
  AuditDoc,
  CertificateDoc,
  ClassSessionDoc,
  CohortDoc,
  CounterDoc,
  CronRunDoc,
  EmailLogDoc,
  EnrollmentDoc,
  ExamAttemptDoc,
  GoogleConnectionDoc,
  IdempotencyDoc,
  InvitationDoc,
  MaterialDoc,
  ModuleDoc,
  NotificationDoc,
  PublicationDoc,
  ResultDoc,
  StudentDoc,
  SubmissionDoc,
  UploadDoc,
  UserDoc,
} from "./types";

type SettingDoc = { key: string; value: unknown; updatedAt: Date };

export async function collections() {
  const db = await getDb();
  return {
    users: db.collection<UserDoc>("user"),
    cohorts: db.collection<CohortDoc>("cohorts"),
    students: db.collection<StudentDoc>("students"),
    enrollments: db.collection<EnrollmentDoc>("enrollments"),
    sessions: db.collection<ClassSessionDoc>("class_sessions"),
    notifications: db.collection<NotificationDoc>("notifications"),
    emailLog: db.collection<EmailLogDoc>("email_log"),
    cronRuns: db.collection<CronRunDoc>("cron_runs"),
    counters: db.collection<CounterDoc>("counters"),
    modules: db.collection<ModuleDoc>("modules"),
    publications: db.collection<PublicationDoc>("publications"),
    audit: db.collection<AuditDoc>("audit_logs"),
    settings: db.collection<SettingDoc>("settings"),
    applications: db.collection<ApplicationDoc>("applications"),
    uploads: db.collection<UploadDoc>("uploads"),
    materials: db.collection<MaterialDoc>("materials"),
    assignments: db.collection<AssignmentDoc>("assignments"),
    submissions: db.collection<SubmissionDoc>("submissions"),
    assessments: db.collection<AssessmentDoc>("assessments"),
    questions: db.collection<AssessmentQuestionDoc>("assessment_questions"),
    attempts: db.collection<ExamAttemptDoc>("exam_attempts"),
    results: db.collection<ResultDoc>("results"),
    certificates: db.collection<CertificateDoc>("certificates"),
    attendance: db.collection<AttendanceDoc>("attendance"),
    idempotency: db.collection<IdempotencyDoc>("idempotency_keys"),
    invitations: db.collection<InvitationDoc>("invitations"),
    googleConnections: db.collection<GoogleConnectionDoc>("google_connections"),
  };
}

export type Collections = Awaited<ReturnType<typeof collections>>;
export type { Collection };
