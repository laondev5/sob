# ADR 0002 — VPS hosting with Cloudflare Workers cron

- Status: accepted (owner decision, 3 Dec 2026)
- Supersedes: Vercel hosting + Vercel Cron in `docs/standards/deployment.md`

## Context

The app will run on a VPS. The owner explicitly asked for a Cloudflare cron job to drive
notifications. In-app notifications must be created server-side on a schedule, and matching
email notifications must go out through Resend.

## Decision

- The Next.js app is deployed to the VPS as a Node server (Docker image, `next start`), behind
  Caddy/Nginx with TLS.
- MongoDB runs as a single-node replica set **on the same VPS**, bound to `127.0.0.1` / the
  Docker network, with auth enabled and no public port. It is never exposed to the internet.
- Scheduling is a **Cloudflare Worker Cron Trigger** (`infra/cron-worker`) that calls
  `POST https://<app>/api/cron/tick` with `Authorization: Bearer CRON_SECRET`.
- The endpoint is a thin dispatcher. All job logic lives in `src/lib/jobs`:
  `reminders`, `emailOutbox`, `cleanup`. Every job is idempotent.
- Default cadence: every 5 minutes. Reminder offsets (3 days / 1 day / 1 hour before a class,
  assessment deadlines, check-in opening) are evaluated inside the job against programme time
  (`Africa/Lagos`), so a missed tick self-heals on the next one.
- The Worker never talks to MongoDB directly. It holds only `APP_URL` and `CRON_SECRET`.

## Guardrails

- `CRON_SECRET` is at least 32 random bytes, stored as a Worker secret and in the VPS env.
- The tick endpoint returns per-job counts; failures are isolated so one job cannot block
  another.
- Duplicate ticks are safe: notifications carry a unique `{ userId, dedupeKey }` index, and
  outbox rows are claimed with an atomic status transition.
- Cloudflare schedules use UTC; the app converts to WAT for all display and business rules.
- If the VPS is unreachable the Worker logs a failed invocation (Cloudflare dashboard) and the
  next tick retries. No user-facing request waits on cron.

## Consequences

- No platform lock-in to Vercel. Deploys are a script run from the laptop over SSH (`pnpm deploy`);
  GitHub Actions holds the same recipe but is dispatch-only, because the account cannot start a job and
  no card is being added. Nothing scheduled lives in Actions either way — that is what this Worker is for.
- Cron observability lives in Cloudflare + app logs (`cron_runs` collection), not Vercel logs.
- Backups, TLS, disk capacity and Mongo upgrades are the VPS owner's responsibility; see the
  deployment runbook (`mongodump` + R2, weekly restore check).
