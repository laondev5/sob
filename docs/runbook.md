# Operator runbook — accessing and changing the live platform

Practical commands for the School of Biodiversity deployment. The *why* lives in
[standards/deployment.md](standards/deployment.md); this file is the *how*.

Written 7 Dec 2026 against the box as provisioned. Every command here was run or verified unless a
line says **not yet done**.

---

## 0. The one-screen map

| Thing | Value |
|---|---|
| Public URL | `https://schoolofbiodiversity.pigds.org` |
| Server | `77.216.171.32` — Ubuntu 24.04, hostname `vmi3807340`, 96 GB disk |
| Login | `ssh -i ~/.ssh/sob_vps root@77.216.171.32` (key only; passwords are off) |
| App container | `sob-app`, image `sob:latest`, listens on `127.0.0.1:3000` |
| Database container | `sob-mongo`, Mongo 7 replica set `rs0`, listens on `127.0.0.1:27017` |
| Proxy | nginx 1.24, the only thing exposed besides SSH |
| App code on the box | `/opt/sob/src` (build input only — the running app lives inside the image) |
| Compose file | `/opt/sob/docker-compose.yml` |
| Deploy script | `/opt/sob/deploy.sh` |
| Secrets | `/opt/sob/secrets/app.env`, `/opt/sob/secrets/db.env` (mode 640, `root:sob-deploy`) |
| CI deploy key on your laptop | `C:\Users\USER\.ssh\sob-ci-deploy_ed25519` |
| Your root key on your laptop | `C:\Users\USER\.ssh\sob_vps` |
| Repo | `github.com/laondev5/sob`, branch `main` |

Nothing here is reachable except 22, 80 and 443. `3000` and `27017` are bound to loopback inside the
containers, so "I cannot connect to Mongo from my laptop" is the design working — use the tunnel in
§6.

---

## 1. Open the site today (before DNS exists)

`schoolofbiodiversity.pigds.org` does not resolve yet, so a normal browser visit fails. To look at
the real deployment now, add one line to your hosts file.

1. Open Notepad **as Administrator**.
2. File → Open → `C:\Windows\System32\drivers\etc\hosts`.
3. Add:

   ```
   77.216.171.32  schoolofbiodiversity.pigds.org
   ```

4. Save. Open `https://schoolofbiodiversity.pigds.org` in the browser.
5. You will get a certificate warning — the box currently serves a self-signed bootstrap certificate
   because Let's Encrypt cannot validate a domain that does not resolve. Click through
   (Advanced → Continue). It disappears the moment §3 is finished.

Do this in a real browser rather than only with `curl`: the design gate (390 / 834 / 1440 px, light
and dark) and the CSP report-only review both need a browser, and both are still owed.

From Git Bash, without touching the hosts file:

```bash
curl -sk --noproxy '*' --resolve schoolofbiodiversity.pigds.org:443:77.216.171.32 \
  https://schoolofbiodiversity.pigds.org/api/health
# {"ok":true,"db":"up",...}
```

`--noproxy '*'` matters on this machine: curl otherwise goes through a local proxy that returns a
502 for direct-IP requests, which reads exactly like a broken deployment.

---

## 2. SSH, logs, restart

```bash
ssh -i ~/.ssh/sob_vps root@77.216.171.32
```

```bash
# is everything up?
docker ps --format 'table {{.Names}}\t{{.Status}}'
curl -s http://127.0.0.1:3000/api/health

# application logs (the only place server-side errors appear)
docker logs --tail 200 sob-app
docker logs -f --since 10m sob-app

# restart the app without touching the database
docker restart sob-app

# restart the proxy (never "restart nginx" when a reload will do — reload drops no connections)
nginx -t && systemctl reload nginx

# disk, memory, swap — the first three things to look at when it feels slow
df -h /
free -m
docker stats --no-stream
```

### Noise you can ignore

The box has been on the public internet since 7 Dec, so scanners arrive hourly. These are expected
and are **not** incidents:

- `POST /HNAP1/`, `OPTIONS /`, `GET /wp-login.php` → device/CMS scanners probing for other products.
- App log lines reading `Error: The Server Reference ID did not match the expected format` → a bot
  POSTing a body to a page; Next logs it as "failed to find server action". Harmless.

