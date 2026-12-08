# Deployment & Operations

## 1. Environments

| Env | URL | DB | Storage | Email | Meet |
|---|---|---|---|---|---|
| Local | localhost:3117 | Docker Mongo replica set (compose) | R2 test bucket | Resend test mode | test calendar |
| Production | schoolofbiodiversity.pigds.org | VPS Mongo replica set, auth on, loopback only | R2 prod | Resend live | the facilitator's own Gmail |

There is no staging box. The VPS is the only deployment target, and the pipeline below is the only
way **app code** reaches it — `git push` never edits the server, and neither does a deploy copy the
`infra/` files: those are installed by hand, per the table above.

- The app and MongoDB both run on the VPS via Docker Compose; **nginx** terminates TLS and proxies
  to the app container ([ADR 0004](adr/0004-nginx-instead-of-caddy.md)).
- Both containers publish on `127.0.0.1` only. This is not cosmetic: Docker installs its own
  iptables rules, so a published port bypasses `ufw` entirely — loopback binding is what keeps
  3000 and 27017 unreachable from outside, not the firewall.
- Secrets live in `/opt/sob/secrets/*.env` (mode 640, `root:sob-deploy`) for the app, and as
  Worker secrets for cron. Never commit `.env*`, and never bake one into an image: Next copies
  `.env`/`.env.production` into `standalone` output, so a stray file becomes a portable layer.

### Where the repo files live on the box

| Repo path | Installed to |
|---|---|
| `infra/nginx/schoolofbiodiversity.conf` | `/etc/nginx/sites-available/schoolofbiodiversity.pigds.org` (symlinked from `sites-enabled/`) |
| `infra/nginx/snippets/sob-security-headers.conf` | `/etc/nginx/snippets/sob-security-headers.conf` |
| `infra/nginx/snippets/sob-proxy-headers.conf` | `/etc/nginx/snippets/sob-proxy-headers.conf` |
| `infra/deploy/docker-compose.prod.yml` | `/opt/sob/docker-compose.yml` |
| `infra/deploy/deploy.sh` | `/opt/sob/deploy.sh` (mode 750, owned by `sob-deploy`) |
| `infra/deploy/ci-gate` | `/opt/sob/bin/ci-gate` (forced command for the `sob-deploy` key) |

### The sob-deploy key is a forced command, not a shell

`sob-deploy` is in the `docker` group, which is root-equivalent by definition, and it can read
`/opt/sob/secrets` (640) — including the Mongo admin password. The key that lives in a GitHub
repository secret therefore gets `command="/opt/sob/bin/ci-gate",restrict,...` in
`/home/sob-deploy/.ssh/authorized_keys`, and the gate accepts exactly the two shapes the workflow
sends: `gunzip | docker load`, and `/opt/sob/deploy.sh sob:<7-40 hex>` (plus `--build` for the
first deploy). Anything else exits 1.

Proved over real SSH rather than assumed, because the first installation of that key line was
`no-pty,...,no-user-rc,ssh-ed25519 AAAA==` — options joined to the key type with a comma. OpenSSH
requires a space there, so sshd read one unknown option and refused the key; the failure would have
arrived as a bare `Permission denied (publickey)` in a CI log with nothing pointing at the
comma. The checks that now exist: `uname -a` → refused, `deploy.sh sob:deadbeef` → passes the gate
and fails on deploy.sh's own `image is not loaded`, `deploy.sh sob:deadbeef; id` → refused by the
anchored regex, `ssh -tt` → no PTY.

The laptop route does not use that identity. `scripts/deploy-vps.sh` needs `mkdir`, `tar -x`,
`docker build` and a cleanup `rm`, which `ci-gate` refuses by design, so it connects as root with the
`~/.ssh/sob_vps` key — a full shell, on a machine whose key never leaves this laptop. The asymmetry is
deliberate: the restricted key exists because a GitHub repository secret is somebody else's filesystem.
If that stops being true, switch the script over with `SOB_SSH_USER=sob-deploy` and extend the gate to
the four shapes it needs, rather than handing CI a root shell.

The site file is named after the `server_name`, not after the repo file. On 7 Dec 2026 an edit
installed to a second name left `nginx -t` passing and `systemctl reload` succeeding while the
running config stayed stale for three reloads — every check looked green because it was testing a
file nothing loaded. `nginx -T | grep X-Forwarded-For` is the only honest confirmation; a symlink
(`ls -l /etc/nginx/sites-enabled/`) is how you notice the mistake before that.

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
NVIDIA_API_KEY / NVIDIA_MODEL / NVIDIA_FALLBACK_MODEL / NVIDIA_REASONING_EFFORT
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

The route that ships code is **`pnpm deploy`** (`scripts/deploy-vps.sh`), run from the laptop.
`.github/workflows/ci-cd.yml` holds the same recipe for a runner that does not exist yet: the account is
locked for billing, no card is being added, and the workflow now triggers only on `workflow_dispatch` so a
push stops asking GitHub for compute it will refuse to start. Two jobs when it runs:

1. `checks` — install → typecheck → unit tests.
2. `deploy` — needs `checks`. Builds the image, ships it over SSH, rolls it out through
   `/opt/sob/deploy.sh`.

