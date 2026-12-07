# Design System — PIGD · School of Biodiversity

Direction: **Editorial naturalist.** The feel of a well-made field guide: cream paper, deep forest
ink, one gold accent, serif headlines, calm spacing, photography of the living world. Trustworthy
and academic, never corporate-SaaS or neon.

Approved prototype: [`design/index.html`](../../design/index.html). Tokens are mirrored in
`design/assets/theme.css`; when the app is scaffolded, the same tokens go into Tailwind v4 `@theme`.

## 1. Color tokens

| Token | Hex | Use |
|---|---|---|
| `--forest-950` | `#072319` | Sidebar base, footer |
| `--forest-900` | `#0C3325` | Primary text on cream, primary buttons |
| `--forest-800` | `#12452F` | Hover, headings on light |
| `--forest-700` | `#1B5A40` | Secondary brand |
| `--leaf-500` | `#4C9A6A` | Success, progress, accents |
| `--leaf-200` | `#D8EADF` | Soft success surfaces |
| `--gold-500` | `#C8943F` | Highlight, "Apply" accent, awards |
| `--gold-100` | `#F3E7CF` | Gold surface |
| `--cream` | `#F7F3EA` | Page background |
| `--paper` | `#FFFDF8` | Cards |
| `--sand` | `#EDE6D6` | Dividers on cream, muted surfaces |
| `--ink` | `#16231C` | Body text |
| `--muted` | `#5E6C63` | Secondary text |
| `--line` | `#DCD4C4` | Borders |
| `--danger` | `#B4442E` | Destructive, rejected |
| `--warning` | `#B7791F` | Under review, pending |
| `--info` | `#2C6E9B` | Informational |

Dark mode is a **neutral coal ramp, not a green wash**: `--bg` `#0a0b0b`, surfaces `#121313` →
`#1d1f1e`, borders `#262928`, gold accent lightened to `#d9a94f`. A forest-tinted dark theme turns
every surface the same hue and the chroma set stops reading. **No component may hard-code a hex** —
tokens only.

Status pills: open/received = leaf; under review/pending = warning; closed/rejected = danger;
info/scheduled = blue; neutral = sand.

## 2. Typography

- Display / headings: **Montserrat** (`font-display`), 600, `letter-spacing: -0.02em` (hero `-0.035em`).
  A wide grotesque needs more weight and tighter tracking than the serif it replaced, or headlines
  read as enlarged body text.
- Body / UI: **Poppins** (`--font-sans`), 400–700. Numbers in tables: tabular (`font-variant-numeric: tabular-nums`).
  Only `--font-sans` and `--font-display` are referenced in code — never a family name, so the next
  swap stays a two-line change in `globals.css`.
- Eyebrow: 11–12px, uppercase, `0.14em` tracking, gold or leaf.
- Scale: 12 / 14 / 16 / 18 / 20 / 24 / 30 / 38 / 48 / 64 (clamp for hero).
- Body line-height 1.65; headings 1.1–1.2.
- **Font scaling:** all text uses rem; layouts must survive 200% browser font size (see a11y doc).

## 3. Space, radius, elevation

- Spacing scale: 4-based; sections use 64–112px vertical rhythm on desktop, 40–64 mobile.
- Radius: cards 20px, inputs/buttons 12px, pills 999px, media 24px.
- Borders: 1px `--line`; shadows are warm and soft:
  `0 1px 2px rgba(7,35,25,.05), 0 12px 32px -16px rgba(7,35,25,.18)`.
- Max content width: 1200px (public), fluid with 24–40px gutters.
- Dashboard content padding: 24px mobile / 32–40px desktop.

## 4. Components (design/theme.css classes → shadcn)

- **Buttons:** primary (forest fill, cream text), secondary (paper + border), gold (Apply / key CTA),
  ghost, danger. Height 44px default, 36px `sm`. Icon 16–18px. Focus-visible ring 2px offset 2px.
- **Cards:** `--paper`, 1px border, radius 20, padding 20–28. Section cards may use cream-on-cream.
- **Inputs:** 44px, 1px line, 12px radius, label above (14px, 500), helper 13px, error 13px danger +
  icon. Never placeholder-as-label.
- **Status pill:** dot + label, 12px, padding 4×10.
- **Table:** header 12px uppercase muted on sand/transparent; rows 52–64px; sticky header; zebra
  none; row hover paper→cream; mobile collapses to stacked cards.
- **Tabs / segmented control** for in-page views; active = forest underline or pill.
- **Sidebar (dashboards):** forest-950, 264px, logo top, grouped nav, active item = cream pill with
  forest text; icons 18px; footer user chip. Collapses to drawer < 1024px.
- **Topbar:** breadcrumb, global search, notification bell with count, avatar menu. 64px.
- **Timeline / stepper** for application and admission flows.
- **Charts:** Recharts; series colors leaf-500, gold-500, forest-700, info; grid `--line`; no 3D.
- **Empty state:** line illustration, one sentence, one action.
- **Toasts:** bottom-right, 4s, icon + message, undo where possible.

## 5. Imagery

- Real photography of West African biodiversity, field work and students; warm, natural light;
  never stock-smiling-office.
- Ratio: hero 4:3/16:9, cards 4:3, avatars 1:1. Always `object-cover`.
- Overlay gradient `linear-gradient(180deg, transparent, rgba(7,35,25,.55))` for text on images.
- Consent required for identifiable students (see security doc).

## 6. Motion (Motion library)

- Duration 180–320ms; easing `cubic-bezier(.22,.61,.36,1)`; stagger 40ms.
- Use for: page section reveal, card hover lift (2px), number count-up, accordion, drawer, wizard step.
- **Never** animate essential content from `opacity:0` without a fallback; respect
  `prefers-reduced-motion` (disable transforms, keep instant).
- No infinite decorative loops except subtle hero grain/contour drift; pause off-screen.

## 7. Layout & responsive

Breakpoints: `sm 640 · md 768 · lg 1024 · xl 1280`. Test 320, 390, 768, 834, 1024, 1440, 1920.
- Public: single column < 768; 2-col sections ≥ 1024; nav collapses to sheet.
- Dashboards: sidebar ≥ 1024; below → top bar + drawer. Tables → cards < 768.
- **Long content rules:** `truncate` single-line names/emails; `line-clamp-2` titles; tables use
  `max-width` + title attr; never let a name or module title break layout.
- Grids use `minmax(0,1fr)` to prevent blowouts.

## 8. Content & tone

Plain, warm, precise. Sentence case for labels. "Apply now", not "CLICK HERE". Dates:
`12 Dec 2026 · 10:00 WAT`. Reference IDs monospaced (`SOB-2027-0471`).

## 9. Dark mode

Every screen designed light-first, then verified dark. Surfaces via tokens; images get a subtle
dim; status colors keep contrast ≥ 4.5:1. Toggle in topbar + footer; persisted, respects OS default.

## 10. Definition of done for UI

- [ ] Matches approved prototype or documented deviation
- [ ] 390 / 834 / 1440 screenshots, light + dark
- [ ] 200% font scale and 320px width survive
- [ ] Keyboard reachable; focus visible; labels real
- [ ] Loading, empty, error, permission states
- [ ] Long-name and long-title test data
- [ ] No hard-coded colors; tokens only