Worth investigating: anything that repeats from one IP against `/api/auth/*`, `/sign-in`, `/apply`,
or `/api/cron/*`; `MongoServerSelectionError`; and `ECONNREFUSED 127.0.0.1:27017` in app logs. Also
`[assistant] …`, which names the model that failed and why — one line every few minutes is NVIDIA's
free tier being busy, a line for *every* question means the key is out of credit or revoked.

```bash
# who is hammering the site
tail -n 2000 /var/log/nginx/access.log | awk '{print $1}' | sort | uniq -c | sort -rn | head
# is fail2ban actually banning anyone
fail2ban-client status sshd
```

---

## 3. Point the domain at the box, then get a real certificate

One-time, and it is the only thing standing between you and a normal URL.

1. namecheap.com → **Account Dashboard** → **Domain List** → `pigds.org` → **Advanced DNS**.
   (`pigds.org` is on Namecheap BasicDNS — `dns1/dns2.registrar-servers.com` — *not* Cloudflare.)
2. **Add New Record**:

   ```
   Type: A    Host: schoolofbiodiversity    Value: 77.216.171.32    TTL: Automatic
   ```

3. Wait for it to propagate, then verify from your laptop:

   ```bash
   nslookup schoolofbiodiversity.pigds.org
   ```

4. Issue the certificate (nginx is already configured for the ACME webroot):

   ```bash
   ssh -i ~/.ssh/sob_vps root@77.216.171.32
   certbot certonly --webroot -w /var/www/certbot \
     -d schoolofbiodiversity.pigds.org --agree-tos -m <you@youremail.com> --no-eff-email
   systemctl reload nginx
   ```

   The site file already points at `/etc/letsencrypt/live/schoolofbiodiversity.pigds.org/`, so no
   nginx edit is needed after issuance.

5. Confirm renewal is automatic (certbot installs a systemd timer on Ubuntu):

   ```bash
   systemctl list-timers | grep -i certbot
   certbot certificates
   ```

6. Remove the hosts-file line from §1.

---

## 4. Ship a code change (the normal path)

You do not deploy by hand. You push, and GitHub Actions does it.

```bash
cd ~/Desktop/workspace/nextjs/pidgs
# edit, then:
pnpm typecheck && pnpm test
git add <files> && git commit -m "..."
git push origin main
```

Watch it: **github.com/laondev5/sob → Actions**. Two jobs run:

1. `checks` — typecheck + 91 unit tests. If this fails, nothing deploys.
2. `deploy` — builds the image on the runner, ships it over SSH, then runs `/opt/sob/deploy.sh`.
   `deploy.sh` starts the new container, waits for Docker to report *healthy*, and only then repoints
   `sob:latest`. If the new container never becomes healthy, it **rolls back to the previous image id
   automatically** and prints the last 80 log lines in the Actions output.

So a bad push cannot leave the site down — but it does mean the last good version keeps serving while
you look at the log.

One-time setup that this depends on (**not yet done**): GitHub → repo → **Settings** →
**Secrets and variables** → **Actions**, add a *Repository secret* named `DEPLOY_SSH_KEY` whose value
is the entire file:

```bash
notepad ~/.ssh/sob-ci-deploy_ed25519
# copy everything, including the BEGIN/END lines
```

Optional, same screen: secrets `SENTRY_AUTH_TOKEN` (uploads source maps, otherwise production
browser stacks arrive minified) and `NEXT_PUBLIC_SENTRY_DSN`; variables `SENTRY_ORG`
(`schoolofbiodiversity`) and `SENTRY_PROJECT`. Without them the app runs and Sentry stays silent.

### Deploy right now, without waiting for GitHub

Useful when Actions is down or you want the current tree up before the secret exists. This builds on
the box, which is slower than the runner:

```bash
# from the repo on your laptop — pack the source up
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude='.env*' \
    --exclude=.storage --exclude=vibe_images --exclude=design -czf /tmp/sob-src.tgz -C . .

scp -i ~/.ssh/sob_vps /tmp/sob-src.tgz root@77.216.171.32:/root/
ssh -i ~/.ssh/sob_vps root@77.216.171.32
rm -rf /opt/sob/src && mkdir -p /opt/sob/src && tar -xzf /root/sob-src.tgz -C /opt/sob/src
chown -R sob-deploy:sob-deploy /opt/sob/src
su - sob-deploy -c '/opt/sob/deploy.sh --build 2>&1 | tee /opt/sob/build.log'
```

That takes ~10 minutes (a full `pnpm install` + `next build` on the VPS). Keep the SSH window open,
or run it with `nohup ... &` and read `/opt/sob/build.log`.

