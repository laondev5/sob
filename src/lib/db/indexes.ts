import type { Db } from "mongodb";

const collections = [
  "user",
  "session",
  "account",
  "verification",
  "cohorts",
  "students",
  "enrollments",
  "class_sessions",
  "notifications",
  "email_log",
  "cron_runs",
  "counters",
  "modules",
  "publications",
  "audit_logs",
  "settings",
  "applications",
  "uploads",
  "materials",
  "assignments",
  "submissions",
  "assessments",
  "assessment_questions",
  "exam_attempts",
  "results",
  "certificates",
  "attendance",
  "idempotency_keys",
  "invitations",
  "google_connections",
] as const;

export async function ensureIndexes(db: Db) {
  for (const name of collections) {
    const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
    if (!exists) {
      try {
        await db.createCollection(name);
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code !== 48) throw error; // NamespaceExists
      }
    }
  }

  await Promise.all([
    db.collection("notifications").createIndexes([
      { key: { userId: 1, dedupeKey: 1 }, unique: true, name: "uniq_user_dedupe" },
      { key: { userId: 1, readAt: 1, createdAt: -1 }, name: "user_read_created" },
      { key: { emailStatus: 1, createdAt: 1 }, name: "email_status_created" },
    ]),
    db.collection("class_sessions").createIndexes([
      { key: { startsAt: 1 }, name: "starts_at" },
      { key: { cohortId: 1, startsAt: 1 }, name: "cohort_starts" },
    ]),
    db.collection("enrollments").createIndexes([
      { key: { cohortId: 1, userId: 1 }, unique: true, name: "uniq_cohort_user" },
      { key: { userId: 1 }, name: "user" },
    ]),
    db.collection("students").createIndexes([
      { key: { userId: 1 }, unique: true, name: "uniq_user" },
      { key: { regId: 1 }, unique: true, name: "uniq_reg" },
      { key: { cohortId: 1, status: 1 }, name: "cohort_status" },
    ]),
    db.collection("cohorts").createIndexes([
      { key: { year: 1 }, unique: true, name: "uniq_year" },
    ]),
    db.collection("email_log").createIndexes([
      { key: { createdAt: -1 }, name: "created_desc" },
    ]),
    db.collection("cron_runs").createIndexes([
      { key: { startedAt: -1 }, name: "started_desc" },
    ]),
    db.collection("audit_logs").createIndexes([
      { key: { createdAt: -1 }, name: "created_desc" },
      { key: { entity: 1, entityId: 1 }, name: "entity" },
    ]),
    db.collection("settings").createIndexes([
      { key: { key: 1 }, unique: true, name: "uniq_key" },
    ]),
    db.collection("modules").createIndexes([
      { key: { cohortId: 1, position: 1 }, unique: true, name: "uniq_cohort_position" },
    ]),
    db.collection("publications").createIndexes([
      { key: { slug: 1 }, unique: true, name: "uniq_slug" },
      { key: { status: 1, publishedAt: -1 }, name: "status_published" },
    ]),
    // One application per address per cohort, enforced here rather than by a
    // read-then-write check that two concurrent submits can both pass.
    db.collection("applications").createIndexes([
      { key: { ref: 1 }, unique: true, name: "uniq_ref" },
      { key: { email: 1, cohortId: 1 }, unique: true, name: "uniq_email_cohort" },
      { key: { status: 1, submittedAt: -1 }, name: "status_submitted" },
      { key: { cohortId: 1, status: 1 }, name: "cohort_status" },
    ]),
    db.collection("uploads").createIndexes([
      { key: { key: 1 }, unique: true, name: "uniq_key" },
      { key: { status: 1, expiresAt: 1 }, name: "status_expires" },
      { key: { ownerType: 1, ownerId: 1 }, name: "owner" },
    ]),
    db.collection("materials").createIndexes([
      { key: { cohortId: 1, createdAt: -1 }, name: "cohort_created" },
      { key: { moduleId: 1 }, name: "module" },
    ]),
    db.collection("assignments").createIndexes([
      { key: { cohortId: 1, dueAt: 1 }, name: "cohort_due" },
      { key: { status: 1, dueAt: 1 }, name: "status_due" },
      { key: { moduleId: 1 }, name: "module" },
    ]),
    db.collection("submissions").createIndexes([
      { key: { assignmentId: 1, userId: 1 }, unique: true, name: "uniq_assignment_user" },
      { key: { userId: 1, submittedAt: -1 }, name: "user_submitted" },
      { key: { assignmentId: 1, status: 1 }, name: "assignment_status" },
    ]),
    db.collection("assessments").createIndexes([
      { key: { cohortId: 1, openAt: 1 }, name: "cohort_open" },
      { key: { status: 1, closeAt: 1 }, name: "status_close" },
    ]),
    db.collection("assessment_questions").createIndexes([
      { key: { assessmentId: 1, position: 1 }, unique: true, name: "uniq_assessment_position" },
    ]),
    db.collection("exam_attempts").createIndexes([
      { key: { assessmentId: 1, userId: 1 }, unique: true, name: "uniq_assessment_user" },
      { key: { userId: 1, startedAt: -1 }, name: "user_started" },
      { key: { assessmentId: 1, status: 1 }, name: "assessment_status" },
    ]),
    db.collection("results").createIndexes([
      { key: { cohortId: 1, userId: 1 }, unique: true, name: "uniq_cohort_user" },
      { key: { userId: 1, published: 1 }, name: "user_published" },
    ]),
    db.collection("certificates").createIndexes([
      { key: { serial: 1 }, unique: true, name: "uniq_serial" },
      { key: { verifyToken: 1 }, unique: true, name: "uniq_token" },
      { key: { cohortId: 1, userId: 1 }, unique: true, name: "uniq_cohort_user" },
    ]),
    db.collection("attendance").createIndexes([
      { key: { sessionId: 1, userId: 1 }, unique: true, name: "uniq_session_user" },
      { key: { cohortId: 1, userId: 1 }, name: "cohort_user" },
      { key: { sessionId: 1, status: 1 }, name: "session_status" },
    ]),
    // The only TTL: a spent idempotency key has no reason to outlive its window.
    db.collection("idempotency_keys").createIndexes([
      { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "ttl_expiry" },
    ]),
    db.collection("google_connections").createIndexes([
      // Re-connecting must replace a facilitator's tokens, never add a second set
      // that a later read could pick the wrong one from.
      { key: { userId: 1 }, unique: true, name: "uniq_user" },
      { key: { googleSub: 1 }, name: "google_sub" },
    ]),
    db.collection("invitations").createIndexes([
      { key: { token: 1 }, unique: true, name: "uniq_token" },
      { key: { email: 1, acceptedAt: 1 }, name: "email_open" },
      { key: { cohortId: 1 }, name: "cohort" },
    ]),
  ]);
}
