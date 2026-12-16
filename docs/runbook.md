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

## 1. Open the site

`https://schoolofbiodiversity.pigds.org` works from any browser on any machine — the domain resolves
to the box and nginx serves a real Let's Encrypt certificate, so there is no hosts-file trick and no
certificate warning. If you *do* see a warning, the certificate has stopped renewing; §3 has the fix.

Do this in a real browser rather than only with `curl`: the design gate (390 / 834 / 1440 px, light
and dark) and the CSP report-only review both need a browser, and both are still owed.

From Git Bash:

```bash
curl -s https://schoolofbiodiversity.pigds.org/api/health
# {"ok":true,"db":"up",...}
```

No `-k` is needed and none should be added: a valid certificate is the thing being checked. If a
command *does* need `-k`, treat that as the finding rather than as a flag to remember.

`--noproxy '*'` still matters when you address the box by IP instead of by name: curl otherwise goes
through a local proxy that returns a 502 for direct-IP requests, which reads exactly like a broken
deployment.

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

## 3. DNS and the certificate (done 7 Dec 2026 — this is the reference)

The A record exists and Let's Encrypt is serving the site, so nothing here is a task. It is here for
the day the certificate stops renewing, or a record needs adding, or someone edits DNS and the site
goes quiet.

**The trap that wasted an hour on 7 Dec 2026:** records added in **cPanel's Zone Editor** for
`pigds.org` are published to nobody. The domain's nameservers are Namecheap BasicDNS
(`dns1/dns2.registrar-servers.com`), so the cPanel zone is a complete, plausible-looking zone that
the internet never reads. Resend reported every record "Failed" and the domain did not resolve, while
the cPanel screen showed all of them present.

Tell the two panels apart instantly: cPanel prints full host names with a trailing dot and a numeric
TTL (`schoolofbiodiversity.pigds.org.  14400  A`); Namecheap Advanced DNS prints short hosts and
`Automatic`/`30 min` TTLs. Then confirm which one is authoritative before believing either:

```bash
dig +short NS pigds.org                        # registrar-servers.com ⇒ BasicDNS is authoritative
dig +short A autodconfig.schoolofbiodiversity.pigds.org   # cPanel's own auto-record; empty ⇒ cPanel zone is dead
```

A record that *was* NXDOMAIN can stay invisible for a while after you add it, because resolvers cache
the negative answer. Query the authoritative server directly to see the truth immediately:

```bash
dig +short A schoolofbiodiversity.pigds.org @dns1.registrar-servers.com   # answers at once
dig +short A schoolofbiodiversity.pigds.org @1.1.1.1                      # what visitors see
```

1. namecheap.com → **Account Dashboard** → **Domain List** → `pigds.org` → **Advanced DNS**.
2. Records now published there:

   ```
   Type: A      Host: schoolofbiodiversity                          Value: 77.216.171.32
   Type: TXT    Host: resend._domainkey.schoolofbiodiversity        Value: p=MIGf…   (Resend DKIM)
   Type: CNAME  Host: rsend.schoolofbiodiversity                    Value: rsend-euw1.forge.rmta.net
   Type: CNAME  Host: send.schoolofbiodiversity                     Value: send.forge.rmta.net
   Type: TXT    Host: _dmarc                                        Value: v=DMARC1; p=none;
   ```

   In that panel the Host field is relative to `pigds.org`, so every subdomain record has to carry
   `.schoolofbiodiversity` itself — the suffix Resend's own Host column already shows you.
3. Issue or re-issue (nginx is already configured for the ACME webroot, and the Let's Encrypt account
   is already registered on the box, so no `--email` is needed any more):

   ```bash
   ssh -i ~/.ssh/sob_vps root@77.216.171.32
   certbot certonly --webroot -w /var/www/certbot -d schoolofbiodiversity.pigds.org
   nginx -t && systemctl reload nginx
   ```

   Use `certonly`, never the `--nginx` plugin: the plugin rewrites the server block, and it converts
   `listen 443 ssl http2` into the `http2 on;` directive that nginx 1.24 on Ubuntu 24.04 does not
   have — the box then fails `nginx -t` on a config nobody typed.

   The site file already points at `/etc/letsencrypt/live/schoolofbiodiversity.pigds.org/`, so no
   nginx edit is needed after issuance.

