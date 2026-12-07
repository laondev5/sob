# ADR 0001 — MongoDB instead of PostgreSQL

- Status: accepted (owner decision, 3 Dec 2026)
- Supersedes: the PostgreSQL/Drizzle row in the original stack table

## Context

The original plan used PostgreSQL on Neon with Drizzle. The owner wants the platform, including
all future projects on this base template, to run on MongoDB. The app will be hosted on a VPS
rather than Vercel.

## Decision

- MongoDB 7+ as a **self-hosted replica set on the same VPS** as the app (owner decision).
  No Atlas dependency; the database is bound to the Docker network / localhost only.
- Official `mongodb` Node driver, no ODM. Documents are typed with TypeScript + Zod at every
  boundary; repositories live in `src/lib/db`.
- Collections and indexes are created idempotently by `src/lib/db/indexes.ts`, invoked by
  `pnpm db:setup` and on boot in development.
- Better Auth uses `mongodbAdapter` with the same client. Auth collections (`user`, `session`,
  `account`, `verification`) are owned by Better Auth.
- Sequences (application reference, student reg ID, certificate number) use a `counters`
  collection with an atomic `findOneAndUpdate({ _id }, { $inc: { seq: 1 } })`.
- Multi-document consistency uses `client.withSession` transactions — which requires a replica
  set. Local and production both run a single-node replica set (`--replSet rs0`, initiated once).

## Consequences

- No migration files; instead, indexes are additive and versioned in code. Destructive data
  changes need a written script and backup.
- Queries must be designed around access patterns and indexed explicitly; no unbounded scans.
- JSON-shaped fields (options, rubric, before/after diffs) are natural; joins become `$lookup`
  or application-level batched reads. Prefer embedding for small, always-read child data.
- The rest of the stack (Next.js App Router, Better Auth, Resend, R2, Upstash, Cloudflare cron)
  is unchanged.

## Guardrails

- Every collection has a typed document interface and a Zod schema for its inputs.
- Timestamps are stored as BSON dates (UTC); display uses `Africa/Lagos`.
- Unique indexes back all identifiers: `applications.reference`, `students.regId`,
  `certificates.verificationNo`, `notifications {userId, dedupeKey}`.
- Never expose `_id` as a public identifier; use domain IDs (`reference`, `regId`, slugs).
