# Deployment & Operations

## 1. Environments

| Env | URL | DB | Storage | Email | Meet |
|---|---|---|---|---|---|
| Local | localhost:3000 | Docker Mongo replica set (compose) | R2 test bucket | Resend test mode | test calendar |
| Staging | staging.sob.pigd.org | second database on the VPS replica set | R2 test bucket | redirected inbox | test calendar |
| Production | sob.pigd.org | VPS Mongo replica set, auth on, private port | R2 prod | Resend live | prod calendar |

- The app and MongoDB both run on the VPS via Docker Compose; Caddy handles TLS.
- Mongo is bound to the internal Docker network only (`127.0.0.1` for host tooling), never public.
- Secrets live in the VPS env file (mode 600) for the app, and as Worker secrets for cron.
  Never commit `.env*`.

## 2. Required environment variables

```
MONGODB_URI
MONGODB_DB=sob
BETTER_AUTH_SECRET / BETTER_AUTH_URL
RESEND_API_KEY / MAIL_FROM / RESEND_WEBHOOK_SECRET
R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET_PRIVATE / R2_BUCKET_PUBLIC / R2_PUBLIC_URL
GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_TOKEN_KEY / GOOGLE_REDIRECT_URI (optional)
UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
CRON_SECRET
SENTRY_DSN / NEXT_PUBLIC_SENTRY_DSN / SENTRY_ORG / SENTRY_PROJECT
SENTRY_ENVIRONMENT (staging only) / SENTRY_AUTH_TOKEN (CI build only, never on the VPS)
NEXT_PUBLIC_APP_URL
PROGRAMME_TIMEZONE=Africa/Lagos
```

Worker (`infra/cron-worker`): `APP_URL` (plain var in `wrangler.jsonc`) and `CRON_SECRET`
(`wrangler secret put CRON_SECRET`).

`SENTRY_AUTH_TOKEN` uploads client source maps during `next build` and is compiled into nothing;
the running container never sees it. `NEXT_PUBLIC_SENTRY_DSN` is in the browser bundle and is
public by design — a DSN can write to one project and cannot read back.

## 3. Pipeline

- GitHub Actions → build Docker image → push to registry → SSH deploy (or Watchtower) on the
  VPS. `main` = production; tags = releases.
- CI: install → lint → typecheck → unit/integration → build → E2E against staging → audit.
- MongoDB has no migrations; run `pnpm db:setup` (idempotent indexes) on deploy. Data-changing
  scripts are reviewed and run manually after a snapshot.
- Provision Mongo once: `docker compose up -d mongo`, then `docker exec -it sob-mongo mongosh
  --eval "rs.initiate()"` and create the app user before first deploy.
- Cron: Cloudflare Worker `*/5 * * * *` calls `POST /api/cron/tick`; the route requires
  `CRON_SECRET` and runs reminder scan, email outbox and cleanup. See
  [ADR 0002](adr/0002-cloudflare-cron-vps.md).

## 4. Monitoring

- Sentry, two projects: `sob-web` (browser) and `sob-server` (server components, route handlers,
  middleware, cron). Ingest is `ingest.de.sentry.io` — **EU data residency**, which is the right
  default for a platform holding minors' PII; keep both DSNs on that region.
- PII policy lives in `src/lib/sentry-filter.ts` and is proved by `sentry-filter.test.ts`: no
  user id/email/IP, no cookies, no request/response bodies, no Mongo bound parameters, and
  certificate / OAuth / presigned-S3 tokens redacted out of URLs. Geo is derived by Sentry from
  the ingest IP and cannot be turned off from the SDK.
- Release tagging (`SENTRY_RELEASE`/`GITHUB_SHA`) and `SENTRY_ENVIRONMENT` so a staging crash is
  not filed as a production one. Client source maps upload at build; server maps stay on disk and
  symbolicate at runtime.
- Cron: `/api/cron/tick` sends check-ins for the monitor `sob-cron-tick` (schedule `*/5 * * * *`,
  `Africa/Lagos`), created from the code that runs it. The free plan allows one cron monitor, so
  check-ins are gated to `NODE_ENV === "production"`; individual job failures are reported as
  events from `runCronTick`, which swallows them otherwise.
- Uptime monitor on `/api/health` and `/`; Cloudflare Worker invocation alerts.
- Alert channels: email + Slack/WhatsApp to the maintainer; cron failure alerts.
- Log review for failed emails, Meet sync failures, auth anomalies, cron job errors.

## 5. Backups & recovery

- Nightly `mongodump` from the VPS replica set, encrypted to R2, 30-day retention.
- Disk usage alert (Mongo data + oplog) and a documented upgrade path for Mongo 7 → next LTS.
- Quarterly restore drill into a scratch database; document RTO/RPO.
- R2 versioning / object lock for public assets optional; document retention.

## 6. Launch steps

1. Point DNS `sob.pigd.org` at the VPS; Caddy issues TLS.
2. Create the Mongo database + user; run `pnpm db:setup`; seed settings/cohort (no fake students).
3. Deploy the cron Worker; `wrangler secret put CRON_SECRET`; verify one tick against staging.
4. Verify Resend domain + test all 5 emails, including a notification email.
5. Create prod Google calendar + test Meet creation; student join test.
6. Create super admin + enable 2FA; create first cohort; set registration window.
7. Run the full E2E journey against production with test records, then purge test records.
8. Hand over user guide + admin training; monitor first 48h.

## 7. Maintenance

- Weekly: review Sentry, failed emails, cron runs, backup status, dependency alerts.
- Monthly: restore test, access review, audit log spot-check, rotate `CRON_SECRET`.
- Quarterly: rotate Google service-account key and R2 tokens; penetration checklist.