4. Confirm renewal is automatic (certbot installs a systemd timer on Ubuntu):

   ```bash
   systemctl list-timers | grep -i certbot
   certbot certificates
   curl -sI https://schoolofbiodiversity.pigds.org | grep -i strict-transport   # proves real TLS
   ```

   If certbot ever refuses with `live directory exists`, something put plain files at those paths
   before certbot owned them — which is exactly what the self-signed bootstrap this morning did.
   Archive and remove `/etc/letsencrypt/live/<name>/` and the matching empty
   `/etc/letsencrypt/renewal/<name>.conf`, then re-run; the running nginx keeps serving the
   certificate it already loaded, so there is no outage window.

---

## 4. Ship a code change (the normal path)

You do not deploy by hand, and you do not deploy from GitHub. Commit, then run one command from the
laptop:

```bash
cd ~/Desktop/workspace/nextjs/pidgs
pnpm typecheck && pnpm test          # the script runs these too; cheaper to fail here
git add <files> && git commit -m "..."
git push origin main                 # history only — pushing deploys nothing
pnpm deploy                          # scripts/deploy-vps.sh → the live site
```

`pnpm deploy` gates on `tsc --noEmit` and `vitest run`, ships the source as `git archive HEAD` (so an
uncommitted edit cannot end up in an image labelled with a SHA it does not contain), builds on the box
with the same `--build-arg`s as `.github/workflows/ci-cd.yml` — including `NEXT_PUBLIC_GIT_SHA`, which is
what makes `/api/health` name the commit — and hands the result to `/opt/sob/deploy.sh`. That script
starts the new container, waits for Docker to report *healthy*, only then repoints `sob:latest`, and
**restores the previous image id** if the new one never becomes healthy. So a bad deploy cannot leave the
site down; it leaves the last good version serving while you read the log.

It also refuses to start on a dirty tree, or with under 3G free on the box, because a `docker build` that
fills the disk takes nginx down with it. Expect 5–10 minutes, mostly `pnpm install` + `next build` on a
small VPS. Keep the window open.

```bash
pnpm deploy:dry     # gate + server checks + what it would run; touches nothing
```

### Why the deploy does not live in GitHub Actions

Actions jobs on this account cannot start: no payment method, and the owner has decided against adding
one. Run #1 (7 Dec 2026) failed in three seconds with zero steps and the annotation *"The job was not
started because your account is locked due to a billing issue"*, and `deploy` was skipped. The workflow
file is still in the repo as the recipe, but its only trigger is now `workflow_dispatch` — a push that
asks GitHub for a runner it will refuse to give is a red cross on every commit and an e-mail the day
Actions disables itself for repeated failures. Re-add `push: branches: [main]` if a runner ever exists.

The `DEPLOY_SSH_KEY` repository secret is pasted and the box-side `ci-gate` was proved against it, so the
only thing missing is a runner — and nothing scheduled depends on one ever appearing: the five-minute tick
that sends reminders and queues emails is a Cloudflare Worker cron trigger
(`infra/cron-worker/wrangler.jsonc`, `"crons": ["*/5 * * * *"]`), which is free. Keep it that way, and keep
`schedule:` out of this workflow (ADR 0002).

One asymmetry to be aware of, so the two routes are not mistaken for each other. The workflow authenticates
as `sob-deploy`, whose key carries a `command=`-restricted `ci-gate` that accepts two command shapes and
nothing else (§1) — because that private key sits on a machine nobody here controls. `deploy-vps.sh`
connects as **root, with a full shell**, because its key never leaves this laptop. That is the tradeoff, not
an oversight; if this laptop is ever shared, or that key is pasted anywhere remote, switch the script to the
`sob-deploy` identity and extend `ci-gate` to cover `tar -x`, `docker build` and the cleanup.

Optional, and belongs to a deploy rather than to a laptop: the same `pnpm deploy` build picks up
`SENTRY_AUTH_TOKEN` from the environment if you export it (source maps; otherwise production browser stacks
arrive as minified offsets), and `NEXT_PUBLIC_SENTRY_DSN` if set. Without them the app runs and Sentry stays
silent about the client.