### Force the previous version back

```bash
ssh -i ~/.ssh/sob_vps root@77.216.171.32
docker images sob --format '{{.Tag}}\t{{.CreatedSince}}\t{{.ID}}' | head
su - sob-deploy -c '/opt/sob/deploy.sh sob:<a-previous-sha>'
```

`deploy.sh` refuses a tag that is not loaded, so pick one from `docker images`.

---

## 5. Change configuration (environment variables)

Secrets live only in `/opt/sob/secrets/*.env` on the box. They are not in the repo, not in Git, and
not in the image — which is why editing them needs a container restart rather than a rebuild.

```bash
ssh -i ~/.ssh/sob_vps root@77.216.171.32
vi /opt/sob/secrets/app.env
cd /opt/sob
docker compose --env-file secrets/db.env -f docker-compose.yml up -d --force-recreate app
sleep 20 && curl -s http://127.0.0.1:3000/api/health
```

**The trap:** `NEXT_PUBLIC_*` variables are compiled into the browser bundle at build time. Changing
`NEXT_PUBLIC_APP_URL` or `NEXT_PUBLIC_SENTRY_DSN` in that file and restarting does **nothing** — you
have to rebuild the image (§4). Everything else (`MONGODB_URI`, `R2_*`, `UPSTASH_*`, `RESEND_API_KEY`,
`CRON_SECRET`, `SENTRY_DSN`, `NVIDIA_*`) is read at runtime and takes effect on recreate.

| Variable | Change method | Side effect |
|---|---|---|
| `MONGODB_URI` | recreate | app must be able to auth; new user needs `readWrite@sob` |
| `BETTER_AUTH_SECRET` | recreate | **logs every user out** and invalidates verification tokens |
| `CRON_SECRET` | recreate | update the Cloudflare Worker secret in the same window or cron stops |
| `R2_*` | recreate | existing upload keys stay valid only if the buckets are the same |
| `NVIDIA_API_KEY` | recreate | no key means the landing-page assistant says it is not configured |
| `NVIDIA_MODEL` / `NVIDIA_FALLBACK_MODEL` | recreate | swaps which model answers; a bad id falls through to the other one, then 503 |
| `NEXT_PUBLIC_*` | **rebuild + redeploy** | inlined into client JS |
| `SENTRY_*` (non-public) | recreate | — |

Never write a secret into `docker-compose.yml`, `infra/`, or a commit. `.gitignore` excludes `.env*`
and `.dockerignore` excludes them from the build context so one cannot get baked into a layer.

---

## 6. Database

### From your laptop

```bash
ssh -i ~/.ssh/sob_vps -L 27017:127.0.0.1:27017 root@77.216.171.32
```

Keep that window open, then point anything at:

```
mongodb://sob:<app-password>@127.0.0.1:27017/sob?replicaSet=rs0&directConnection=true&authSource=admin
```

The password: `grep MONGO_APP_PW /opt/sob/secrets/db.env` (on the box, as root). Compass, TablePlus,
`mongosh`, or an MCP connector all take that URI unchanged.

On the box, without a tunnel, use the container's own network name (`mongo`, not `127.0.0.1`):

```bash
docker exec -it sob-mongo mongosh -u sobadmin --authenticationDatabase admin -p
```

`-p` with no value prompts for it, so the password never lands in shell history or `ps`. Admin
password: `grep MONGO_ADMIN_PW /opt/sob/secrets/db.env`.

### Give another project its own database

That is what this setup is for — one server, separate users, separate databases, no shared credential.

```bash
docker exec -it sob-mongo mongosh -u sobadmin --authenticationDatabase admin -p
```

```javascript
const pw = "<generated-pw>";
db.getSiblingDB("inventory").createUser({
  user: "inventory", pwd: pw, roles: [{ role: "readWrite", db: "inventory" }]
});
// URI:
// mongodb://inventory:<pw>@127.0.0.1:27017/inventory?replicaSet=rs0&directConnection=true&authSource=admin
```

Do not hand an application the `sobadmin` user; it is `root@admin` and is for you only.

### Backups (**not scheduled yet**)

There is no cron backup running. Until you want one, take it by hand after anything destructive:

