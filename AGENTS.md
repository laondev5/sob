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
- **Teaching writes go through `teachingScope()`** ([src/lib/services/teaching.ts](src/lib/services/teaching.ts)).
  An instructor owns only the months where `modules.instructorId === their user id`; staff (`admin`,
  `super_admin`) can write any month as themselves or act as a named instructor with `?as=<userId>`.
  Every course page, editor, action and Google route reads the same scope, so the URL cannot widen it.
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
- [x] **Submit no longer ends in "We could not load this page"** (11 Dec 2026). The wizard's
      `subheading()` called `useMemo` from a plain helper, so the render that swapped in the
      success panel called one hook fewer than the previous one; React threw and the route
      boundary replaced a *successfully* created application — in the database, received email
      and all — with the crash screen. Reproduced in a real browser against the seeded DB: the
      row was created, then the panel vanished. Applying now shows the reference; the wizard
      keeps zero hooks in helpers.
- [x] **The admission email is the office's copy** (11 Dec 2026): "Dear {name}," a details block
      (Programme / Cohort / registration number / Classes begin), the activation step with the
      single-use 14-day wording, the "Before classes begin" checklist, and an Admissions Team
      signature and footer that both carry `CONTACT_EMAIL`. Two bugs fell out on the way: the
      shell still said "Sanctuary of Grace · Kaduna", and `cohort.startsAt.toDateString()`
      formatted in the server's zone, so the Lagos midnight start mailed itself as "Sunday,
      31 January" instead of Monday, 1 February — both admission paths now use `formatWat`.
      The landing provenance caption and the "Port Harcourt outward" / "serial an employer"
      copy are gone per the owner's review (11 Dec 2026).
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
- [ ] **Production database has the syllabus but still no cohort, students or news** (16 Dec 2026:
      `pnpm db:curriculum` applied the nine shared-syllabus modules through the SSH tunnel — 9 created,
      re-run updated 9, `/programme` renders them live). Still 0 cohorts, students, publications and no
      `settings` document with `key: "programme"`, so `/apply` answers `?note=no-cohort` and the
      newsroom is empty. Most of the rest is admin work in the UI: news (`/admin/news`) and settings
      (`/admin/settings`) have working forms, and so does the cohort (`/admin/cohorts`). `pnpm db:cohort`
      is deliberately blocked on real dates: the application window is printed on `/apply` and quoted
      to applicants, so a guessed deadline is a wrong promise to strangers, not a placeholder. Students
      arrive through admissions, not data entry.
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
- [x] **The landing page moves, and every pixel of it is real** (8 Dec 2026, second pass on the
      owner's review). He rejected the first rebuild — *"the landing page is still not good enough
      and i dont want those ai generated images"* — and named four things: snap scroll, a hero
      background video, entrance animation, and a stacked second section with the image and text
      alternating. All four are in, and `public/images/{hero,field,butterfly,leaf}.jpg` (the
      ImageGen forest set) is **deleted from the tree** — nothing AI-generated is referenced
      anywhere, including the dev news covers. What replaced them is PIGD's own footage, pulled
      from their YouTube channel with `yt-dlp` and cut in `ffmpeg`:
      `public/media/waterway-loop.mp4` (19.8 s, 1280×720, 1.0 MB, silent, a seam-free boomerang of
      a mangrove-islet pan from the Azubie-Okujagu film) behind the hero, plus four stills. (**That
      footage was removed by the global rebrand of 14 Dec 2026** — see that bullet; only the `forest`
      hero loop and licensed stock stills remain.) The
      stills from the 480p uploads are soft at large sizes and that is the source, not the pipeline
      — a sharper brochure needs stills the office shoots, or the master files, not a re-encode.
      How each piece holds up:
      * **Snap** is `scroll-snap-type: y proximity` on `html`, never `mandatory` — the sections are
        uneven heights and mandatory would make the middle of a long one unreachable. It sits
        inside `prefers-reduced-motion: no-preference` *and* `@supports`, because snapping is
        motion. `--snap-top: 76px` is the sticky header plus its border; a snap point that does not
        clear it puts the section eyebrow under the bar.
      * **Stack** is `position: sticky`, not `animation-timeline: view()`: scroll-driven animation
        is Chromium-only and the Safari/Firefox answer to it is "the cards simply appear". Each card
        pins 16px lower than the last (`--i`), cards are opaque, and below 900px they go
        `position: static` — a card taller than the viewport cannot be sticky-read. The alternation
        is `.stack-card:nth-child(even) .stack-media { order: 2 }`, which cannot desync from markup —
        and it needs a matching `grid-template-columns: .88fr 1.12fr` on the even card, because
        `order` moves an item into the *other* track while the tracks stay where they were, so
        without the mirror every alternating panel put the picture in the narrow column (measured:
        448px against 570px). `.stack-body` carries `min-width: 0` for the same class of bug: a
        grid track's automatic minimum is its min-content width, so a long heading could eat picture
        width differently per card.
      * **The frames are shown at their own ratio.** The stills are cut from 480p field films, so
        they are letterbox wide (~2.4:1). A square media box does not just crop them, it crops *half*
        each composition and turns a wide establishing shot into a soft zoom — the aerial of the
        flooded waterfront came out as an unreadable smear. `.stack-media` is now `16/10` with the
        picture column the wider half. (Next's optimizer refuses to enlarge past the 1400px source,
        so a `w=1920` request costs 68 KB to deliver the same 1400×574 pixels — the softness in a
        DPR-2 screenshot is the capture, not the file.)
      * **Entrance** is the fail-open `Reveal`. Nothing puts `opacity: 0` into the SSR HTML — proved
        by grepping the served document for it and getting zero matches.
      * The hero `<video>` is `muted loop playsInline preload="metadata"` with a poster exported
        from its own first frame, and the dev server answers its Range request `206` — which is
        what Safari needs to play it at all. `display: none` under reduced motion, so that browser
        gets the still.
      * **There is no video about this programme to link to.** The owner asked for footage of the
        platform itself to be found online; searched, and it does not exist — the School of
        Biodiversity has never been filmed, because it has never run. What exists is PIGD's field
        work, on two channels (`@primeinitiativeforgreendev1162`, `@pigdgreen`: World Water Day,
        VOTE4CLIMATE, LCOY Nigeria, the Ogbogoro fishermen film). That is what the page now uses, and
        the credit line under the stack says so in those words. Any "programme showreel" would have
        to be shot. **Superseded 14 Dec 2026:** the regional footage is gone and the page credits
        licensed Pexels stock instead; the conclusion above — nothing about the programme has ever
        been filmed — still stands.
      Proved in a real headless browser at 390, 834 and 1440: the video decoded and ran
      (`currentTime` 18.13 → 18.81 in 0.9 s, `readyState` 4, `paused: false`), three cards measured
      pinned at 96/112/128 with identical 570×356 frames and the middle picture on the right, and the
      mobile cards went static with the image leading.
      Three things found on the way and fixed, none of them cosmetic:
      * `src/app/(auth)/layout.tsx` was quoting a student who does not exist — *"Amina Yusuf,
        Cohort C2027"* — on the screen an applicant stares at before being accepted. It now states
        what is true: PIGD's work since 2014 turned into a syllabus.
      * The contact address had **two sources**. `/programme` and the landing FAQ printed the
        build-time `DEFAULT_CONTACT_EMAIL` while the footer, `/privacy`, `/terms` and `/verify`
        printed `settings.contactEmail` — so an admin editing it at `/admin/settings` moved half
        the site. Both pages now read the setting, and the fallback string is the address the
        deployment actually uses rather than an older guess.
      * `BrandLockup` passed `width`/`height` with no `sizes`, so Next defaulted the hint to `100vw`
        and every public page fetched an 86px logo at `w=3840` — 38.9 KB instead of 7.3 KB, twice.
        A fixed-size element needs a fixed-size hint; proved by reloading cold and reading the
        network log.
- [x] **The stack is a deck of screens, not a column of cards** (8 Dec 2026, third pass). The
      owner pointed at the "Fieldwork, not slides" section and said *"each of the card should take
      95% of the screen and it should use stack card animation"* — from a screenshot of the page as
      it was **before** the second pass, which is worth noting because the live HTML he was quoting
      had no such cards any more. Measured now: each panel is 1368px on a 1440 viewport — exactly
      95vw — and 755px tall, which is 95% of the space under the sticky header, so the deck covers
      95% of the screen and still leaves its own bottom edge visible. Three things that had to
      change to get there:
      * the track **breaks out of `.wrap`**, because a 95vw card cannot live inside a 1200px centred
        column; it carries `padding-inline: max(2.5vw, 16px)` instead, which is why mobile lands on
        91.8vw rather than 95 — the 16px floor keeps the edge off the screen on a phone.
      * the split went **vertical**. Two columns inside a 755px card means the picture box is ~500px
        tall, and these stills are 2.4:1 letterbox frames, so half of every composition was cropped
        away and zoomed. Stacked top-and-bottom, the frame gets 1291×459 — a *downscale* from the
        1400px source, which is the only way this footage looks sharp.
      * `min-height`, never `height`: at 200% font scaling the words win and the card grows, and the
        picture is the part that gives way. Failure mode 2 applies to a hero card as much as to a
        table.
      Alternation is now `flex-direction: column-reverse` on every second card, scoped to
      `min-width: 900px` — on a phone each card is its own scrolling slide and the image always
      leads. Below that breakpoint the cards are `position: static`, because a sticky card taller
      than the viewport never shows its bottom.
- [x] **The hero is the office's 4K drone shot, compressed to something a phone can load**
      (8 Dec 2026). `13360655_3840_2160_60fps.mp4` — 15.3 s, 3840×2160@60, 145 MB, silent — is now
      `public/media/forest-loop.mp4`: 1280×720@30, 16.0 s, **2.2 MB**, H.264 high@3.1, CRF 34,
      `+faststart`, no audio track. The pipeline is downscale-then-reverse, never
      reverse-then-downscale: `ffmpeg -vf reverse` buffers the whole clip, and reversing 4K would have
      asked for ~2.8 GB. It is boomeranged (8 s forward, 8 s back) so the loop seam is invisible. The
      first pass at 1080p came out at 11.4 MB, which is not a hero background, it is a download — the
      720p pass is what made it ship-shaped. Proved in a real browser: `readyState` 4, `currentTime`
      advancing 0.913 s per 0.9 s of wall clock, `muted` and `playsInline` true, and
      `forest-poster.jpg` exported from the *final* file rather than the source so the two cannot
      disagree. Two things the owner needs to know, neither fixable in code: this is **stock
      rainforest, not the Niger Delta** — the transmission tower top-right is not a PIGD site and the
      filename is a stock-library id, which is why "Frames from PIGD's own field films" stays under
      the stack section and is not printed under the hero — and **the licence is unverifiable from
      here**, so confirm the rights before this is deployed.
- [x] **Two Magic UI components are vendored, and both had to be made fail-open to earn their place**
      (8 Dec 2026). `src/components/ui/animated-list.tsx` and `src/components/ui/bento-grid.tsx` are
      copied from the registry, per §2: UI accents are patterns we own, not runtime dependencies.
      * **AnimatedList** drops items in one at a time on the library's own spring (stiffness 350,
        damping 40). The registry renders `initial={{scale:0, opacity:0}}` and keeps only `index + 1`
        children in the tree, so the HTML it serves carries one item and the rest appear only once
        JavaScript runs — the blank-band bug, plus two of three promises invisible to a crawler. Here
        every child is always rendered and the hidden state is applied imperatively, client-side, at
        the moment the sequence starts, so nothing is hidden unless it is about to move. The registry
        also reverses its slice as the index advances, which is right for a notification feed and
        wrong for a sentence split across three rows, so reading order is kept. Proved by sampling
        opacity every 60 ms after a scroll: `1 1 1 → 0 1 1 → 0.39 1 1 → 0.87 1 1 → 0.93 0 1 → … →
        1 1 1` — staggered, and everything ends visible.
      * **BentoGrid** ships `bg-white`, `text-neutral-700` and a `group-hover:bg-black/[.03]` wash —
        three hard-coded colours, and a card that stays white in dark mode is failure mode 4 — and its
        CTA link is `opacity-0` until hover. Hover does not exist on a phone, and that link carries
        the facilitator's name, which is information an applicant chooses on, not a decoration that
        may be withheld. The surface and the wash are built from `--tint` in `globals.css`; the CTA is
        always rendered and the hover moves the arrow and lifts the card instead. `auto-rows-[22rem]`
        is a minimum now, because a fixed height on a text container is failure mode 2.
      **Why the curriculum cards were all green:** `src/lib/module-art.ts` mapped `compass`,
      `line-chart` and `clipboard-check`, while `scripts/seed.ts` writes `trees`, `binoculars`,
      `users` and `cloud-sun`. Four of the nine modules fell through to a fallback that handed out
      `tone: "leaf"`, so the landing page printed three green cards in a row. Every seeded icon is
      named now, and the fallback hashes the key through `toneFor()` so an unmapped icon gets a stable
      colour of its own instead of joining a green run. Measured at 1440: bento widths 757 / 371 /
      1144 (the 2-1-3 spans), deck tints `#2f7d52`, `#2c6e9b`, `#c2593b`. No horizontal overflow at
      390 (`scrollWidth` 390 = `clientWidth` 390) and no text overflow in the 249px-wide card at 834.
      * **Where the motion went:** four lists use AnimatedList — the three promises, the four
        application steps, the eligibility checklist, the FAQ — and the news and bento cards stagger
        through `Reveal`. That is the whole page; no parallax, no looping decoration, because the
        brief was colourful and school-like, not busy. Two things the wrap broke on the way: a grid
        cannot take AnimatedList (the component is `flex flex-col` by design, so the FAQ wrap is a
        `div` and the news grid stays a `Reveal` per card), and wrapping a card in a plain `div`
        silently removes the stretch a grid item used to give it — the third news card came back
        20px short until `NewsCard` grew a `className` and the caller passed `h-full`. Proved on a
        fresh mount, not a replay: at the top of the page all four FAQ items read `1` (they are
        never hidden before the script runs), then cascade `0.39 → 0.6 → 0 → 0.11 → … → 1`, and
        after the sequence no element anywhere on the page is left at `opacity: 0`.