One scope limit worth knowing, because it is the same in both routes: a deploy ships **app code only**.
`deploy.sh` reads `/opt/sob/docker-compose.yml`, and that file plus the nginx site and the two header
snippets are installed by hand — the mapping is the table in
[standards/deployment.md §1](standards/deployment.md#where-the-repo-files-live-on-the-box). So editing
anything under `infra/` changes nothing on the box until it is copied across, and neither `git push` nor
`pnpm deploy` copies it.

If the script is the thing that is broken, the same steps by hand:

```bash
ssh -i ~/.ssh/sob_vps root@77.216.171.32
cd /opt/sob/src-<short-sha> && docker build --build-arg NEXT_PUBLIC_GIT_SHA=<short-sha> -t sob:<short-sha> .
/opt/sob/deploy.sh sob:<short-sha>
```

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
ssh -i ~/.ssh/sob_vps -N -L 27027:127.0.0.1:27017 root@77.216.171.32
```

Keep that window open, then point anything at:

```
mongodb://sob:<app-password>@127.0.0.1:27027/sob?replicaSet=rs0&directConnection=true&authSource=admin
```

The local port is **27027, not 27017**: this laptop runs its own single-node replica set on 27017 for
development, so `-L 27017:...` either fails to bind or, worse, leaves a script that reads
`127.0.0.1:27017` talking to the dev database while it prints results you believe are production.
Any number is fine as long as nothing local owns it (`netstat -ano | grep :27027` first).

The password: `grep MONGODB_URI /opt/sob/secrets/app.env` — the whole URI is there, so copy it and
change only the host:port to `127.0.0.1:27027`. Compass, TablePlus, `mongosh`, or an MCP connector all
take it unchanged.

On the box, without a tunnel, use the container's own network name (`mongo`, not `127.0.0.1`):

```bash
docker exec -it sob-mongo mongosh -u sobadmin --authenticationDatabase admin -p
```

`-p` with no value prompts for it, so the password never lands in shell history or `ps`. Admin
password: `grep MONGO_ADMIN_PW /opt/sob/secrets/db.env`.

### Staff accounts — there is no sign-up path into `/admin`

`role` is an `input: false` additional field in [src/lib/auth.ts](../src/lib/auth.ts), so the register
form can never make itself staff. That is deliberate — otherwise `/sign-up` would be an admin-creation
endpoint — but it means the first account cannot come from the UI. It comes from a script:

```bash
ADMIN_EMAIL=you@example.org pnpm db:admin
```

It generates a password and prints it **once** (pass `ADMIN_PASSWORD=` to supply your own; it must be
10+ characters, the `minPasswordLength` Better Auth will otherwise reject at sign-in, which is the kind
of failure you only find when you are locked out). Re-running for an existing address stops and tells
you so; add `ADMIN_ROTATE=1` to replace that person's password, `ADMIN_ROLE=reviewer` for a reviewer
instead of a `super_admin`, `ADMIN_NAME=` for what the audit log should show as the actor.

Run it against production through the tunnel above, with `MONGODB_URI` exported so it wins over
`.env.local` (`scripts/_env.ts` never overwrites a variable already in the environment):

```bash
export MONGODB_URI="$(grep '^MONGODB_URI=' <(ssh -i ~/.ssh/sob_vps root@77.216.171.32 'cat /opt/sob/secrets/app.env') | cut -d= -f2- | sed 's#mongo:27017#127.0.0.1:27027#')"
ADMIN_EMAIL=you@example.org pnpm db:admin
```

Then prove it through the running app rather than the database — a row that signs in nobody is the
failure this check exists for:

```bash
curl -s -c jar -X POST https://schoolofbiodiversity.pigds.org/api/auth/sign-in/email \
  -H 'content-type: application/json' -d '{"email":"you@example.org","password":"…"}'
curl -s -b jar -o /dev/null -w '%{http_code}\n' https://schoolofbiodiversity.pigds.org/admin
```

`200` means the role reached the session; `307` means it did not. Expect a `role` field in the sign-in
JSON. Note that `curl` cannot sign itself out: `/api/auth/sign-out` is a state-changing POST and Better
Auth's CSRF check 403s it without the `x-csrf-token` header the browser client sends — which is the
protection working, not a bug, and it leaves the session live for its 14 days. Delete it with
`db.session.deleteMany({ userId: <ObjectId> })`; the adapter stores that field as an **ObjectId**, not
the string every other collection uses, so a string filter matches nothing and reports success.

`pnpm db:seed` is *not* the way to populate production: it writes fixture cohorts, modules, students
and news into nine collections. It is for a dev database only.

### When someone cannot get in — password recovery

The normal route is theirs, not yours: `/forgot-password` → emailed link → `/reset-password`. A link
is valid for **one hour** (`RESET_TOKEN_TTL_SECONDS` in
[src/lib/validation/auth.ts](../src/lib/validation/auth.ts) is read by both the server config and the
copy, so do not change one alone), works **once**, and completing it **signs out every other device**
for that account — say so before you tell anyone to try it on a shared family laptop.

If they say the email never arrived, read the log rather than guessing, because `sendEmail` swallows
every failure:

```bash
db.email_log.find({ template: "password_reset" }).sort({ createdAt: -1 }).limit(5)
```

`status: "sent"` plus a `providerId` means it left Resend and the problem is their spam folder or a
full mailbox. `"skipped"` with `RESEND_API_KEY is not configured` means the deployment has no key.
`"failed"` carries the provider's message. The row exists whether or not delivery worked.

The address inside the link comes from `BETTER_AUTH_URL`, not from the request. If people report
reset links pointing at the wrong host, that variable is wrong — on a dev box it silently inherits
`http://localhost:3000`, which on this machine is a different project entirely.

Tokens live in the `verification` collection, which **Better Auth owns** (`{ identifier, value,
expiresAt }`, identifier shaped like `reset-password:<token>`). Read it, never write it: a reset that
was completed deletes its own row, so there is no tombstone and a used link is indistinguishable from
one that was never issued — which is why the page copy refuses to confirm an address exists.

There is **no screen that resets another person's password**, deliberately: an admin who could set a
student's password could read that student's coursework. If someone has lost the mailbox too, the
record is corrected the same way any legal record is — by the office, against a document, through
`pnpm db:admin` for staff or a fresh magic-link sign-in for a student.

Finally, the throttle: `/api/auth/request-password-reset` allows **5 requests per 10 minutes per IP**
(`customRules` in [src/lib/auth.ts](../src/lib/auth.ts)). A `429` is that, not an outage. A whole
campus behind one NAT address can trip it together — the answer is to wait, not to raise the limit,
because the endpoint is the cheapest way to spray emails at arbitrary addresses.

### The first cohort

`/admin/cohorts` creates, edits and deletes cohorts, and that is the right way to do it: the change is
audited, the application window is checked against the year before it is written, and the deadline is
typed with a clock. Sign in as an admin and use **New cohort**. The script below exists because there is
not always a browser handy — and because `ssh` into the box is sometimes the only path that works.

Before 7 Dec 2026 nothing in `src/` wrote to `cohorts` at all, which is why the script exists. Check with
`grep -rn "cohorts\.insertOne" src/`: the only hits now are `src/lib/actions/cohorts.ts` (the admin
screen) and `scripts/seed.ts`, which also invents students, facilitators and news — never run that
against production.

```bash
export MONGODB_URI="$(grep '^MONGODB_URI=' <(ssh -i ~/.ssh/sob_vps root@77.216.171.32 'cat /opt/sob/secrets/app.env') | cut -d= -f2- | sed 's#mongo:27017#127.0.0.1:27027#')"

COHORT_YEAR=2027 COHORT_STARTS=2027-02-01 COHORT_ENDS=2027-10-31 \
REG_OPEN=2026-12-08 REG_CLOSE=2027-01-15 BOOTSTRAP_ACTOR=you@example.org \
pnpm db:cohort --check
```

`--check` validates and prints the table without writing. **Fill the four dates yourself** — the script
refuses to guess, because `REG_OPEN`/`REG_CLOSE` are rendered on `/apply` as the deadline applicants are
held to, and `COHORT_STARTS`/`ENDS` drive the timetable and the nine-month promise. Bare `YYYY-MM-DD` is
read as Lagos midnight, and the table prints Lagos dates, so what you see is what the portal shows. Which
means `REG_CLOSE=2027-01-15` closes applications at the *start* of the 15th: the script says so, and
`REG_CLOSE=2027-01-15T23:59:59+01:00` is how you mean the whole day.

It lands as `status: "draft"`, which keeps `registrationState()` answering `not_started` — the apply
form stays shut. `COHORT_STATUS=open` is refused unless you repeat it as `COHORT_CONFIRM=open`, because
that one word opens `/apply` to strangers on the dates above. Re-running for an existing year stops;
`COHORT_REPLACE=1` overwrites the row, and either way an `audit_logs` row names `BOOTSTRAP_ACTOR` as the
author, because a cohort changes what the public is told.

Then read it back through the running app rather than the database — that is the only proof the row is
shaped the way the services expect:

```bash
curl -s --noproxy '*' https://schoolofbiodiversity.pigds.org/api/health   # db up
curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' \
  https://schoolofbiodiversity.pigds.org/apply
```

Observed on 7 Dec 2026 with no cohort in the database: **307 → `/programme?note=no-cohort`**, and
`/programme` falls back to its hard-coded quarter copy. Once a cohort exists the redirect stops —
`draft` then renders "Registration opens soon" on `/apply`, and a status of `open` inside the window
renders the form. `/apply` returning 307 is therefore the check that the cohort landed, not an error.

Everything else in that empty database also has a UI now, and should be filled from it, so the change is
audited: modules at `/admin/modules`, news at `/admin/news`, programme settings at `/admin/settings`.
Students are not data entry — they arrive when an application is admitted.

What `/admin/cohorts` will not let you do, and will tell you why:

- **`open` without the confirmation tick.** One word publishes a deadline to strangers, which is the same
  reason `COHORT_STATUS=open` is refused on the command line without `COHORT_CONFIRM=open`.
- **Change `idFormat` once the cohort has students.** Two numbering schemes in one cohort cannot be
  reconciled afterwards, and the field is disabled in the form before the action ever sees it.
- **Rename a cohort that has certificate serials.** `nextCertificateSerial` counts from a `counters`
  document named after the cohort, so a rename restarts that series at 1 and the next certificate hits
  `uniq_serial`. Registration ids are unaffected — that counter is keyed by the cohort's `_id`.
- **Delete a cohort anything points at.** The edit page prints the counts; the action refuses while any
  of students, enrolments, applications, sessions, modules, assignments, assessments, results or
  certificates reference it. Mark it `completed` instead, which closes the window and keeps the record.
- **Save a certificate template without `{seq}`.** The first graduate would get the serial and every one
  after would collide with it in `uniq_serial`, so the cohort stalls partway through issuing. Leaving the
  field empty is allowed and derives `SOB-<year>-{seq:3}`; the registration template has the same rule.

### The shared syllabus (curriculum)

The nine-month curriculum lives in [scripts/curriculum-data.ts](../scripts/curriculum-data.ts) and is
written to `modules` with `cohortId: null` (the shared syllabus every cohort reads) by an idempotent
upsert keyed on `position`. It is the safe way to populate production programme data — `pnpm db:seed`
also invents cohorts, students and news and must never be run on the box.

```bash
export MONGODB_URI="$(grep '^MONGODB_URI=' <(ssh -i ~/.ssh/sob_vps root@77.216.171.32 'cat /opt/sob/secrets/app.env') | cut -d= -f2- | sed 's#mongo:27017#127.0.0.1:27027#')"

pnpm db:curriculum --check   # prints create/update per month, writes nothing
pnpm db:curriculum           # upserts all nine
```

Re-running is safe: it updates the syllabus fields and leaves `createdAt` and any `instructorId`
assignment alone. After an import, sign in to `/admin/modules` to assign months to instructors
(`/admin/instructors` manages the accounts themselves), or import before any instructor exists and
assign later in the UI.

### Instructors — accounts, workspace, acting as them

- Accounts are created at `/admin/instructors` (admin or super_admin; delete is super_admin only and
  refused while the account owns a course month). Each instructor signs in at `/instructor/sign-in`
  and works in `/instructor` — overview, calendar, courses. Creating an account sends the welcome
  email (`instructor_welcome` template, no password inside — share the temporary password directly,
  or let them use "Reset your password"). Existing accounts have a "Welcome email" button on their
  row; the send is recorded in `email_log` and audited as `instructor.welcome_email`. On first
  sign-in (and after an admin password reset) the workspace is blocked by a "Choose your own
  password" card until the instructor sets their own password, which clears
  `user.mustChangePassword` and is audited as `account.password_changed`.
- A staff member can open `/instructor?as=<instructorUserId>` to see and edit exactly what that
  instructor sees; the `as` is carried through every link and action, and the banner says who is
  acting. Without `as`, staff teach as themselves on any month.
- To find an instructor's id: `/admin/instructors` links straight to their workspace with `as=`, or
  read `db.user.findOne({ email }, { _id: 1 })` (the raw doc has `_id`, not `id`).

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

Closed on 7 Dec 2026, so do not go looking: the DNS record and the Let's Encrypt certificate (§3,
real TLS with HSTS now serving), `DEPLOY_SSH_KEY` in GitHub Actions, the first staff account
(§6 — `/admin` answers 200 for a signed-in `super_admin` and 307 for everyone else), and password
recovery (§6: reset link, change-password, sessions revoked, throttle proved with a live 429).