```bash
ssh -i ~/.ssh/sob_vps root@77.216.171.32
mkdir -p /root/backups
set -a; . /opt/sob/secrets/db.env; set +a
stamp=$(date +%F-%H%M)
docker exec sob-mongo mongodump --uri \
  "mongodb://sobadmin:$MONGO_ADMIN_PW@127.0.0.1:27017/sob?replicaSet=rs0&authSource=admin" \
  --archive=/tmp/sob-$stamp.gz --gzip
docker cp sob-mongo:/tmp/sob-$stamp.gz /root/backups/
docker exec sob-mongo rm -f /tmp/sob-$stamp.gz
ls -lh /root/backups
```

Copy it off the box — a backup on the same disk as the database is not a backup:

```bash
scp -i ~/.ssh/sob_vps root@77.216.171.32:/root/backups/sob-<stamp>.gz ~/Backups/
```

To restore into a scratch database first, never over `sob`:

```bash
gunzip -c /root/backups/sob-2026-12-07-1100.gz | \
  docker exec -i sob-mongo mongorestore --nsFrom='sob.*' --nsTo='sob_restore.*' --drop --gzip --archive
```

---

## 7. nginx, headers, TLS

| File | On the box | In the repo |
|---|---|---|
| Site | `/etc/nginx/sites-available/schoolofbiodiversity.pigds.org` | `infra/nginx/schoolofbiodiversity.conf` |
| Security headers | `/etc/nginx/snippets/sob-security-headers.conf` | `infra/nginx/snippets/sob-security-headers.conf` |
| Proxy headers | `/etc/nginx/snippets/sob-proxy-headers.conf` | `infra/nginx/snippets/sob-proxy-headers.conf` |

```bash
nginx -t && systemctl reload nginx
systemctl status nginx --no-pager -n 20
tail -f /var/log/nginx/error.log
```

**The trap that already bit us:** the enabled site is a **symlink** to the `server_name` filename.
Copy a config to some other name under `sites-available/`, and `nginx -t` passes, `systemctl reload`
succeeds, and nothing changes — you edited a file nothing reads. Confirm what is actually loaded:

```bash
readlink -f /etc/nginx/sites-enabled/*
nginx -T | grep -nE 'X-Forwarded-For|server_name|listen'
```

Do not add `add_header Content-Security-Policy` in nginx. The app sets the one CSP (it is the only
thing that knows the per-request nonce); a second policy means the browser enforces neither. Headers
nginx *does* own: HSTS, nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy.

Keep `X-Forwarded-For $remote_addr` in the proxy snippet unless Cloudflare proxying is switched on —
see the comment at the top of that file for what to change if you do.

---

## 8. Scheduled jobs (cron)

Notifications, reminder emails, the outbox and cleanup all run inside `POST /api/cron/tick`, called
every 5 minutes by a Cloudflare Worker. Nothing on the box is on a crontab.

**Not yet deployed.** To turn it on:

```bash
cd infra/cron-worker
npm i -g wrangler        # or pnpm dlx wrangler
wrangler login
# CRON_SECRET must equal the value in /opt/sob/secrets/app.env
wrangler secret put CRON_SECRET
wrangler deploy
```

Test one tick by hand, from anywhere:

```bash
ssh -i ~/.ssh/sob_vps root@77.216.171.32 'grep ^CRON_SECRET /opt/sob/secrets/app.env | cut -d= -f2'
# then, locally:
curl -sk --noproxy '*' -X POST \
  -H "Authorization: Bearer <that-secret>" \
  -H "x-cron-source: manual" \
  --resolve schoolofbiodiversity.pigds.org:443:77.216.171.32 \
  https://schoolofbiodiversity.pigds.org/api/cron/tick
```

Ticks are idempotent — running one twice cannot send the same email twice, because each notification
is keyed by `{ userId, dedupeKey }`. Logs: `wrangler tail sob-cron-worker`.

---

## 9. Rotating a credential

| Credential | Where it lives | Also update | Effect |
|---|---|---|---|
| Root SSH key | `~/.ssh/sob_vps` | `/root/.ssh/authorized_keys` | none if you keep the old line until the new one works |
| CI deploy key | `~/.ssh/sob-ci-deploy_ed25519` | `/home/sob-deploy/.ssh/authorized_keys` **and** the GitHub secret | none; the option list must end with a **space** before `ssh-ed25519` |
| Mongo `sob` password | `secrets/db.env` (`MONGO_APP_PW`) | `db.getUser/changePassword` in Mongo, then recreate the app | brief write errors between the two |
| Mongo `sobadmin` password | `secrets/db.env` | same, and any tunnel URIs you saved | — |
| `BETTER_AUTH_SECRET` | `secrets/app.env` | nothing else | everyone signs out; magic-link tokens die |
| `CRON_SECRET` | `secrets/app.env` | Worker secret | ticks 401 until both match |
| R2 access key | Cloudflare dashboard → R2 → Manage API tokens | `secrets/app.env` | uploads fail during the swap |
| Upstash token | upstash.com → your database → Design | `secrets/app.env` | rate limiting falls back, sign-in still works |
| Resend key | resend.com → API Keys | `secrets/app.env` | email stops, outbox retries later |

