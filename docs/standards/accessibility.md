# Accessibility Standard — WCAG 2.2 AA

Accessibility is a requirement, not a polish step. The audience includes low-bandwidth and older
devices; clarity is the brand.

## 1. Structure

- One `<h1>` per page; headings in order; landmarks (`header`, `nav`, `main`, `footer`).
- Skip-to-content link first in tab order.
- Page `<title>` and meta description unique and descriptive.
- Dashboards: current nav item `aria-current="page"`; breadcrumbs.

## 2. Keyboard & focus

- Everything operable by keyboard; no traps. Dialogs/drawers: focus in, Escape closes, focus returns.
- Visible focus ring (2px forest, 2px offset) on every interactive element — never `outline:none`
  without replacement.
- Logical tab order; no positive `tabindex`.
- Skip repeated nav; roving tabindex for tabs.

## 3. Forms

- Real `<label for>`; required marked visually and with `required`/`aria-required`.
- Errors: inline, text + icon, `aria-describedby`, `aria-invalid`; summary at top on submit.
- Never rely on color alone for status — pill includes text + dot; errors include icon + words.
- File uploads: announce accepted types/sizes; show progress and result to screen readers.

## 4. Visual

- Contrast ≥ 4.5:1 body, ≥ 3:1 large text and UI borders/icons. Gold on cream is decorative only.
- Don't disable zoom; text resizes to 200% without loss (no fixed-height text boxes).
- Target size ≥ 24×24 CSS px (2.2 AA); primary controls 44px.
- Respect `prefers-reduced-motion`; no motion-only meaning.
- Focus not obscured by sticky headers (scroll-margin).

## 5. Content & media

- Alt text for informative images; empty alt for decorative. Captions/transcripts for class recordings
  if published.
- Icons that convey meaning have accessible names; decorative icons `aria-hidden`.
- Plain language; expand abbreviations (O'Level, WAT) on first use.
- Time-limited actions (exam) warn before expiry and allow extension when policy permits.

## 6. Testing

- axe-core in Playwright on every route (0 criticals).
- Manual keyboard pass per flow; screen-reader spot check (NVDA + VoiceOver) on apply, exam, attendance.
- Test 200% text, 320px width, dark mode, and high-contrast OS setting.
- Verify table→card conversion retains headers as labels.

## 7. Checklist per page

- [ ] Single h1, ordered headings, landmarks
- [ ] Keyboard reachable, focus visible, dialog focus managed
- [ ] Labels + errors wired for every field
- [ ] Contrast and target sizes pass
- [ ] Alt text / accessible names
- [ ] 200% text + 320px survive
- [ ] Reduced motion honored
- [ ] axe clean