- **Production has no programme data at all**: 0 cohorts, 0 modules, 0 students, 0 publications, and no
  `settings` document with `key: "programme"`. So `/programme` renders defaults, the newsroom is empty,
  and `programmeContext()` has nothing to ground the assistant on. Modules, news and settings all have
  working admin forms and are waiting to be clicked through, and so is the cohort (`/admin/cohorts`).
  What is still owed here is four dates only the office can give, not a missing screen. Do not run
  `pnpm db:seed` here (§6).
- **No cohort has been created through `/admin/cohorts` in a browser yet.** The build, the type checker
  and 16 unit tests over `cohortSchema` and the delete guard pass, and the route renders in the build
  output, but the create → tick-open → apply flow has not been clicked through. `pnpm db:cohort` remains
  the proven path (§6) until it has.
- **`/apply` bounces without saying why.** With no cohort it redirects to `/programme?note=no-cohort`,
  and nothing under `/programme` reads `note` — so the Apply button looks broken rather than telling the
  visitor admissions are not open. The redirect is correct; the missing banner is not.
- **GitHub Actions is not part of the pipeline, and no longer pretends to be.** The account is locked for
  billing and no card is being added, so run #1 never started; every deploy since has been `pnpm deploy`
  (§4). The workflow keeps its recipe but lost its `push`/`pull_request` triggers, so a push to `main`
  creates no run and no failed check. The first real deploy proved the substitution on 7 Dec 2026 and
  `/api/health` still reports the commit it runs:
  `{"ok":true,"db":"up","version":"fd4f930"}`. That field is the commit the image was built from, so it
  is the check that the running site matches `main`; if it ever reads `dev` again, somebody built without
  `--build-arg NEXT_PUBLIC_GIT_SHA`.