`deploy-vps.sh` is those two jobs in one script: `tsc --noEmit` and `vitest run` must pass, the source
travels as `git archive HEAD` into `/opt/sob/src-<sha>`, the build passes the same `--build-arg`s, and the
same `/opt/sob/deploy.sh` does the roll-out. So everything below about the gate and the rollback applies to
either route. See [runbook §4](../runbook.md) for the commands.

There is no container registry. The build box has the image and the VPS has no way to pull one (no registry
credentials on the box), so the artifact moves as `docker save | ssh | docker load`. That costs one transfer
of ~200 MB and buys the pipeline a single secret: `DEPLOY_SSH_KEY`.

The deploy is gated, not blind. `deploy.sh` records the image id behind `sob:latest`, starts the new
container, and polls its healthcheck — which is the app's own `/api/health`, so it proves the Node
server answers **and** that Mongo answers through it. Unhealthy, exited, or out of time: the old id
is retagged and started again. A deploy therefore either ends with a healthy app or with the
previous version serving; it cannot end with nothing on port 3000.

`deploy.sh` refuses to reuse a tag it was not given and prunes only untagged images older than a
week, so the rollback target survives the build that follows it.

- `pnpm lint` is **not** in CI: `typescript-eslint` does not support the TypeScript 7 compiler this
  repo uses (see AGENTS.md §7). Re-add it when support lands.
- Indexes are bootstrapped at process start in `src/instrumentation.ts`, not by a deploy step: the
  standalone image ships no `tsx` and no `scripts/`, so `pnpm db:setup` cannot run inside it. A
  failed bootstrap logs loudly because a missing unique index means a duplicate application.
- `scripts/seed.ts` is never run against production. It creates a fake cohort and an admin with the
  repository's default password.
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

Checked items are done on `77.216.171.32` as of 7 Dec 2026. The rest are ordered: each assumes the
ones above it.

1. [x] Box hardened (sshharden drop-in, `sob-deploy`, ufw, fail2ban), Docker + Compose plugin,
      Mongo 7 replica set on loopback with a scoped `sob` app user.
2. [x] nginx 1.24 site + security-header snippet installed; HTTP→HTTPS and ACME webroot live.
3. [x] CI/CD: `.github/workflows/ci-cd.yml` builds the image, ships it over `docker save | ssh |
      docker load`, and runs `/opt/sob/deploy.sh` (health-gated, rolls back on a bad container).
4. [x] DNS + TLS: `A schoolofbiodiversity.pigds.org → 77.216.171.32` in Namecheap **BasicDNS**, then
      `certbot certonly --webroot -w /var/www/certbot -d schoolofbiodiversity.pigds.org` issued a real
      ECDSA certificate; renewal is the `certbot.timer` systemd unit (`certbot renew`). The
      self-signed bootstrap that used to sit at those paths is gone — certbot owns the directory now,
      and `live directory exists` is the error you get if something else puts plain files there first.
      **Records must go in Namecheap, not cPanel**: the domain's nameservers are
      `dns1/dns2.registrar-servers.com`, so cPanel's Zone Editor edits a zone nobody serves.
5. [x] GitHub secret `DEPLOY_SSH_KEY` (the `sob-deploy` key pair, private half) — pasted as a
      *repository* secret. The `production` environment carries no secrets, which works because a job
      falls back to repository secrets unless an environment secret of the same name shadows it.
   [ ] `SENTRY_AUTH_TOKEN` at build time (client source maps) and the `SENTRY_ORG` / `SENTRY_PROJECT`
      vars. With no token the Sentry SDK stays inert rather than failing the build.
6. [ ] Create the first staff account and set the registration window; seed cohort/module rows
      through `/admin`, not `scripts/seed.ts` (that script is fixture data and belongs to dev).
      Indexes are not a step — they are bootstrapped in `src/instrumentation.ts` on every boot.
7. [ ] Deploy the cron Worker (`infra/cron-worker`), set `CRON_SECRET` as a worker secret matching
      `/opt/sob/secrets/app.env`, and confirm one `POST /api/cron/tick` returns before flipping the
      schedule on. There is no staging box, so verify against production with the schedule disabled.
8. [ ] Resend: DKIM/SPF records on **pigds.org** (not pigd.org), then send each of the five
      templates once to a real inbox and check `email_log`.
9. [ ] Google Meet: create the OAuth client, put the four `GOOGLE_*` values in `app.env`, and have
      one facilitator connect from `/api/google/connect` before any live class is scheduled
      (ADR 0003 — per-facilitator, no service account and no shared school calendar).
10. [ ] Browser pass over the flows built in Phases 2–4, then the design gate at 390/834/1440 in
      light and dark. Until that pass is done the CSP stays `Report-Only` (`src/lib/csp.ts`).
11. [ ] Run one full journey against production with a throwaway applicant, then delete that row
      and its uploads.

## 7. Maintenance

- Weekly: review Sentry, failed emails, cron runs, backup status, dependency alerts.
- Monthly: restore test, access review, audit log spot-check, rotate `CRON_SECRET`.
- Quarterly: rotate the R2 token and re-check each facilitator's `google_connections` token is
  still refreshing; penetration checklist.
