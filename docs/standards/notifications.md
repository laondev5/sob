# Notifications Standard

One event can produce two deliveries: an **in-app notification** (always) and an **email**
(when the notification type is email-worthy). Both come from the same document, so users can
always find in the app what was mailed, and admins can see what happened.

## 1. Data model (`notifications`)

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | internal only |
| `userId` | string | Better Auth user id |
| `type` | enum | `class_reminder`, `assessment_reminder`, `checkin_open`, `deadline`, `application_update`, `result_published`, `announcement`, `system` |
| `title` | string | max 120, no HTML |
| `body` | string | max 400, plain text |
| `href` | string? | in-app destination |
| `dedupeKey` | string | e.g. `class:{sessionId}:1h` |
| `emailStatus` | enum | `pending` / `sent` / `skipped` / `failed` |
| `readAt` | Date? | null = unread |
| `createdAt` | Date | BSON date, UTC |

Indexes:
- unique `(userId, dedupeKey)` — makes cron retries safe
- `(userId, readAt, createdAt desc)` — bell + list queries
- `(emailStatus, createdAt)` — outbox drain

## 2. Creation path

1. A job or server action calls `notify({ userId, type, title, body, href, dedupeKey, email })`.
2. `notify` inserts with `$setOnInsert` on the unique key. On duplicate it does nothing and
   returns the existing record.
3. If `email` is true, `emailStatus` starts `pending`. The outbox job sends it through
   `src/lib/email/send.ts` (Resend + `email_log`), then marks `sent` or `failed` with attempts.
4. Immediate actions (admin decision, result published) may create the notification inside the
   request; the email still goes out through the outbox, never inline.

## 3. When we notify

| Event | In-app | Email | Offset |
|---|---|---|---|
| Live class | yes | yes | 3 days, 1 day, 1 hour before |
| Check-in opens | yes | no | at open time |
| Assessment opens / closes | yes | yes (closing) | open, 24 h before close |
| Assignment due | yes | yes | 48 h before |
| Application received / decision | yes | yes | immediately |
| Results published | yes | yes | immediately |
| Admin announcement | yes | optional | immediately |

All times computed in `Africa/Lagos`, stored UTC.

## 4. UI rules

- Topbar bell shows unread count (cap display at `9+`); polled via a Server Component refresh,
  no client timer.
- Dropdown shows the latest 8, unread dot per item, "View all" → `/portal/notifications`.
- Opening an item marks it read; "Mark all read" is a single action.
- Empty state is never a dead end: explains what will appear here and links to the calendar.
- Notifications page: paginated (20), filter Unread / All, each row links to its `href`.
- Email template: same title/body, one primary button, unsubscribe/preferences link, plain-text
  fallback. No marketing content in transactional mail.

## 5. Failure behaviour

- Email failure never deletes the in-app notification; status becomes `failed` with attempt count.
- The tick route reports `{ reminders, inserted, emailsSent, failed }`.
- After 3 failed attempts, the outbox job stops retrying and writes a `system` notification for
  admins? No — it writes to `email_log` only; the admin dashboard surfaces failures.
