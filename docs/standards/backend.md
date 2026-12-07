# Backend & Data Standard

## 1. Mutation pattern

All writes follow one shape:

```
"use server"
export const submitApplication = actionClient
  .schema(applicationSchema)
  .action(async ({ parsedInput, ctx }) => {
    const user = await requireRole(...)           // authz (or public guard)
    await rateLimit("apply", ctx.ip)
    return withTransaction(async (session) => {
      const app = await createApplication(session, parsedInput, idempotencyKey)
      await audit(session, { actor, action: "application.submit", entity: "application", entityId: app.id })
      await enqueueNotification({ userId, type: "application_update", ... }, session)
      return { reference: app.reference }
    })
  })
```

Rules:
- zod at the boundary; server is the source of truth.
- **Idempotency:** unique `idempotency_key` on applications, attendance, exam attempts, email sends.
  On conflict, return the existing record instead of erroring.
- Transactions for multi-collection writes (admit student → create user → issue ID → queue notification).
  MongoDB transactions require a replica set.
- Emails are never sent inside the request transaction; the notification document is the outbox
  (`emailStatus: pending`) and the cron job sends it.
- Every admin mutation writes an `audit_logs` row with before/after.

## 2. Domain services (`src/lib/services`)

- `applications.ts` — submit, review, approve (creates student + user + reg ID + activation token),
  reject, duplicate detection by normalized email.
- `students.ts` — profile, status, cohort assignment.
- `modules.ts` — CRUD, reorder (fractional `position` or gap reindex), publish.
- `sessions.ts` — class scheduling, Meet provisioning, reschedule (updates Meet event + notifies).
- `attendance.ts` — check-in window logic, corrections (audited), per-class/student queries.
- `assessments.ts` — authoring, publish, start attempt, save answer, submit (server timer),
  auto-grade, publish results.
- `assignments.ts` — create, submit file, grade.
- `certificates.ts` — eligibility calc, issue, verification lookup.
- `notifications.ts` — reminder scheduling in programme TZ.
- `publications.ts` — news posts.
- `ids.ts` — student ID + application reference generation.

## 3. ID generation (no collisions)

- Application reference: `SOB-{YEAR}-{SEQ}` where SEQ comes from a `counters` document per cohort
  (`findOneAndUpdate` + `$inc`, atomic), zero-padded (4). Unique index.
- Student ID: configurable template on a cohort (`SOB/C{CohortYear}/{SEQ:3}`), counter per cohort,
  unique index on `{ cohortId, studentSeq }` and on `regId`.
- Certificate verification number: random 12-char base32 (Crockford) + checksum, unique index.
- Never generate IDs with `Math.random()` on the client.

## 4. Attendance window

- Check-in opens `ends_at - 10 minutes`, closes `ends_at + 15 minutes` (configurable).
- Server compares `now()` in programme TZ; unique `(class_session_id, student_id)` prevents repeats.
- Students must be admitted + in the cohort. Corrections require ADMIN and are audited.

## 5. Assessments

- Attempt created with `started_at`; server derives `deadline = min(started_at + duration, closes_at)`.
- Answer saves update `attempt_answers` incrementally (idempotent per question).
- Submit rejects after deadline; grades MCQ server-side; never send correct answers before publish.
- One attempt per `{ assessmentId, studentId }` via unique index.
- Results stored in `results`; "academic record" is a query, not a duplicate table.

## 6. Data model (core collections)

| Collection | Key fields |
|---|---|
| `user` / `session` / `account` / `verification` | Better Auth |
| `cohorts` | name, year, starts_at, ends_at, reg_open_at, reg_close_at, status, id_prefix, id_format |
| `applications` | id, reference, cohort_id, full_name, dob, country, city, email (normalized, unique active), phone, whatsapp, reason, qualification, status, consent_at, submitted_at, reviewed_by, decided_at, notes |
| `application_documents` | application_id, kind (olevel/photo), r2_key, mime, size, verified |
| `students` | user_id, cohort_id, reg_id, seq, status, whatsapp_group_url, admitted_at, graduated_at |
| `modules` | cohort_id, position, title, description, objectives (jsonb), facilitator_id, class_date, meet_url, status |
| `module_materials` | module_id, title, kind, r2_key, visible_to |
| `schemes_of_work` | module_id, topics (jsonb), outcomes (jsonb), materials (jsonb) |
| `class_sessions` | module_id, starts_at, ends_at, timezone, meet_url, meet_event_id, status, facilitator_id |
| `attendance` | class_session_id, student_id, checked_in_at, method, corrected_by, corrected_at |
| `assignments` | module_id, title, instructions, due_at, max_score, published |
| `assignment_submissions` | assignment_id, student_id, r2_key, submitted_at, score, feedback |
| `assessments` | cohort_id, kind (a1/a2/final), title, opens_at, closes_at, duration_min, pass_mark, published |
| `questions` | assessment_id, position, prompt, options (jsonb), correct_key, marks |
| `attempts` | assessment_id, student_id, started_at, submitted_at, score, status |
| `attempt_answers` | attempt_id, question_id, selected_key, saved_at |
| `results` | attempt_id, student_id, assessment_id, score, published_at |
| `announcements` | cohort_id, title, body, published_at, author_id |
| `posts` | slug, title, excerpt, body_mdx, cover_key, tags, status, published_at, author_id |
| `certificates` | student_id, verification_no, issued_at, pdf_key, revoked |
| `awards` | cohort_id, category, student_id, note |
| `email_templates` | key, subject, body, enabled, updated_by |
| `email_outbox` / `email_log` | template_key, to, payload, status, resend_id, attempts |
| `audit_logs` | actor_id, action, entity, entity_id, diff (jsonb), ip, created_at |
| `settings` | key, value (jsonb) |
| `jobs` | type, run_at, payload, status, attempts (cron reminders) |

Indexes: `applications { email }`, `students { regId }`, `attendance { sessionId, studentId }` unique,
`attempts { assessmentId, studentId }` unique, `notifications { userId, dedupeKey }` unique,
`posts { slug }` unique, `audit_logs { createdAt }`.

## 7. Background jobs (Cloudflare cron → VPS)

- Cloudflare Worker `*/5 * * * *` calls `POST /api/cron/tick` with `CRON_SECRET`.
- Each tick: scan class/assessment reminder offsets (3d / 1d / 1h) and check-in opening, insert
  notifications idempotently, then drain pending notification emails.
- Daily: cleanup read notifications (> 90 days) and `email_log` (> 180 days).
- All jobs idempotent; a failure in one job does not block the others; results are logged to
  `cron_runs`.
- See [notifications.md](notifications.md) and [ADR 0002](adr/0002-cloudflare-cron-vps.md).

## 8. Errors & observability

- Typed error results (`{ ok: false, code, message }`) to the client; no stack traces.
- `Sentry.captureException` with tags (feature, cohort), PII scrubbed.
- Log structured JSON: request id, actor id, action, duration. Never log form contents.

## 9. Checklist

- [ ] zod + authz on every mutation
- [ ] transaction + idempotency where needed
- [ ] audit log for admin actions
- [ ] emails via outbox
- [ ] no unbounded queries; indexes on filters/sorts
- [ ] timezone handled server-side (WAT)
- [ ] jobs idempotent + monitored
