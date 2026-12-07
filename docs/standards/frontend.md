# Frontend Standard (Next.js + shadcn/ui + Motion)

## 1. Rendering model

- App Router, Server Components by default. Add `"use client"` only at interactive leaves.
- Public pages: static/ISR where possible (programme page, news). Application/track/login: dynamic.
- Dashboards: dynamic, per-user, `no-store` for sensitive data.
- Data fetching in RSC via Drizzle queries in `src/lib/queries/*`. No client-side fetching for
  record data unless it's live-updating (attendance window, countdown).
- Use `next/image` with width/height, `sizes`, and R2 remote patterns. Hero images `priority`.

## 2. Structure

```
app/(public)/page.tsx                 landing
app/(public)/programme/page.tsx
app/(public)/news/[slug]/page.tsx
app/(public)/apply/page.tsx
app/(public)/track/page.tsx
app/(public)/verify/page.tsx
app/(auth)/login/page.tsx
app/(auth)/activate/[token]/page.tsx
app/(portal)/dashboard/page.tsx
app/(portal)/dashboard/modules/[id]/page.tsx
app/(portal)/dashboard/calendar/page.tsx
app/(portal)/dashboard/attendance/page.tsx
app/(portal)/dashboard/assessments/[id]/page.tsx
app/(portal)/dashboard/results/page.tsx
app/(admin)/admin/...
```

Route-group layouts own the sidebar/topbar; nested layouts own page headers.

## 3. Components

- shadcn primitives live in `components/ui` and are owned/copy-edited, not imported from a package.
- Feature components in `components/<feature>/`. One component per file, named export.
- Compose with `cn()`; variants via `cva`. No inline style objects except dynamic values.
- Icons: `lucide-react`, 16–20px, `aria-hidden` unless meaningful.
- Animation: `motion/react`. Shared variants in `lib/motion.ts`. `prefers-reduced-motion` respected
  globally via `<MotionConfig reducedMotion="user">`.
- Never use Magic UI components as opaque deps; copy the source into `components/magicui` and adapt.

## 4. Forms

- `react-hook-form` + `zodResolver(schema)`; schema imported from `lib/validation` (shared with server).
- Real `<label>` for every field; `aria-describedby` for hints/errors; error text tied to field.
- Disable submit while pending; show inline + toast feedback; preserve entered values on error.
- Multi-step application: step in URL (`?step=2`), answers in RHF + `localStorage` draft
  (debounced) + server draft after step 1; "Resume where you left off" prompt.
- File inputs: drag-drop zone with accept + max size from shared schema; preview; remove.
- After submit: redirect to success page with reference (server-generated), never client-generated.
- Prevent double submit with an idempotency key generated per form session.

## 5. Navigation & state (back button never loses work)

- Filters, tabs, pagination, wizard step, and selected record live in the URL (`searchParams`).
- `router.replace` for filter changes to avoid history spam; `push` for meaningful navigation.
- Use `nuqs` if query-state gets complex.
- Unsaved exam answers: save every answer change (debounced 1s) + `beforeunload` guard.

## 6. Offline / slow connection

- Show skeletons, not layout shifts. Keep pages usable at 3G.
- Mutations: optimistic where safe, with rollback + retry button; never a spinner that can hang.
- Detect `navigator.onLine`; show a persistent "You're offline — changes will sync" banner.
- PWA-ready (manifest, icons); service worker for shell + read-only cache in phase 2.
- Server Actions retried only with idempotency keys.

## 7. Resilience UI rules (must pass)

- Text uses rem; containers use min-height not fixed height; test 200% zoom.
- `truncate` / `line-clamp-*` on names, emails, titles, table cells; `min-w-0` on flex children.
- Tables become cards < 768px; never horizontal-scroll essential data on phones.
- Layout survives 320px width and landscape/rotate without overlap.
- Render user strings as text only; sanitize any rich text.
- Dark mode via `next-themes` + tokens; no flash (script in head); works on every page.

## 8. UX quality bar

- Empty states explain what will appear and how to act.
- Errors say what happened + what to do next, with a retry.
- Destructive actions confirm; reversible where possible (soft delete, undo toast).
- Every table/list has search + filter + pagination.
- Dates formatted with the programme timezone (WAT) and labeled.
- Accessible names on icon-only buttons.

## 9. Checklist

- [ ] `"use client"` only where needed
- [ ] zod shared, server re-validates
- [ ] URL state for wizards/filters
- [ ] Draft/autosave for long forms and exams
- [ ] Loading/empty/error/permission states
- [ ] 390/834/1440 + dark + 200% text verified
- [ ] Motion respects reduced-motion
- [ ] No `any`; strict types
