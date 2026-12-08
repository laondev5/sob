# AGENTS.md — PIGD · School of Biodiversity Platform

This file is the single source of truth for any AI agent (or human) working in this repo.
Read this first, then the standards it links to. When in doubt, do the smaller, safer thing.

## 1. What we are building

A production learning platform for the PIGD **School of Biodiversity (SoB)** — a nine-month,
live-online programme. It covers the full lifecycle:

public programme page → application → review/admission → student portal → live classes
(Google Meet) → attendance → assignments → quarterly assessments & final exam → results →
graduation, certificates and certificate verification → news/publications CMS.

Full requirements: [docs/product/requirements.md](docs/product/requirements.md).
Operating the live deployment — SSH, logs, restarts, deploys, database, DNS:
[docs/runbook.md](docs/runbook.md).

## 2. Non-negotiable stack

| Layer | Choice |
|---|---|
| Framework | Next.js (App Router) + React 19 + TypeScript `strict` |
| Styling | Tailwind CSS v4 + shadcn/ui (Radix primitives) |
| Icons | lucide-react |
| Animation | **Motion** (`motion/react`), formerly Framer Motion; CSS for micro-interactions |
| UI accents | Magic UI / ReUI patterns, copied in — never a runtime dependency we don't own |
| Forms | react-hook-form + zod + `@hookform/resolvers` |
| Server mutations | Server Actions via `next-safe-action` (typed, auth-guarded) |
| Database | **MongoDB 7+** — self-hosted replica set on the VPS + official `mongodb` driver + Zod; no ODM |
| Auth | Better Auth (`mongodbAdapter`: email + password, magic link, sessions in DB) + Resend |
| Email | Resend + React Email templates |
| File storage | Cloudflare R2 (S3-compatible) — **private** bucket for documents, public CDN for news media |
| Charts | Recharts (admin/student analytics only) |
| AI assistant | **Vercel AI SDK v7** (`ai`, `@ai-sdk/react`, `@ai-sdk/openai` against **NVIDIA NIM**) + `streamdown`; kimi-k3.1-pro default, nemotron fallback; grounded on public programme data only, no tools, no student data — see ADR 0005 |
| Tables | TanStack Table (admin grids) |
| Rate limiting | Upstash Redis + `@upstash/ratelimit` |
| Scheduling | **Cloudflare Workers Cron Trigger** → secret-protected `/api/cron/tick` on the VPS |
| Hosting | VPS (Docker Compose + **nginx** TLS, certbot); Cloudflare DNS/cron; see ADR 0002 + ADR 0004 |
| Errors/monitoring | Sentry + structured logs + uptime checks |
| Testing | Vitest + Testing Library, Playwright E2E, axe-core |

Do not swap a layer without recording the decision in `docs/standards/adr/` and updating this table.

## 3. Architecture rules

- **Server-first.** Fetch data in Server Components. Mutate only through Server Actions or route
  handlers. Never trust the client.
- **One zod schema per input**, defined in `src/lib/validation/*` and shared by the form and the
  server action. The server re-validates everything.
- **Authorization is server-side, always.** Every action/route calls `requireRole(...)` or
  `requireStudentSelf(...)`. UI hiding is not security.
- **Audit everything an admin changes.** Use the `audit()` helper (actor, action, entity, before/after).
- **Students read only their own rows.** Enforce by scoping queries with `studentId = session.userId` or
  the student's `regId`, never by trusting a URL parameter alone.
- **Money/idempotency:** every mutating POST that could be retried (application submit, attendance
  check-in, exam submit, payment if added) takes an idempotency key. No double emails, no double
  records.
- **Notifications are one document, two deliveries.** Every scheduled event writes a
  `notifications` document with a unique `{ userId, dedupeKey }`; the same document produces the
  in-app entry and queues an email via the outbox. Never email inline. See
  [docs/standards/notifications.md](docs/standards/notifications.md).
- **Absolute URLs come from `appOrigin()`, never `request.url`.** In production the container binds
  `0.0.0.0:3000` and Docker sets `HOSTNAME=0.0.0.0`, and Next builds `request.url` from that rather than
  from the `Host` header — a redirect made from the request sends the browser to an unreachable host.
  Proved on the box: `curl -H 'Host: <real>' 127.0.0.1:3000/api/google/connect` answered
  `http://0.0.0.0:3000/sign-in?…`. Read the *query* from `request.url`; build the *location* from the
  env-derived origin, which is also the only origin that can match what Google was told.