- Cloudflare Worker cron — §8. Until then no reminder or notification email is sent.
- Resend DKIM/SPF records are published (§3 step 2) and should verify, but **no email has actually
  been sent** since. Until one is, treat delivery as unproven; the app still falls back to the Resend
  sandbox.
- `NVIDIA_API_KEY` is in `/opt/sob/secrets/app.env` and in `.env.local`, but the deployed image
  predates the code that reads it, so the landing-page assistant answers "not configured on this
  deployment yet" until the next deploy (§5 recreate, after §4). The chat panel has never been opened
  in a browser.
- **Google Meet is configured but not yet live.** `GOOGLE_CLIENT_ID` / `SECRET` / `TOKEN_KEY` were appended
  to `/opt/sob/secrets/app.env` on 7 Dec 2026 (backup: `app.env.bak-pre-google`), and the flow was proved
  as far as Google allows: `/api/google/connect` 302s to `accounts.google.com` with
  `redirect_uri=…/api/google/callback`, the nonce cookie is set for 10 minutes, and an unsigned `state`
  is refused before any token exchange. The Cloud Console redirect URIs were then corrected from
  `/api/auth/google/callback` to `/api/google/callback` and verified: Google now returns the account
  chooser for the production URI and still returns `redirect_uri_mismatch` for the old path, which is the
  control that proves the test means something.
  A deploy then proved a second defect, in the app rather than in Google: the container built its
  redirects from `request.url`, which in production is `http://0.0.0.0:3000` — Docker sets
  `HOSTNAME=0.0.0.0` and Next uses its own bind address instead of the `Host` header nginx sends, so the
  last hop of the OAuth dance would have landed a facilitator on a host that does not answer. Fixed by
  building from `appOrigin()` (`src/lib/google/config.ts`), covered in `config.test.ts`, and confirmed
  after deploying `fd4f930`:

