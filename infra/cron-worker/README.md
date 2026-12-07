# Cron worker (Cloudflare)

The VPS runs no scheduler of its own. This Worker wakes every 5 minutes and calls
`POST /api/cron/tick` on the app, which queues class reminders, drains the email outbox and
purges old rows — all idempotent, so a missed or duplicated tick is harmless.

Why Cloudflare instead of a VPS crontab: [ADR 0002](../../docs/standards/adr/0002-cloudflare-cron-vps.md).

## Deploy

```bash
pnpm install                # or npm install
npx wrangler login

# plain var — per-environment URLs
npx wrangler vars put APP_URL https://schoolofbiodiversity.pigds.org

# secret — never stored in wrangler.jsonc
npx wrangler secret put CRON_SECRET     # same value as the app's CRON_SECRET, 32+ chars

npx wrangler deploy
```

`triggers.crons` in `wrangler.jsonc` is what registers the schedule; a deploy without it leaves
the Worker idle.

## Verify

```bash
# 1. direct against the app (from the VPS itself)
ssh vps 'curl -s -X POST -H "authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/tick'

# 2. through the Worker
curl -s -X POST https://sob-cron-worker.<account>.workers.dev/run
```

Both write a row to `cron_runs`. Watch the tail while you confirm the first tick:

```bash
npx wrangler tail
```

## Failure handling

| Symptom | Meaning | Action |
|---|---|---|
| `401` in the log | `CRON_SECRET` mismatch | re-set the Worker secret |
| `500 cron_not_configured` | the app has no/short `CRON_SECRET` | fix the VPS env file, restart |
| `502` with `results.<job>.error` | a job threw | see `docs/standards/deployment.md` §4 |
| no `cron_runs` row today | Worker not deployed or cron trigger missing | redeploy, check the Workers dashboard |