- [x] **`/programme` opens on a photograph, and the deck below it is the vendored BentoGrid**
      (8 Dec 2026). `.page-hero` in `globals.css` is the pattern every public subpage should use:
      the image is the band, the scrim is a `::after` pseudo-element on the section (never a wrapper
      around the copy), and the fact tiles are `.hero-glass` — a translucent forest panel with a
      cream hairline — because four cream cards over a photograph read as a form laid on top of it.
      The scrim flips from horizontal to **vertical below 767px**: on a phone the words and the
      picture share one column, so a left-to-right gradient protects nothing and the band goes muddy.
      Three findings worth keeping:
      * **The full-bleed bug behind the owner's "this are not looking proper."** BentoCard's media
        box carried `w-full` *and* `-mx-6`. A block box with `width: 100%` is 100% of the
        **content** box, so the negative margins moved it 24px left and never widened it — every
        stacked bento photo was flush left with a 48px gap down its right edge. `width: auto` is
        what lets the negative margins add their 48px back. `w-full` now belongs to the inset
        (`imageSide`) branch only.
      * **Failure mode 7 was live in the CTA.** The bento link is `inline-flex`, so it sized to its
        label and ran straight out of the narrow card, sliced in half by `overflow-hidden` at 834.
        `max-w-full` on the link and `min-w-0` on the label are both required — a flex item's
        automatic minimum is its min-content width, so `truncate` alone cannot shrink. The shared
        label is now "Where this fits", which fits everywhere without an ellipsis.
      * **Provenance is stated per frame, not per page.** The stills split two ways: PIGD's own
        field films (`regrowth`, `climate-march`, `waterway-*`, cut from the 480p YouTube uploads)
        and licensed Pexels stock (`field-creek` 39027002, `livelihood-net` 2131904,
        `landscape-chief` 34735506, the portraits, `science-lab`, and both hero loops). A blanket
        "all stock" over a Niger Delta creek is as false as "our fieldwork" over a stock canoe, so
        `/programme` now names which of its three phase pictures is which. **Superseded 14 Dec
        2026:** the field-film stills are deleted, and every picture on `/programme` and the landing
        deck is now licensed stock with a visible credit — which is why the per-frame split no
        longer exists.