Generate passwords on the box so they never transit a chat window:

```bash
openssl rand -base64 32 | tr -d '/+=' | cut -c1-28
```

---

## 10. If the site is down

Work top-down; each step takes seconds and tells you which layer failed.

```bash
# 1. is the proxy up at all?
curl -I -k https://127.0.0.1/ --resolve schoolofbiodiversity.pigds.org:443:127.0.0.1
# 2. is the app answering on loopback?
curl -s http://127.0.0.1:3000/api/health
# 3. is the container alive / restarting?
docker ps -a --format '{{.Names}} {{.Status}}'
docker inspect -f '{{.RestartCount}} {{.State.Health.Status}}' sob-app
# 4. why did it die?
docker logs --tail 100 sob-app
# 5. is the database the cause?  (replSetGetStatus needs auth, so a plain ping is the quick check)
docker inspect -f '{{.State.Health.Status}}' sob-mongo
docker exec sob-mongo mongosh --quiet --eval 'print(db.adminCommand({ping:1}).ok)'
# state 1 = PRIMARY, 2 = SECONDARY, anything else and nothing will write
docker exec -it sob-mongo mongosh -u sobadmin --authenticationDatabase admin -p \
  --eval 'print(rs.status().myState)'
```

| Symptom | Almost always |
|---|---|
| nginx 502 everywhere | `sob-app` exited — read its logs, then roll back (§4) |
| 502 on one page only | that page's server render threw; `docker logs -f sob-app` while you reload it |
| `{"ok":false,"db":"down"}` | Mongo container down, or `MONGODB_URI` password mismatch |
| 429 on sign-in for someone who did nothing | rate limiter keyed on a shared IP (ISP NAT) — check `clientKey` and the proxy snippet |
| Site up but images broken | `R2_PUBLIC_URL` / `NEXT_PUBLIC_APP_URL` changed without a rebuild |
| Everything cached and stale | Cloudflare browser cache; `curl -H 'Cache-Control: no-cache'` to confirm |
| Out of disk | `docker image prune -f`, then check `/var/log` and `/root/backups` |
| Full hang, SSH still works | OOM: `free -m`, `dmesg -T \| tail -30` — the app is capped at 1536 MB by compose |

You are on Sentry (`sob-web` / `sob-server`) for anything a user can hit; check it before the box.
If you cannot SSH: the provider console (Vultr/Hetzner/DO web terminal) → `sudo -i`. Root's console
password was generated during provisioning and is not written down anywhere; if it is lost, rotate it
from the provider panel rather than hunting for it.

---

## 11. Still open (so you know what you are *not* looking for)

- DNS record and certbot — §3. Until then the certificate is self-signed.
- `DEPLOY_SSH_KEY` in GitHub — §4. Until then pushes run the checks but cannot deploy.
- Cloudflare Worker cron — §8. Until then no reminder or notification email is sent.
- Resend DNS (DKIM/SPF) on `pigds.org` — until it is set, emails go to the Resend test sandbox only.
- `NVIDIA_API_KEY` in `/opt/sob/secrets/app.env` — the code is in the repo, the key is in
  `.env.local` only, so until it is copied to the box the landing-page assistant answers
  "not configured on this deployment yet". Needs §5 recreate *after* the image that reads it is
  deployed. The chat panel has also never been opened in a browser.
- `GOOGLE_CLIENT_ID` / `SECRET` / `TOKEN_KEY` / `REDIRECT_URI` — live-class Meet links stay disabled.
- The CSP is `Content-Security-Policy-Report-Only`. After a browser pass with no reports that matter,
  flip `ENFORCE` in `src/lib/csp.ts` — that is a deliberate decision, and `csp.test.ts` fails if
  anyone flips it by accident.
- No scheduled database backup (§6), no uptime monitor, no design gate screenshots.