```bash
curl -s --noproxy '*' -o /dev/null -w '%{redirect_url}\n' \
  https://schoolofbiodiversity.pigds.org/api/google/connect
# https://schoolofbiodiversity.pigds.org/sign-in?next=/admin/timetable  ← what it answers now
# 0.0.0.0:3000 would mean an older build is still serving
```

  The production `GOOGLE_TOKEN_KEY` was regenerated while `google_connections` was still `0`, so nothing
  was orphaned; from the first successful connect onward the key is load-bearing, and rotation means
  everyone reconnects rather than a rollback recovering a bundle.
  What remains is a Cloud Console decision, not a code change — and the *Test users* list is not the
  answer, it is the workaround. There are two ways out of Testing and only one of them is production.

  **Publishing the app is not verification.** With `calendar.events` — a **restricted** scope — an
  unverified app that is live in production shows every facilitator a "Google hasn't verified this app"
  screen and is capped at **100 new users in total**; after that sign-in stops working outright, which is
  the worst possible day for it to happen. The warning screen alone should decide it: the school is asking
  a teacher to hand over their calendar, and Google will label that app unverified in the same breath.

  Verification needs these, in this order:

  1. **A privacy policy on the same domain as the home page.** Built 7 Dec 2026: `/privacy` and `/terms`,
     linked from the footer of every public page and asserted against the filesystem by `nav.test.ts`, so
     a policy URL cannot quietly 404 the way `/admin` once did. Both are written from what this code
     actually does rather than from a template — **have counsel read them before you paste the URL into
     the console**, because after approval they are what Google and your applicants hold you to.
  2. **The consent screen filled in**: app name, support email, developer email, homepage, and both policy
     URLs — and the scopes listed there must match `src/lib/google/config.ts` exactly. A scope requested in
     code but absent from the console shows the unverified screen even after the app is approved.
  3. **Brand verification** (app name, logo, domain): typically 2-3 business days, and a compliant result
     must be published within 7 days.
  4. **Domain ownership in Search Console** for `schoolofbiodiversity.pigds.org`, verified by the *same*
     Google account that is owner of the Cloud project. Google will not approve the request before this.
  5. **Data-access verification**: an unlisted screen recording in English walking through the connect
     flow, the permitted application type, and written justification for why a facilitator's calendar is
     needed. Documented as potentially several weeks.
  6. **A third-party security assessment (CASA)**, renewed at least every 12 months after the assessor's
     Letter of Assessment. This is the price of holding a restricted scope through a server-mediated
     flow: Google does not set the fee, the approved assessor does, so get quotes rather than budgeting a
     guess.

  Freeze the redirect URI list *before* submitting: adding a redirect URI or JavaScript origin, or changing
  the product name afterwards, requires going through verification again. If you want a dev port on the list
  later, decide now.
  Then **Connect Google** from `/admin/timetable` and expect `?google=connected`.
- The CSP is `Content-Security-Policy-Report-Only`. After a browser pass with no reports that matter,
  flip `ENFORCE` in `src/lib/csp.ts` — that is a deliberate decision, and `csp.test.ts` fails if
  anyone flips it by accident.
- No scheduled database backup (§6), no uptime monitor, no design gate screenshots.
