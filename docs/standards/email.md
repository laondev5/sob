# Email Standard (Resend + React Email)

## 1. Setup

- Resend account with the verified domain `schoolofbiodiversity.pigds.org`. SPF, DKIM and both SPF
  CNAMEs are published in the Namecheap **BasicDNS** zone for `pigds.org`.
  `MAIL_FROM="PIGD School of Biodiversity <noreply@schoolofbiodiversity.pigds.org>"`.
  Never send from or point a mailto at `pigd.org` (no "s") — that domain is parked and owned by
  somebody else. The address applicants write to is `CONTACT_EMAIL`, not `MAIL_FROM`.
- Templates are React Email components in `src/emails/`, rendered server-side.
- Templates are **editable by admins**: store subject + body blocks (or MDX with limited components)
  in `email_templates`; code templates remain the fallback and design source.
- Every send goes through `lib/email/send.ts`: renders, logs to `email_log`, retries with backoff,
  never throws into the user request. Sends are queued via `email_outbox`.

## 2. Transactional emails (required)

| Key | Trigger | Contains |
|---|---|---|
| `application_received` | on submit (immediate) | confirmation, reference, review note, decision ETA |
| `admission_confirmed` | admin approves | congrats, reg ID, portal link, activation link, WhatsApp group link, start date |
| `application_unsuccessful` | admin rejects | polite outcome, thanks, contact |
| `class_reminder_3d/1d/1h` | cron before class | module, date/time WAT, Meet link, "add to calendar" |
| `assessment_reminder` | cron before assessment | window, duration, rules, link |
| `assignment_reminder` | cron | assignment, due date, link |
| `schedule_changed` | reschedule | old → new time, Meet link, apology |
| `password_reset` / `activation` | auth flows | single-use link, expiry |
| `certificate_issued` | graduation | certificate link, verification number |

## 3. Design & content rules

- One clear action per email; logo header, cream background, forest text, gold CTA.
- Plain-text alternative generated automatically. Subject ≤ 60 chars.
- Include reference/reg ID in the footer for support. Never include sensitive data in subject lines.
- Mobile-first, tested in Gmail/Outlook/Apple Mail (screenshot check).
- Programme timezone (WAT) shown explicitly in every time reference.
- Unsubscribe/preferences only where lawful (transactional emails are not marketing).

## 4. Reliability

- Outbox pattern: DB row → worker sends → update status from Resend webhook (`delivered`, `bounced`,
  `complained`, `opened` optional).
- Retry 3× with exponential backoff; mark failed after; surface in admin "Email log" with resend action.
- Deduplicate: unique `(template_key, entity_id, recipient, run_date)` so cron never double-sends.
- Volume: expected applicant/student counts are small; use Resend batch API for announcements.
- Test mode: `RESEND_TEST_EMAIL` redirect in non-production; never email real users from preview.

## 5. Reminder schedule

- Classes: 3 days, 1 day, 1 hour before `starts_at` (programme TZ).
- Assessments: 3 days and 1 day before `opens_at`.
- Assignments: on publish and 24h before `due_at`.
- All computed by cron from `class_sessions` / `assessments` / `assignments`, not stored hard-coded.

## 6. Admin controls

- Template editor with variable palette (`{{student_name}}`, `{{reg_id}}`, `{{meet_link}}`, …),
  live preview, "send test to myself", enable/disable, reset to default.
- Email log with filters (template, status, date) and resend.
- Manual announcement send to a cohort or subset, with confirmation + preview.
