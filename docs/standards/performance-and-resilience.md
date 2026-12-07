# Performance & Resilience — the 9 failure modes

Every project built on this template must survive these. Each item has a rule and an acceptance test.
This is the checklist from the owner's reference video, turned into engineering policy.

## 1. Bad connection

**Rule:** no dead-end spinners; every network action has timeout, retry, and offline handling.
**Do:** skeletons with reserved space; optimistic UI + rollback; `navigator.onLine` banner; queue form
submits with idempotency key; cache public pages at the edge; compressed images (AVIF/WebP), `next/font`
subsetting, JS budget < 180 KB gzip on public routes.
**Accept:** throttle to Slow 3G — apply form, login, dashboard and exam remain usable; killing network
mid-submit never creates a duplicate.

## 2. Big text / zoom

**Rule:** rem-based type, fluid containers, no fixed heights on text boxes; layouts reflow at 200%.
**Accept:** 200% browser font size and 200% zoom at 390px — no clipping, overlap, or hidden buttons.

## 3. Save is lost

**Rule:** long forms and exams autosave and survive back/refresh/close.
**Do:** application draft in `localStorage` (debounced) + server draft after step 1; RHF persistence;
exam answers saved server-side per question (1s debounce) + local mirror; `beforeunload` guard;
resume prompt with timestamp.
**Accept:** fill half the application/exam, refresh and press back — work is restored.

## 4. Dark mode

**Rule:** tokens only; every screen verified in light and dark; OS default + persisted choice; no flash.
**Accept:** no hard-coded hex in components; contrast ≥ 4.5:1; charts, status pills, inputs and
images all readable in dark; theme survives navigation and reload without flash.

## 5. Charged twice / double-submit

**Rule:** every retryable mutation is idempotent.
**Do:** unique idempotency keys on application submit, attendance check-in, exam submit, assignment
submit, email sends; DB unique constraints as the backstop; disable button while pending; server
returns the existing record on repeat.
**Accept:** double-click and refresh-resubmit produce exactly one record and one email.

## 6. Back button wipes it

**Rule:** nav state lives in the URL; back never loses context.
**Do:** wizard step `?step=`, filters/sort/page in query, selected tab in query, draft persistence;
`router.replace` for filter changes, `push` for real navigation.
**Accept:** go forward, press back — filters/step/scroll context intact; no duplicate history entries.

## 7. Long name / long content

**Rule:** every user string has an overflow strategy.
**Do:** `min-w-0` on flex children; `truncate` for emails/IDs; `line-clamp-2` for titles; table cells
with max-width + `title`; avatars with initials fallback; test data with 60-character names and
80-character module titles.
**Accept:** a 60-char full name and 3-line email never break cards, tables, nav, or emails.

## 8. Rotate / resize

**Rule:** responsive 320→1920, portrait and landscape; tables become cards on mobile.
**Do:** fluid grids (`minmax(0,1fr)`); dashboard sidebar → drawer < 1024; no fixed pixel widths on
content; test in DevTools device rotation.
**Accept:** rotating a tablet mid-form or mid-exam preserves entered data and layout integrity.

## 9. Script in name (injection)

**Rule:** treat all user content as hostile text.
**Do:** React escaping; never `dangerouslySetInnerHTML` with user data; sanitize admin MDX/news with a
strict allow-list; validate and escape on the server too; CSP; no `eval`; sanitize filenames; encode
in emails.
**Accept:** entering `<script>alert(1)</script>` as a name renders literally everywhere (UI, PDF,
email, admin table) and never executes.

## Additional budgets

- Public LCP < 2.5s on 4G; CLS < 0.1; INP < 200ms.
- Dashboard route JS < 250 KB gzip; charts lazy-loaded.
- DB queries indexed; lists paginated (25/page); no N+1.
- Images: responsive `sizes`, lazy below the fold, hero `priority`.
- Uptime: Sentry alerts on error rate and failed cron; `/api/health` for checks.

## Definition of done

Every feature PR states which of the 9 apply and how they were verified. No exceptions.