- **Emails** are sent through the `email/send.ts` wrapper only (logs to `email_log`, retries, never
  throws into the request path).
- **Scheduling** is driven by the Cloudflare Worker (`infra/cron-worker`) calling
  `POST /api/cron/tick` with `CRON_SECRET`; jobs are idempotent and evaluated in `Africa/Lagos`.
  There is deliberately **no GitHub Actions `schedule:` anywhere** — the account has no payment method,
  so anything timed would stop the day the plan complains, and Cloudflare's cron is free. Keep it that
  way: new recurring work belongs in the Worker's `scheduled` handler, not in a workflow.
- **Google Meet** is provisioned on the **facilitator's own Gmail**: each teacher connects their
  Google account once (`/api/google/connect` → `/api/google/callback`), the refresh token is
  sealed with AES-256-GCM in `google_connections`, and the class's Meet room is created on that
  account (`src/lib/services/meet.ts`). There is no service account and no shared school calendar
  — see [ADR 0003](docs/standards/adr/0003-per-facilitator-google-oauth.md) and
  [docs/standards/integrations-google-meet.md](docs/standards/integrations-google-meet.md).
  A token never reaches the client, a component prop or an audit row. Calendar writes always pass
  `send=none`: the portal is the only notification channel.

## 4. The 9 failure modes we refuse to ship (from the review video)

Every feature must survive these. Details + acceptance checks:
[docs/standards/performance-and-resilience.md](docs/standards/performance-and-resilience.md).

1. **Bad connection** — offline-aware UI, retry, optimistic UI rolled back safely, no spinner-only dead ends.
2. **Big text** — layout survives 200% font scaling; no fixed heights on text containers.
3. **Save is lost** — application draft and exam answers autosave locally + server draft; back button restores.
4. **Dark mode** — every screen reviewed in light and dark; tokens only, no hard-coded hex in components.
5. **Charged twice** — idempotent submissions; duplicate application blocked by email; exam submit guarded.
6. **Back wipes it** — wizard step and filters live in the URL; `router.back()` never loses work.
7. **Long name** — truncate/overflow rules everywhere (names, emails, module titles, table cells).
8. **Rotate / resize** — responsive from 320px to 1920px; tables become cards on mobile.
9. **Script in name** — sanitize user content, escape React output, never `dangerouslySetInnerHTML`
   with user data; enforce CSP.

## 5. Design system

All UI follows [docs/standards/design-system.md](docs/standards/design-system.md) and the approved
prototype in [`design/`](design/index.html). Brand direction: *editorial naturalist* — cream paper,
deep forest green, gold accent, **Montserrat** display headings, **Poppins** sans body, generous
whitespace, soft cards, restrained motion. No generic purple-gradient SaaS look.

Design gate: **no page ships without screenshots at 390px, 834px and 1440px, light and dark.**
## 6. Repo layout (target)

```
src/
  app/
    (public)/        # landing, programme, news, apply, track, login, verify
    (portal)/        # student dashboard
    (admin)/         # admin dashboard
    api/             # route handlers (webhooks, uploads, cron)
  components/ui/     # shadcn primitives
  components/...     # composed components by feature
  lib/              # auth, db, email, storage, meet, validation, utils
  db/collections.ts # typed Mongo collections + index bootstrap
  emails/           # React Email templates
docs/               # product + standards + agents + runbook (how to operate the live box)
design/             # approved static UI prototype
infra/cron-worker/  # Cloudflare Worker cron trigger (calls the VPS)
infra/nginx/        # site config + security/proxy header snippets (installed on the VPS)
infra/deploy/       # production compose file + the deploy script the VPS runs
scripts/            # seed, backup, screenshots
```

## 7. Working agreements for agents

- Keep diffs small and focused; no drive-by refactors.
- Every page: loading, empty, error, and permission states.
- Every form: client zod + server zod + inline errors + disabled-on-submit + success state.
- Every list endpoint: pagination + search + filter, never unbounded.
- Every upload: type/size validation on client **and** server, private by default.
- Update this file and the standards when reality changes. Stale docs are bugs.
- Never pass a component reference (an icon, a renderer) from a Server Component into a Client
  Component — React cannot serialise it and the page throws. Pass a key and resolve it client-side.
