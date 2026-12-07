# Testing, QA & Launch Checklist

## 1. Layers

- **Unit (Vitest):** validation schemas, ID generation, attendance window math, grading, eligibility,
  date/timezone helpers, reminder scheduling.
- **Integration (Vitest + test DB):** server actions with authz, transactions, idempotency, outbox.
- **E2E (Playwright):** the full programme lifecycle; mobile + desktop projects; dark mode; axe scan.
- **Manual:** email rendering in Gmail/Outlook/Apple Mail; Meet join; slow-3G and offline; 200% text.

## 2. Required E2E journeys (from the Word doc's final testing)

1. Apply form end-to-end with uploads → success + reference number.
2. Receipt email logged (test inbox); duplicate email flagged.
3. Admin reviews application, opens documents, approves → admission email with reg ID + link.
4. Student activates account, sets password, signs in.
5. Dashboard shows profile, modules, calendar, next class + Meet link.
6. Admin creates module + session → Meet link generated → student sees it.
7. Attendance: button locked before window, unlocks 10 min before end, records once, repeat blocked,
   admin correction audited.
8. Assignment submit (file) → admin grades → student sees grade.
9. Assessment: student starts, answers autosave, timer server-enforced, submit, auto-graded,
   result published.
10. Reminder cron sends 3d/1d/1h (time frozen in test).
11. Reschedule class → Meet link stable, students notified.
12. Reject application → unsuccessful email.
13. Graduation: eligibility, awards, certificate PDF + public verification by number.
14. News publish → appears on public site; unpublish removes.
15. Permissions: each role can/can't reach the right routes.

## 3. Test environment

- Separate Neon branch + R2 test bucket + Resend test mode + test Google calendar.
- Seed script: 1 cohort, 3 facilitators, 12 students across statuses, 9 modules, 2 assessments,
  attendance history, 1 certificate, 4 news posts. Deterministic dates relative to `now`.
- Freeze time (`vi.setSystemTime` / Playwright clock) for window and reminder tests.

## 4. Quality gates (CI)

```
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm audit --audit-level=high
```
- No critical/high vulns. No `any` regressions. No failing axe criticals.
- Lighthouse (mobile): Performance ≥ 90, Accessibility ≥ 95, Best-practices ≥ 95 on public pages.

## 5. Device matrix

- 320 (small), 390 (iPhone), 414, 768 (tablet), 834 (iPad), 1024, 1280, 1440, 1920.
- Light + dark. 100% and 200% text. Portrait + landscape. Slow 3G + offline for forms/exam.

## 6. Launch checklist

- [ ] Registration open/close + countdown correct in WAT; auto-close verified
- [ ] Emails deliver (SPF/DKIM/DMARC pass), templates render, links work
- [ ] Meet links resolve for a student account without Google
- [ ] Uploads private, signed URLs expire; photos EXIF-stripped
- [ ] Backups configured + restore rehearsal done
- [ ] Audit log records admin decisions
- [ ] Rate limits active; enumeration blocked
- [ ] 2FA enabled for admins; secrets set for prod
- [ ] 404/500/offline pages styled
- [ ] User guide + admin training delivered
- [ ] Owner sign-off on UAT
