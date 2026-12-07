# Security Standard

The platform holds minors' and applicants' PII (DOB, photos, certificates, phone numbers) and
controls admissions and grades. Treat it as sensitive by default. OWASP ASVS L2 as the baseline.

## 1. Identity & sessions

- Better Auth with DB-backed sessions, httpOnly + secure + sameSite=lax cookies, rolling expiry
  (7 days idle / 30 days absolute). Rotate session on password change and role change.
- Passwords: min 10 chars, zxcvbn strength ≥ 3, hashed with argon2id (or Better Auth default scrypt).
  Never log, never email, never store plaintext.
- Activation and password-reset links: single-use, hashed at rest, 24h expiry (activation) / 1h
  (reset), bound to user id + purpose. Rate-limited.
- Optional email OTP / magic link for students who prefer no password.
- Admin accounts: enforce 2FA (TOTP) before launch; separate elevated session for destructive actions.

## 2. Authorization

- Roles: `SUPER_ADMIN`, `ADMIN`, `FACILITATOR`, `STUDENT`. Applicants are not users.
- Central `requireRole` / `requireStudentSelf` guards in every server action and route handler.
- Student queries always scoped by `session.user.id`; IDs in URLs are verified against ownership.
- Facilitators see only their modules' rosters/grades; admins see cohort; super admin sees all.
- Deny by default. New routes must declare their access explicitly.

## 3. Input & output

- Zod validation on every boundary (form, action, route, webhook). Reject unknown fields.
- XSS: React escapes by default. **Never** `dangerouslySetInnerHTML` with user data. Admin-authored
  news body may use MDX sanitized with a strict allow-list; strip `<script>`, event handlers, `javascript:`.
- No SQL exists in this stack, so the risk to write against is **Mongo operator injection**: a
  client sending `{"$ne": null}` or `{"$gt": ""}` where a string is expected turns an equality
  filter into a whole-collection match. The defense is structural — every filter in
  `src/lib/services/*` is written with literal field names, and no query builds a key from request
  input, so an operator can only appear where the code itself put one (`$in` over id arrays, `$gte`
  over zod-parsed dates). No `$where`, `$expr`, `$function` or `rawCommand` anywhere in `src/`, and
  text search goes through `escapeRegex()` (`src/lib/services/modules-admin.ts:21`) before it becomes
  a `RegExp`, so a submitted `.*` cannot scan the collection. Keep it that way: a `filter[key]`
  built from a client-supplied field name is the one change that would make this bullet false.
- CSRF: Server Actions + same-site cookies; route handlers that accept cookies verify origin.
- SSRF: never fetch arbitrary user URLs server-side.
- File uploads are content-sniffed (magic bytes), not just extension; re-encode images.
- Content-Disposition and `X-Content-Type-Options: nosniff` on downloads.

## 4. Headers & transport

Two layers set headers, and the split is deliberate: nginx (`infra/nginx/snippets/`) owns transport
policy for every response including static files; the app's proxy owns the CSP because only the app
knows the per-request nonce.

- CSP is built per request in `src/lib/csp.ts` and attached in `src/proxy.ts`: nonce-based,
  `'strict-dynamic'`, no `unsafe-inline` in `script-src`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `frame-ancestors 'none'`. `style-src` keeps `'unsafe-inline'` because Tailwind
  and Next inject `<style>` elements the nonce cannot reach. It ships as
  **`Content-Security-Policy-Report-Only`** until the browser pass over the built portal is done —
  enforcing an unverified policy is how an exam page gets silently blocked. Flip `ENFORCE` in
  `src/lib/csp.ts` when `csp.test.ts` and a real click-through both agree.
- `X-Frame-Options: SAMEORIGIN` stays in the nginx snippet *because* the CSP is report-only and
  therefore enforces nothing; `frame-ancestors` is what will eventually replace it.