- [x] **`pnpm db:seed` is re-runnable.** It matched the fixture student on `userId`, but the seed
      email moved from `pigd.org` to `pigds.org` after the first run, so the lookup missed the row
      that was already there and the insert died on `uniq_reg` — which also meant everything after
      the students block (publications, settings) never got written, so a failed seed silently left
      stale data behind. It now matches on `regId`, the index that actually refuses the duplicate.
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
- [x] **Owner's five-feature slice built and clicked through (11 Dec 2026).**
      * **Cohorts are full CRUD.** `/admin/cohorts` creates, edits and deletes; delete is
        `super_admin`-only and refuses a cohort anything points at — the UI offers *archive* instead
        (`status: archived`), which keeps students, results and certificate serials intact.
        `idFormat` freezes once students exist; the name freezes once certificate serials exist.
      * **Applicants' documents preview in admin.** `/admin/applications/[id]` mints a 2-minute inline
        signed URL behind an ownership check and renders the O'Level result and passport in a dialog
        (`DocumentPreview`, blob-loaded, Retry on failure); Download gets a 10-minute URL. Proved with a
        real application (`Cohort 2027/A003`) whose two R2 objects decoded in the dialog.
      * **Papers take MCQ and fill-the-gap questions, scored on submit.** `assessment_questions` rows
        carry `type`, and fill rows carry `accept[]` + `caseSensitive`; `fillMatches` folds NFKC,
        collapses whitespace and lower-cases unless the question says otherwise. The bank editor has a
        card mode and a bulk text mode (`␟`-separated, `=` prefix marks a fill row), replaces the bank
        atomically, and locks once the window is open or any attempt has started. Proved end to end: a
        3-question / 6-mark paper was authored through the bulk editor, sat by the seeded student in a
        real browser (answers autosaved server-side as chosen), and scored **6/6 = 100%** on submit.
        Admin stats, an attempts table (highest first, auto-closed flagged) and the student's released
        per-question review all render from the same records.
      * **Students monitor their own performance.** `/portal/results` shows the running weighted
        record with every component's weight and meter, the papers one by one (Held → score once
        released), marked assignments with feedback, grade bands, and the dispute path. Held results are
        honest about it: a paper's score is invisible until `publishResultsAt`, whichever way the page
        is reached.
      * **Certificates are designable and correctable.** `/admin/certificates/design` uploads the logo,
        seal and signatures (public `brand/` objects, byte-checked, tracked for cleanup) and saves a
        `settings` design document; `/admin/certificates/[id]` edits one issued certificate with
        redacted before/after audit rows; `/verify/[token]` renders the same face publicly. Issuance
        derives `holderName` from the student record, never from free input.
      Three bugs fell out of the browser pass and are fixed: `rowsFromDocs()` was exported from a
      `"use client"` module and called by the paper page's Server Component (500 — moved to
      `src/lib/assessment-draft.ts`); `QuestionBankEditor` called `useMemo` conditionally, so toggling
      bulk mode changed the hook count and React replaced the page with its error boundary; and four
      "results release" sentences printed `openAt`/`closeAt` instead of `publishResultsAt`, telling a
      student their score would appear on the day the window opened. Both pages now print the publish
      date from the list item, which carries it explicitly.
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
- [x] **Global rebrand: the school is not presented as a national initiative** (14 Dec 2026,
      owner's call). Every user-visible reference to Nigeria, Kaduna, PIGD and West Africa Time is
      gone from `src/`; the school now reads as an independent, internationally accessible
      institution. What changed and what deliberately did not:
      * **Copy and metadata** — site name stays "School of Biodiversity" but every description,
        title and JSON-LD entry dropped "Nigeria"/"Rivers State"/"Kaduna"; `/apply`, `/programme`,
        `/terms`, `/privacy`, `/track`, `/verify`, the auth panel, both mail templates and the
        assistant's grounding prompt now speak of students "in every country" and state there is no
        nationality or residency requirement. `/privacy` gained an "International applicants"
        section and `/terms` names "the jurisdiction in which the school's operator is established"
        instead of a country, so the legal pages stay coherent without naming one.
      * **Qualifications were regional, now neutral** — WAEC/NECO/GCE and OND/HND/O'Level left the
        application form, its review panel, the admissions email and both legal pages; they read
        "secondary school certificate", "diploma", "bachelor's degree" and so on.
        `src/lib/validation/application.ts` and the wizard's consent copy carry the same change.
      * **Time labels print UTC+1, the timezone stays `Africa/Lagos`.** Every visible "WAT" is now
        "UTC+1" across portal, admin, emails and the assistant prompt; the IANA identifier, the cron
        evaluation and `formatWat()` are untouched, because the schedule is a real place's clock, not
        copy.
      * **The footer's "Kaduna, Nigeria · © PIGD" is gone**, the sidebar's two-line wordmark is the
        school's name, and all PIGD/"A PIGD PROGRAMME" branding is out — including the supplied
        logo's baked tagline, which `scripts/brand-assets.py` now strips (`strip_tagline()`), so the
        lockup is 1200×403 and `brand.tsx` matches.
      * **All region-specific imagery is deleted** — the PIGD field stills, both lo-fi loops and the
        four avatar photographs are removed from `public/media/`. `/programme`'s hero and phase
        pictures and the landing hero/deck now use licensed Pexels stock that tells the story
        (mangrove channel, wetland dawn, seedling, community planting), each with an honest credit
        line; the hero proof row that used to show `avatar-*.jpg` is now icon tiles, per the owner's
        ask.
      * **Scripts and seeds** — `scripts/seed.ts` facilitators, session topics and news items were
        renamed to internationally neutral people and places so a seeded environment no longer
        contradicts the brand.
      * **Still true internally:** the database, deployment and timezone remain where they are; this
        was a presentation change, not a relocation, and the assistant is still grounded on the
        programme's own public data only.
- [x] **Instructor workspace, the real syllabus, and admin teaching as either** (16 Dec 2026).
  * **The curriculum is transcribed in the repo.** `scripts/curriculum-data.ts` carries the nine
    months of the final-draft PIGD curriculum (titles, topics, outcomes, teaching notes, activities;
    month 9 is marked `isAssessment`). `pnpm db:curriculum` upserts them as shared-syllabus
    `modules` (`cohortId: null`, keyed by `position`), is idempotent and preserves `createdAt` and
    `instructorId`; `--check` prints the plan and writes nothing. It is the only script meant for
    production programme data — never `pnpm db:seed`.
  * **`instructor` is a real role with its own door.** `/instructor/sign-in` issues the same Better
    Auth session; `src/proxy.ts` sends `/instructor/*` there and keeps instructors out of `/admin`
    and `/portal`; `homeFor()` routes them to `/instructor`. The workspace has an overview
    (`/instructor`), a calendar of their classes (`/instructor/calendar`) and full CRUD on their
    months (`/instructor/courses`, `/new`, `/[id]`): module details, materials, sessions, Meet room
    and roster. Ownership lives on `modules.instructorId`; `canManageModule()` is the one check.
  * **Instructors connect their own Gmail.** `/api/google/connect` and the callback work from the
    instructor workspace; the token stays sealed on `google_connections` keyed to that user, and a
    class can only be hosted by the month's owner.
  * **Admin oversight and acting as an instructor.** `/admin/instructors` creates, edits (password
    change revokes sessions) and deletes instructor accounts — delete refuses while the account still
    owns a month. Any staff member can open `/instructor?as=<instructorUserId>` and every page and
    action then runs as that instructor (`teachingScope()`); with no `as`, admin and super_admin
    teach as themselves on any month. `/admin` links to both the instructor workspace and the
    accounts page.
  * Proved in the dev browser and against the local replica set: instructor create/edit/delete with
    audit rows, sign-in and role redirects, an instructor getting 404 on a month they do not own,
    admin unassigning a month in the editor before the delete succeeded, admin acting as the
    instructor, admin editing a month from the instructor workspace, and a material created from
    that workspace with an `audit_logs` row. Unit tests lack coverage of `teachingScope()` — the
    checks above are manual.
- [x] **New instructors get a welcome email and are made to replace the temporary password**
      (16 Dec 2026). Creating an instructor at `/admin/instructors` now sends `instructor_welcome`
      (`src/emails/instructor-welcome.tsx`) through `email/send.ts` — logged to `email_log`, audited
      as `instructor.create` with `welcomeEmail: "sent"|"skipped"|"failed"`. Per `auth-and-roles.md`
      §1 the email carries **no password**: it names the sign-in address, says the office will share
      the temporary password directly, and points at "Reset your password" if it never arrived. The
      create modal's toast says whether the email went out. Each instructor row gained a "Welcome
      email" button (`sendInstructorWelcomeAction`, audited `instructor.welcome_email`) so an
      account that already exists — the production `johndev42@gmail.com` one was created before this
      — can be sent it too. `user.mustChangePassword` is set on create and on an admin password
      edit; `/instructor`'s layout replaces the workspace with a "Choose your own password" card
      until `ChangePasswordForm initial` succeeds and `passwordChangedAction` clears the flag
      (audited `account.password_changed`), and the admin list shows a "Password change pending"
      badge meanwhile. Proved in the real browser against the local replica set: create → sent
      email (`email_log` + audit) → instructor signs in → blocked card → change → workspace opens,
      flag cleared, audit row written, old temp password 401 / new 200; resend button sends a
      second email and writes its audit row; admin password reset re-flags the account and revokes
      its sessions; an admin opening `/instructor` is not blocked; test instructor deleted afterwards.
- [x] **Every data display has a table/cards toggle and pagination** (16 Dec 2026). Shared
      `DataTable`, `ViewToggle` and `Pager` components in `src/components/ui/data-view.tsx`, with
      shared `pageOf`/`paginate` helpers in `src/lib/pagination.ts`. Every admin, instructor and
      portal list now defaults to table view with an explicit cards toggle, and every list is
      paginated. URL params preserve filters across page changes and view switches. Pages updated:
      admin modules, timetable, instructor courses, calendar, portal assignments, attendance,
      calendar, modules. The other admin pages (applications, news, certificates, results,
      assignments, assessments, audit, instructors, cohorts, students) already had the toggle and
      pagination. Typecheck passes, all 185 tests pass. Deployed as `1f864a8`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