- Sign-in failures stay ambiguous on purpose: Better Auth collapses "no such account" and "wrong
  password" into one code to block account enumeration. Get specificity from the *input* — the
  error repeats the address that was submitted — never from account state. See
  [src/lib/auth-error.ts](src/lib/auth-error.ts).
- Run `pnpm typecheck && pnpm test` before declaring done; E2E for the changed flow.
  (`pnpm lint` is not wired up yet: `typescript-eslint` does not support the TypeScript 7
  compiler this repo uses. Re-enable it when support lands, or by pinning `typescript` to 6.x —
  a call for the owner, not an agent.)

## 8. Agent roster

Specialist briefs live in `.qoder/agents/`:
`ui-designer`, `design-reviewer`, `security-reviewer`, `backend-engineer`, `qa-engineer`,
`accessibility-auditor`.

## 9. Current status

- [x] Requirements extracted from PIGD Word document
- [x] Stack + standards documented
- [x] **UI design prototype approved (3 Dec 2026)**
- [x] Scaffold Next.js app and base template (tokens, primitives, theme, public chrome)
- [x] Data layer proven at runtime: local replica set → index bootstrap → seed → auth
- [x] Notifications (in-app + email) via cron tick — deduped, idempotent, verified end-to-end
- [x] Public site: landing, programme, news list + article (DB-driven; landing is light-only by
      the owner's call, the rest still follows the theme cookie, 390–1440)
- [x] Student portal overview + calendar & live classes
- [x] Admin portal shell + overview (`/admin`) — first slice of Phase 4. Staff sign-in used to
      redirect here before the route existed and dead-end on a 404.
- [x] Sonner toasts: one reporter for every server action (`lib/toast.ts`), so a failed optimistic
      update can never look like a success
- [x] Body font switched Inter → Montserrat (3 Dec 2026, owner's call)
- [x] Type re-paired (5 Dec 2026, owner's call): **Montserrat = headings, Poppins = body**;
      Fraunces retired. Only `--font-display` and `--font-sans` are referenced in components.
- [x] **Dev hydration fixed** — Next 16.5 blocks cross-origin dev resources, so a page served on
      `127.0.0.1` rendered but never hydrated, silently. `allowedDevOrigins` in `next.config.ts`.
      Symptom was "the theme toggle does nothing"; check this before debugging any interaction.
- [x] Scroll reveal + count-up made fail-open (`src/components/ui/motion.tsx`). Nothing may put
      `opacity: 0` or `0` into the SSR HTML — that is what produced the blank bands the owner
      rejected twice. Reveal is measured from geometry on scroll, not by an IntersectionObserver,
      because a jump-scroll can carry an element past an observer without ever reporting it.
- [x] Sign-in works from any loopback port: Better Auth compared the Origin against `baseURL` only,
      so a dev server on anything but `localhost:3000` returned a bare 403. See
      `trustedOrigins` in [src/lib/auth.ts](src/lib/auth.ts) — loopback-only, never in production.
- [x] **Live classes run on the teacher's own Gmail.** Per-facilitator Google OAuth
      (`/api/google/connect`), refresh tokens sealed at rest, Meet rooms created on the host's
      calendar and patched when the class moves. The earlier service-account plan is superseded by
      [ADR 0003](docs/standards/adr/0003-per-facilitator-google-oauth.md). **Credentials are in** —
      `.env.local` (own `GOOGLE_TOKEN_KEY`) and `/opt/sob/secrets/app.env` — and the flow was proved to
      Google's door on 7 Dec 2026: the connect route 302s with
      `redirect_uri=…/api/google/callback`, `access_type=offline`, and a 10-minute nonce cookie, and an
      unsigned `state` is refused before any code is redeemed. One thing keeps it from working, outside
      this repo: the consent screen is still External/Testing, so only addresses listed under *Test
      users* can connect — proved on 7 Dec 2026, when a real browser reached Google's
      `Error 403: access_denied` with the correct `redirect_uri` in the request details. The owner has
      declined that workaround and wants the app verified. That is a compliance path, not a toggle:
      `calendar.events` is a **restricted** scope, so production means brand verification, domain
      ownership in Search Console, data-access verification, and an **annual third-party CASA security
      assessment**; publishing without any of it shows teachers an unverified-app warning and caps the
      app at 100 users. The ordered checklist is in
      [docs/runbook.md](docs/runbook.md) §11. The first prerequisite — a privacy policy on this domain,
      linked from the home page — shipped the same day; see the next entry. The earlier
      blocker (every Console URI saved as `/api/auth/google/callback`, which is not a route here) is
      fixed and verified. `GOOGLE_REDIRECT_URI` stays empty:
      `redirectUri()` derives the right value from `BETTER_AUTH_URL`, and
      `env_file: /opt/sob/secrets/app.env` in
      `infra/deploy/docker-compose.prod.yml` feeds it to the container, so a deploy picks it up with no
      extra step.
- [x] **`/privacy` and `/terms` exist** (7 Dec 2026), linked from the footer of every public page and
      from the consent tick on `/apply`. They are written from this codebase — the fields come from
      `src/lib/validation/application.ts`, the retention periods from `src/lib/jobs/cleanup.ts`, the
      scrubbing rules from `src/lib/sentry-filter.ts`, and what a verifier sees from
      `src/app/(public)/verify/[token]/page.tsx` — so they say what is true rather than what a template
      assumes. `nav.test.ts` fails if a footer link has no page, because a policy URL that 404s fails
      Google's review. **They still need a lawyer's read before being relied on as binding.**
- [x] Dashboards coloured: `Stat` tiles are saturated tint cards (gold/leaf/water/berry), not
      cream cards with a small coloured icon. Four identical tiles read as one grey block.
- [x] Programme assistant on the landing FAQ — Vercel AI SDK v7 (`ai@7`, `@ai-sdk/react`),
      `/api/chat`, grounded on public programme data only, no tools, rate-limited per user/IP
      **before** any model call. Runs on **NVIDIA NIM**: `moonshotai/kimi-k3.1-pro` first,
      `nvidia/nemotron-3.5-bolt-e4b` if the better model returns nothing ([ADR 0005](docs/standards/adr/0005-nvidia-nim-for-the-assistant.md)).
      Needs `NVIDIA_API_KEY`; without one it says so rather than failing. Proved against the live
      endpoint, not yet clicked through in the chat panel.
- [x] **The real logo is in the app.** `scripts/brand-assets.py` derives `public/brand/*` plus
      `src/app/icon.png`, `apple-icon.png` and `opengraph-image.png` from the artwork the office
      supplied (run `python scripts/brand-assets.py` to rebuild). `src/components/brand.tsx` is the
      only place that references those files — `BrandLockup` pairs the forest wordmark with a cream
      knockout because dark mode would otherwise swallow it, and `BrandMark`/`BrandPlate` are the
      bare leaves and the leaf-on-cream plate. Header, footer, auth panel, portal rail and all three
      mail templates use it; no `SB` monogram or lucide `Leaf` brand placeholder is left.
- [x] `/verify/[token]` — the certificate document every "Open the certificate" link pointed at.
      The route did not exist, so a graduate or an employer hit a 404 from a valid certificate.
      Public by design (the token is the whole credential), `robots: noindex`, prints clean via
      `.cert-doc` in `globals.css`.
- [x] **Phase 2 built** — `/apply` wizard (drafts, private R2 uploads, idempotent submit),
      `/track`, and the admin review/admission queue. The site-wide Apply CTA now points at
      `/apply`; `APPLY_HREF` in `src/lib/site.ts` stays the single definition.
- [x] **Phase 3 built** — every student page is live: modules & materials, assignments
      (submit + return), attendance check-in, assessments and the exam runner, results,
      profile with documents, notifications. No "coming soon" copy remains in the portal.
- [x] **Phase 4 built** — `/admin` overview, applications, students & cohorts, timetable,
      assessments & papers, assignment marking, results, certificates, news, modules,
      audit log, programme settings.
- [x] Audit log at `/admin/audit` (+ `/[id]`): action/entity/actor/date/text filters in the
      URL, bounded pages of 20, and before/after payloads rendered field-by-field with any
      secret-looking key shown as `[redacted]`.
- [x] `nav.test.ts` derives built routes from the filesystem instead of a hand-kept whitelist,
      so a `planned` flag that disagrees with a page on disk now fails. Building a route no
      longer means remembering to edit a test.
- [x] **Storage reads the bucket names the env file declares.** `R2_BUCKET` never existed in
      `.env.example`, so the driver stayed on local disk no matter what credentials were present.
      Keys now decide their own bucket (`news/…` → public, everything else private) in
      `bucketFor()`, which is what lets a news cover be written and later deleted in the same
      place. `/api/storage/public/[...key]` — referenced by the newsroom but never built — now
      exists and refuses every non-`news/` key with a 404.
- [x] **R2 and Upstash are live against real accounts (7 Dec 2026).** `sob-private` / `sob-public`
      and an Object Read & Write token in `.env.local`; verified through the app's own modules —
      `news/…` writes land in the public bucket, documents in the private one, `signedDownloadUrl`
      fetches real bytes, and the running server serves `/api/storage/public/news/…` while refusing
      private keys, non-images and `../`. `limit()` counts and blocks with keys in the Upstash
      database, so rate limiting is no longer the in-process fallback. Still owed: one upload
      clicked through in a browser, which is the only thing that exercises the CORS preflight.
- [x] **Sentry v11 is wired and live against a real account (7 Dec 2026).** `sob-web` (browser) and
      `sob-server` (server/edge/cron) exist; both DSNs are in `.env.local`, org
      `schoolofbiodiversity`, EU ingest. Config: `instrumentation-client.ts`,
      `sentry.server.config.ts`, `sentry.edge.config.ts`, `instrumentation.ts` and `global-error.tsx`,
      with `error.tsx` boundaries now in all three route groups (portal and admin had none, so a
      crash printed the default Next screen). Server-action failures report from the one seam in
      `src/lib/action-client.ts`, not from 15 action files. The policy lives in
      `src/lib/sentry-filter.ts`: Mongo bound parameters and result documents, request/response
      bodies, `/api/chat` prompt text, cookies and IP are never collected, and certificate, OAuth and
      presigned-S3 tokens are redacted out of URLs and messages before send — proved by
      `sentry-filter.test.ts`, because a silent scrubber that stopped working is a leak you cannot see.
      Replay records only the session that errored, with text masked. With no DSN the SDK stays inert.
      Proved end to end, not just compiled: a server route and a client component each raised, the
      events landed in the right project, one trace ID crossed the browser/server boundary, a replay
      was captured, and the event carried no id, email, IP or cookies. `/api/cron/tick` also sends
      check-ins for the `sob-cron-tick` monitor (created from the code, `*/5 * * * *`, Africa/Lagos),
      gated to production because the free plan allows one. Two things are still owed: a
      `SENTRY_AUTH_TOKEN` at build time, without which client source maps are never uploaded and
      production browser stacks arrive as minified offsets; and a *production-mode* event.
      Tracing had to be fixed on the way — `clientTraceMetadata` (Next 16.5) makes the browser
      inherit the server's trace, so the dev `tracesSampleRate: 0` in `sentry.server.config.ts` was
      silently dropping every client span.
- [x] **Running on the VPS (7 Dec 2026).** `77.216.171.32`, Ubuntu 24.04: Docker Compose app +
      Mongo 7, both published on `127.0.0.1` only, nginx 1.24 as the single public listener
      (`infra/nginx/`), deploy tooling in `infra/deploy/`. Root SSH is key-only and the password
      that was pasted into chat has been rotated. `deploy.sh --build` produced the first image on
      the box and reported healthy: `/api/health` answers `{"ok":true,"db":"up"}` through nginx,
      `/portal` 307s to `/sign-in`, and `content-security-policy-report-only` is present with a
      per-request nonce — which is the proof that `src/proxy.ts` runs in production, not just in
      dev. TLS is a real Let's Encrypt certificate (ECDSA, renewing on the `certbot.timer` systemd
      unit) and `Strict-Transport-Security` is live, so `curl` from outside needs no `-k`.
- [x] **MongoDB is reusable across projects, deliberately.** Single-node replica set (transactions
      need it, ADR 0001) with `--auth`; the app's credential is scoped to `readWrite@sob` and
      nothing else, so a new project gets its own user and its own database name in the same URI.
      Never exposed publicly: `27017` is bound to loopback, so remote access is an SSH tunnel.
- [x] **The CI/CD recipe exists in GitHub Actions, and is parked there.** `.github/workflows/ci-cd.yml`:
      typecheck + unit tests gate the build, then `docker save | ssh | docker load` and
      `/opt/sob/deploy.sh`, which only repoints `sob:latest` after the container reports healthy and rolls
      back to the previous image id if it does not. No container registry, one secret (`DEPLOY_SSH_KEY`),
      and the host key is pinned by fingerprint so a `ssh-keyscan` cannot be silently MITM'd. That key runs
      `/opt/sob/bin/ci-gate` as a forced command, which accepts only `gunzip | docker load` and
      `deploy.sh sob:<sha>` — because `sob-deploy` sits in the `docker` group and can read the Mongo
      admin password, an unrestricted key there would be root on the box for anyone who can read
      Actions secrets. `DEPLOY_SSH_KEY` is pasted and proved against the box. **Its triggers are now
      `workflow_dispatch` only**, because the account cannot start a job: see the next item.
- [x] **GitHub is out of the deploy path — no card, no runner, no failed runs.** The account has no payment
      method and the owner will not add one, so Actions cannot run: run #1 (7 Dec 2026) failed in 3 seconds
      with zero steps and the annotation "The job was not started because your account is locked due to a
      billing issue", and `deploy` was correctly skipped. Rather than keep asking for a runner that will
      refuse to start one, the workflow lost its `push` and `pull_request` triggers (8 Dec 2026) — every
      push was producing a red check that could only ever mean "billing", and GitHub disables a workflow
      automatically after enough of them. `scripts/deploy-vps.sh` (`pnpm deploy`) is now the pipeline, not
      the workaround: typecheck and tests first, `git archive HEAD` as the transport, the same
      `--build-arg`s including `NEXT_PUBLIC_GIT_SHA`, then the same health-gated `deploy.sh`. It refuses a
      dirty tree and a nearly-full disk. Ran for real on 7 Dec 2026: `fd4f930` built on the box, health gate
      passed, `/api/health` reports the commit it is running. It now also carries the two build inputs the
      workflow had and this script did not — `NEXT_PUBLIC_SENTRY_DSN` (without it the client bundle has no
      DSN and browser Sentry is inert in production regardless of container env) and an optional BuildKit
      `sentry_token` secret for source maps — so nothing is lost by having no runner. Re-add `push:` there
      if a runner ever exists; that is the only change needed. The rewritten script was then proved for
      real on 8 Dec 2026: `5f62686` built on the box, health gate passed, and the live client bundle
      carries the DSN (checked by fetching `/_next/static/chunks/*.js` off the site), which the previous
      build did not. Its first run failed at the build step on a doubled build context — the fix is in
      history, and it left production untouched because `deploy.sh` was never reached.
- [x] **The CSP is now real** — there was none at all, which left AGENTS.md §4 failure mode 9
      ("script in name") resting on React escaping alone. Nonce + `strict-dynamic`, built in
      `src/lib/csp.ts`, attached in `src/proxy.ts`, tested in `csp.test.ts`. Shipped as
      **Report-Only on purpose**: enforcing an unverified policy is how a student's exam page gets
      blocked by a header nobody has watched. Flip `ENFORCE` after the browser pass, not before.
      `src/middleware.ts` is now `src/proxy.ts` because Next 16.5 deprecates the middleware name
      (`node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md`).
- [x] **Rate-limit buckets could be forged; they can't now.** nginx used the `$proxy_add_x_forwarded_for`
      idiom, which keeps the visitor's own `X-Forwarded-For` as the leftmost entry — and
      `clientKey()` reads the leftmost entry. One header bought an unlimited supply of fresh
      buckets on sign-in, apply, exam submit and `/api/chat`. `sob-proxy-headers.conf` now
      overwrites it with `$remote_addr`; the reason it is a shared snippet rather than six copies is
      that `proxy_set_header` does not merge into a location that declares its own.
- [x] **DNS + TLS are live (7 Dec 2026).** `A schoolofbiodiversity.pigds.org → 77.216.171.32` in
      Namecheap **BasicDNS** — not cPanel's Zone Editor, whose zone is published to nobody because the
      domain's nameservers are `dns1/dns2.registrar-servers.com`; records added there look correct and
      resolve as NXDOMAIN. `certbot certonly --webroot` issued a real ECDSA certificate (Let's
      Encrypt, 89 days, renewing on the `certbot.timer` unit) and nginx reloaded, so the site is
      reachable from anywhere with no certificate warning and `Strict-Transport-Security` is on.
      Verified from outside without `-k`: `/` 200, `/api/health` 200, `/portal` 307 → `/sign-in`.
      Resend's DKIM + both SPF CNAMEs are published in the same zone.
- [x] **`DEPLOY_SSH_KEY` pasted (7 Dec 2026).** The private half of the `sob-deploy` key pair, in
      **repository** secrets — the `production` environment has no secrets of its own, which is fine,
      because a job reads repository secrets unless an environment secret of the same name shadows it.
      Proved against the box rather than assumed: the key authenticates as `sob-deploy`, an arbitrary
      command is refused by `ci-gate`, and `gunzip | docker load` passes the gate. The pinned host
      fingerprint matches the live server key.
- [x] **First staff account exists in production (7 Dec 2026).** `scripts/create-admin.ts`
      (`pnpm db:admin`) — needed because `role` is `input: false`, so no form can create an admin and
      the platform would otherwise have no way in at all. Proved through the live app, not the
      database: sign-in over HTTPS returned `role: "super_admin"` and `/admin` answered **200** with
      that session and **307 → `/sign-in?callbackUrl=%2Fadmin`** without it, so the role reaches the
      session and the server-side gate works. All seven admin pages render 200 against an empty
      database (no crash on zero rows). `seed.ts` must never be run there — it injects fixture
      cohorts, modules, students and news. Procedure + the ObjectId trap when deleting a session:
      [docs/runbook.md](docs/runbook.md) §6.
- [x] **Password recovery exists (7 Dec 2026).** `/forgot-password` → emailed link →
      `/reset-password` → back to `/sign-in?reset=1`, plus change-password on `/portal/profile` and
      `/admin/account`. Proved against a running server, not a compiler: a reset created a
      `verification` row that expired in 58 minutes, the reset returned `{"status":true}`, the old
      password then answered **401**, the new one **200**, a replayed token **INVALID_TOKEN**, and a
      session issued *before* the reset read back `null` — because `revokeSessionsOnPasswordReset:
      true` is set, which is what makes the form's "signs out every other device" sentence true
      rather than a hope. An unknown address gets the identical **200** body, so the form cannot
      enumerate accounts, and five reset requests from one IP produced **429**.
      One finding belongs here: **Better Auth's rate limiter answers 429 with
      `{ message, status }` and no `code` at all**, so a `switch (error.code)` that looked correct
      would have told a rate-limited student "we couldn't reach the service" — a working server
      described as down. `describePasswordError`/`describeSignInError` check `status === 429` first,
      and `auth-error.test.ts` asserts it using the captured response body. Still owed: one real
      email delivered, and the pages clicked through in a browser.
- [ ] **Production database has no programme data** — 0 cohorts, modules, students, publications, and
      no `settings` document with `key: "programme"`, so `/programme` shows defaults, the newsroom is
      empty and `programmeContext()` has nothing to ground the assistant on. Most of it is admin work
      in the UI: modules (`/admin/modules`), news (`/admin/news`) and settings (`/admin/settings`) all
      have working forms, and so does the cohort (`/admin/cohorts`). `pnpm db:cohort` is deliberately
      blocked on real dates: the application window is printed on `/apply` and quoted to applicants,
      so a guessed deadline is a wrong promise to strangers, not a placeholder. Students arrive
      through admissions, not data entry.
- [x] **`/admin/cohorts` manages cohorts.** List with per-cohort counts, a create form, an edit page
      with the delete guard, and a delete that only a super admin can run and only on a cohort nothing
      points at. `pnpm db:cohort` still exists and still refuses to guess dates, but it is no longer
      the only way in. The rules the UI cannot be trusted to hold are held in
      `src/lib/actions/cohorts.ts`: `admin` writes, `super_admin` deletes, `status: open` needs the
      confirmation tick (the same gate `COHORT_CONFIRM=open` enforces on the command line),
      `idFormat` is frozen once the cohort has students, and the name is frozen once it has
      certificate serials — because `nextCertificateSerial` counts from a counter named after the
      cohort, so a rename restarts the series at 1 against an existing `uniq_serial`.
- [x] **`/apply` no longer bounces silently.** `/programme` now reads `?note=no-cohort` and prints a
      `notice-warn` at the top of the hero: there is no form today, here is why, and here is the
      address to write to. The redirect was always deliberate — an applicant pressed Apply in
      production (no cohort exists there) and the page looked unchanged, which reads as a broken
      link, not an answer.
- [x] **The landing page is built around photography, colour and motion** (8 Dec 2026, on the
      owner's review recording). It had become a wall of cream cards with one hand-drawn SVG, and he
      said so: *"the homepage is just looking static… it should be colorful… I don't think you
      should crowd the homepage with a whole lot of stuff."* Now: a full-bleed forest-scrim photo
      hero with a slow Ken-Burns drift, the four-hue brand ribbon under it, a tilted postcard
      gallery, the savanna field-class photo in About, a `water` promise card, chroma-numbered
      steps, and one closing band instead of two. Sections went 9 → 7 and every heading got heavier
      (`display-hero` 800, `display-2` 700, `.stat-strip b` 700). All motion is CSS keyframes or the
      fail-open `Reveal`, so nothing is `opacity: 0` in the SSR HTML. Proved in a real browser at
      390, 834 and 1440 — the first time this page has been seen rendered rather than curl'd.
      Two things it settled on the way: the curriculum no longer prints invented month names beside
      "the curriculum is being finalised" (one honest empty state), and the invented student
      testimonial is gone — there are no graduates yet, so the third gallery cell states promises
      the platform already keeps. `src/components/public/tile-carousel.tsx` was orphaned and deleted.
- [x] **The public site is light-only.** No theme control in `site-header.tsx`, and `ThemeProvider`
      no longer adopts `prefers-color-scheme` on first visit — a dark-mode OS used to repaint the
      brochure dark a beat after load, which is not what a school in the sun should look like. Dark
      stays an explicit, remembered choice for anyone who opens the toggle in the portal.
      `ApplicationCountdown` now inherits its colour instead of hard-coding `text-heading`, which is
      what let it sit on a near-black photo scrim without going invisible.
- [x] **The public contact address is a real one on our own domain.** `CONTACT_EMAIL=sob@schoolofbiodiversity.pigds.org`
      is set in `/opt/sob/secrets/app.env` on the box, and the live site proves it: `/programme?note=no-cohort`
      prints a mailto to that address (checked 8 Dec 2026), not the `sob@pigds.org` this file used to warn
      about and not the parked `pigd.org` before it. It satisfies the owner's rule — the address is under
      `pigds.org`, where the office reads it. One thing remains unproven, and it is not the string: that
      mailbox has never received a message. `pigds.org` is configured for **sending** (Resend DKIM + SPF in
      BasicDNS); inbound depends on the parent domain's MX, which nobody here controls.
- [ ] Sentry build token (`SENTRY_AUTH_TOKEN`) — without it client source maps are never uploaded and
      production browser stacks arrive as minified offsets. The key exists in `.env.local` and is empty;
      the token itself comes from Sentry → Org → Auth tokens. This no longer needs CI: `pnpm deploy` reads
      it from the environment or `.env.local` and mounts it as a BuildKit secret, so the build degrades
      rather than failing until a value is pasted.
- [x] **No deploy comes through GitHub, by decision.** `main` is pushed for history (`7ee7dd5` →
      `094de94`), the workflow is dispatch-only so a push creates no run and no red check, and every
      roll-out since 7 Dec 2026 has been `pnpm deploy`. The billing lock is therefore irrelevant to
      shipping — which is the point; it stays relevant to nothing else either, because no schedule lives in
      Actions (see §3, scheduling is the Cloudflare Worker).
- [ ] **The repository is public** — `api.github.com/repos/laondev5/sob` answers without a token. No
      secret is in it (`.env*` is ignored), but `docs/runbook.md` publishes the VPS IP, the `sob-deploy`
      forced-command design, key paths and the nginx/compose layout, and `infra/` is the rest of the map.
      Flip it to private: Settings → General → Change repository visibility.
- [ ] Cloudflare Worker cron deployed (code is in `infra/cron-worker`; deploy needs your account)
- [ ] **Nothing in Phase 2/3/4 has been clicked through in a browser.** `tsc --noEmit`, 151 unit
      tests and `next build` pass. The landing page is now the one screen that has: shot in a real
      headless browser at 390, 834 and 1440. The way to do it here is the Scrapling MCP
      (`browser_open` with `additional_args.viewport` → `browser_fetch` → `browser_screenshot`);
      the Qoder in-app browser pane reports
      `NATIVE_BROWSER_VIEWPORT_UNAVAILABLE` and refuses to capture, so do not waste a turn on it.
      The rest of the design gate (portal and admin, light + dark) is still owed, and the Google
      OAuth flow has never run against real credentials.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