- HSTS `max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, Referrer-Policy
  `strict-origin-when-cross-origin`, Permissions-Policy `camera=(), microphone=(), geolocation=(),
  payment=()`. HTTPS only; port 80 exists solely for ACME and redirects.
- Exactly one CSP, from exactly one place. A second `add_header Content-Security-Policy` in nginx
  means the browser enforces neither and the gap is invisible.
- HTTPS only. Secrets live in `/opt/sob/secrets/*.env` on the VPS (640, `root:sob-deploy`) and as
  Cloudflare Worker secrets — never in the repo, an image layer, or the client bundle.

## 5. Files & storage

- Private R2 bucket; no public object URLs for documents/photos used in review.
- Uploads via short-lived presigned PUT scoped to key + content-type + size.
- Allow-list: PDF/JPG/PNG/WebP. Certificates ≤ 5 MB, photo ≤ 3 MB. Verify on server after upload;
  delete invalid objects.
- Download via 5-minute signed GET after authorization check. Log access to sensitive docs.
- Serve user-uploaded images from a separate origin or with `Content-Disposition: attachment` where
  possible. Strip EXIF (including GPS) from photos.
- Optional malware scan hook before making a document available.

## 6. Abuse & rate limits

- Application submit: 3/hour/IP, 1 per email (duplicates flagged, not silently dropped).
- Login: 5 attempts / 15 min / account+IP, exponential backoff, generic error text.
- Activation/reset/track lookups: 5/hour/IP; tracking requires email **and** reference.
- Attendance/exam submit: session-bound idempotency.
- Upload: 20/hour/user.
- Public certificate verification: rate-limit and require exact verification number (no listing).
- Every `/IP` above is only as good as the address the app is told. `clientKey()` reads the
  leftmost `x-forwarded-for`, so the proxy must **overwrite** that header, not append to it:
  `infra/nginx/snippets/sob-proxy-headers.conf` sets `X-Forwarded-For $remote_addr`. The usual
  nginx idiom, `$proxy_add_x_forwarded_for`, keeps whatever the visitor sent as the leftmost entry
  and hands an attacker a machine that mints fresh rate-limit buckets with one header. Verified on
  the box by requesting a probe location with a forged `X-Forwarded-For: 8.8.8.8` and reading back
  `$remote_addr`; if Cloudflare proxying is ever enabled this must change to the append form plus a
  `set_real_ip_from` block for Cloudflare's ranges, or every visitor shares one bucket.

## 7. Data protection & privacy

- Consent recorded for application processing and separately for public use of photos/testimonials.
- PII at rest encrypted by the DB provider; application documents in private storage only.
- Backups: Neon PITR + nightly encrypted `pg_dump` to R2, 30-day retention, quarterly restore test.
- Retention: unsuccessful applications purged/anonymized after 12 months; student records retained
  per PIGD policy; deletion requests honored where lawful.
- Field-level minimization: no data collected that the Word spec doesn't require.
- Audit logs immutable (append-only), retained 2 years, include actor, IP, action, entity, diff.

## 8. Third parties

- Resend: verified sending domain with SPF/DKIM/DMARC; webhook signing verified.
- Cloudflare R2: separate API tokens per environment, least privilege.
- Google: OAuth per facilitator (no service account, no Workspace delegation) scoped to Calendar
  event creation only. Client secret in the VPS env, never the client. The refresh tokens we hold
  for named individuals are encrypted with AES-256-GCM under `GOOGLE_TOKEN_KEY`, so a database dump
  alone yields nothing usable; the key lives only in the server env (mode 600). Rotating the key
  invalidates every connection and staff must reconnect — see
  [ADR 0003](adr/0003-per-facilitator-google-oauth.md). Disconnecting revokes at Google first.
- NVIDIA NIM (`/api/chat`): the assistant sends public programme facts plus whatever a visitor typed.
  No student, applicant or staff record is ever in that prompt, which is the only reason an anonymous
  visitor may use it. `NVIDIA_API_KEY` is server-env only, and `nvapi-` shaped keys are redacted out
  of error text — see [ADR 0005](adr/0005-nvidia-nim-for-the-assistant.md).
- Upstash, Sentry: scrub PII from events (no emails, no document contents, no passwords).
  For Sentry that rule lives in one file — `src/lib/sentry-filter.ts` — and is tested, because a
  scrubber that quietly stops working is a leak nobody can see. Two layers: `dataCollection` stops
  the SDK gathering Mongo query parameters and result documents, HTTP bodies, `/api/chat` prompt
  text, cookies and the client IP at all; `beforeSend` then redacts what those switches cannot
  reach, which is a bearer token carried in a *path* (`/verify/<token>`), an OAuth `code`/`state`
  on the callback, an `X-Amz-Signature` quoted in a fetch error, a provider key quoted into an error
  (`nvapi-…`, `sk-…`), and the local part of any email
  address (`g***@pigds.org`). Session replay is sampled at zero and runs only on a session that
  errored, with every text node masked and all media blocked.

## 9. Exam integrity

- One attempt per student per assessment (DB unique constraint).
- Server-side timer: opening/closing enforced on submit, not just UI.
- Answers saved incrementally with server timestamp; late submit rejected.
- Shuffle questions/options per attempt; do not reveal correct answers until results are published.
- Log suspicious actions (multiple tabs, repeated submits) for admin review.

## 10. Review checklist (security-reviewer agent)

- [ ] Every new action/route has explicit authz + zod validation
- [ ] No user input reaches HTML/SQL/filesystem unsanitized
- [ ] Uploads validated server-side, stored private, served signed
- [ ] Idempotency on all retryable mutations
- [ ] Rate limits on public/enumerable endpoints
- [ ] No secrets/PII in logs, Sentry, URLs, or client bundles
- [ ] Audit entry for admin mutations
- [ ] CSP/headers intact; no new `unsafe-*`
- [ ] Dependencies scanned (`pnpm audit`), no criticals
