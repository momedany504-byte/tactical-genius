# Tactical Genius — Design System

**Status:** Phase 3 complete (v0.4.0). Tokens, application shell, reusable UI primitives, the 3D Tactical Studio, squads and formation editing are implemented and verified; the foundation screen was retired in Phase 1.
**Token source of truth:** `src/index.css` (`@theme` tokens + motion utilities), `src/config/brand.ts`, `src/domain/squad.ts` (default team kits).

**Phase 5 addendum (verification in progress):** Sessions and Tactical Library reuse the existing cards, inputs, buttons and confirmation dialogs. Local save status appears in the Studio, Sessions, Squads, Formations and Library. Status text distinguishes saved, saving, unsaved, failed and memory-only states; recovery messages provide export or raw-backup actions. Sessions support search, sort and format badges; library items support search, type/format filters and shared-item deletion notices. PNG exports include the real scene, visible projected labels and a session/format footer. Earlier phase descriptions below are historical.

**Phase 4 (verified):** a wrapping toolbar above the existing Studio grid exposes nine tools, active state, shortcut keys, format/drawing/selection status and an honest in-memory indicator. Existing Cards, Buttons, Selects, TextFields and dialogs support drawing styles, notes and instruction forms. Team tactics use a native expandable section; player instructions follow the selected filled slot. Drawing colours distinguish tool kinds, with arrowheads, dashed strokes, translucent areas and captions providing additional cues. The viewport retains the existing camera controls and format-specific environments.

**Phase 3 implementation addendum (v0.4.0; verified):** the existing tokens and visual direction also cover squad libraries, player rosters, formation cards/editor, and Studio lineup controls. Squads use a responsive library/detail layout, kit swatches, shirt-sorted rosters, optional attribute chips and shared create/edit dialogs. `ConfirmDialog` gives destructive actions explicit consequences for linked Studio teams. Formations use format tabs, protected preset cards, editable custom cards and a top-view SVG board paired with numeric coordinate controls. Studio uses compact side/squad/formation selectors, slot buttons, a selected-player card and short-squad guidance. Team-colour tokens have contrast-aware labels, a selection ring and a gold captain badge; number/name/both label modes are functional. These extend the existing design system without new dependencies.

The visual direction is **premium football analytics software**: deep charcoal surfaces, refined turf-green signal, precise typography, quiet borders, generous spacing, restrained motion. It should feel like a serious coaching tool — not a generic AI dashboard.

---

## 1. Brand

| Item | Value |
| --- | --- |
| Product name | Tactical Genius |
| Wordmark | `TACTICAL` (ink) + `GENIUS` (turf-300) in wide-tracked uppercase |
| Tagline | AI-Powered Football Intelligence |
| Platform label | Football Intelligence Platform |
| Mark | `BrandMark` — rounded dark tile, top-view pitch outline in white, centre circle and boxes in turf green, signal dot at top-right |
| Favicon | `public/favicon.svg` (matching 64 px mark) |

Logo usage: dark backgrounds only; keep clear space ≥ half the mark height; never recolour the wordmark outside the ink/turf pair.

---

## 2. Colour Tokens

All tokens are Tailwind v4 `@theme` colours, usable as `bg-*`, `text-*`, `border-*`, `ring-*`, and with opacity modifiers (e.g. `bg-turf-400/10`).

### Surfaces & lines

| Token | Hex | Usage |
| --- | --- | --- |
| `canvas` | `#070A09` | App background, deepest layer |
| `surface` | `#0C1210` | Cards, panels, header pills |
| `surface-raised` | `#111A16` | Raised panels, hover surfaces (reserved) |
| `surface-strong` | `#17241E` | Stronger emphasis surfaces (reserved) |
| `line` | `#1B2823` | Default subtle borders/dividers |
| `line-strong` | `#2B3F36` | Hover/active borders, focused panels |

### Text

| Token | Hex | Usage |
| --- | --- | --- |
| `ink` | `#F2F6F4` | Primary headings and values |
| `ink-muted` | `#A7B7AF` | Body copy, secondary text |
| `ink-subtle` | `#7C9086` | Labels, metadata, disabled-ish text (keep ≥ 11 px) |

### Turf signal green

| Token | Hex | Usage |
| --- | --- | --- |
| `turf-50` | `#ECFDF4` | Lightest tint |
| `turf-100` | `#D6F5E4` | Gradient start, selected text on dark |
| `turf-200` | `#A9EAC8` | Positive text, active highlights |
| `turf-300` | `#72DBA6` | Brand accent text, mono emphasis, focus outline |
| `turf-400` | `#3FC884` | Primary signal: active dots, checks, icons, brand dot |
| `turf-500` | `#1FAE6B` | Primary button pressed state, darker accents |
| `turf-600` | `#148A55` | Deep accent / future 3D tones |
| `turf-700`–`900` | `#116E46`, `#105839`, `#0E4931` | Deep shaded surfaces / pitch tones |

Gradient accent for hero text: `linear-gradient(100deg, #D9F7E7 0%, #7ADFAB 46%, #2FBF7A 100%)` clipped to text.

### Warm gold (attention / "Next" / captain accents)

| Token | Hex | Usage |
| --- | --- | --- |
| `gold-200` | `#F3D68F` | Gold-tinted text |
| `gold-300` | `#E8C468` | Next/attention markers, captain armband in 3D, pass arrows default |
| `gold-400` | `#D4A84A` | Deeper gold accents |

### Semantic & team colours (planned / domain)

- Error/danger: use Tailwind `red` (e.g. `red-400` `#F87171`, `red-300`, `red-200` for dark-surface text) for destructive actions/errors; always pair with text/icon, never colour alone. The `danger` button variant uses `bg-red-500` / hover `bg-red-400` / active `bg-red-600`.
- Success maps to turf green; warning/attention/planned maps to gold. No separate `danger`/`warning` theme tokens were needed in Phase 1; revisit if usages multiply.
- Primary buttons use `bg-turf-400` with charcoal (`text-canvas`) label, hover `bg-turf-300`, pressed `bg-turf-500`; focus-visible uses the global turf-300 outline.
- Home kit default: primary `#2FBF7A`, secondary `#0B1F16`, goalkeeper `#F2C14E`.
- Away kit default: primary `#E8EDEA`, secondary `#101614`, goalkeeper `#7C9CF5`.
- Team kit colours are data (editable per squad), not global tokens.

**Contrast:** `ink` and `ink-muted` on canvas/surface pass comfortably; `ink-subtle` is reserved for metadata and must remain at 11 px+ with medium/semibold weight where possible. Avoid placing `turf-300` small text on light backgrounds (dark-only product).

---

## 3. Typography

| Role | Font | Notes |
| --- | --- | --- |
| UI & headings | **Manrope Variable** (`--font-sans`) | Local via `@fontsource-variable/manrope`; weights 200–800 |
| Data, labels, tags | **JetBrains Mono Variable** (`--font-mono`) | Local via `@fontsource-variable/jetbrains-mono`; uppercase, wide tracking for kickers/metrics |

### Scale used in the Phase 1 shell and dashboard

| Role | Classes |
| --- | --- |
| Dashboard hero H1 | `text-[2.4rem] sm:text-5xl xl:text-[3.6rem]`, `font-semibold`, `leading-[1.0]`, `tracking-[-0.042em]`, `text-balance`, `max-w-[13ch]` |
| Page title (planned / 404) | `text-[1.75rem] sm:text-[2.1rem]`, `font-semibold`, `leading-tight`, `tracking-[-0.035em]` (`PageHeader`) |
| Hero body | `text-[14px] sm:text-[15px]`, `leading-7`, `text-ink-muted`, `text-pretty` |
| Section title | `text-xl sm:text-[1.4rem]`, `font-semibold`, `tracking-[-0.025em]` (`SectionHeader`) |
| Card body | `text-[13px]`, `leading-6`, `text-ink-muted` |
| Eyebrow / kicker | `text-[10px]`, `font-semibold`, `uppercase`, `tracking-[0.2em]`–`[0.22em]`, `text-ink-subtle` |
| Mono metadata | `font-mono text-[9.5px]`–`[11px]`, `tracking-[0.1em]`–`[0.16em]`, often uppercase |
| Compact controls | `text-[12px]`–`[13px]`, `font-medium`/`font-semibold` |

Rules: one H1 per page; use tracking tighter as font size grows; uppercase mono only for labels/metadata, never for long sentences; avoid pure white (`#FFFFFF`) for large text (use `ink`).

---

## 4. Spacing, Layout & Shape

- **Base spacing unit:** 4 px (Tailwind default). Common gaps: `gap-2` chips, `gap-4`/`gap-5` card grids, `gap-8` hero columns.
- **App shell:** top bar `h-16` sticky; desktop sidebar `268px` expanded / `76px` collapsed rail (`lg` and above, sticky `h-dvh`); main content column `min-w-0 flex-1`.
- **Page container:** `max-w-[1240px]`, horizontal padding `px-5 sm:px-8 lg:px-10`, vertical `py-6 sm:py-8 lg:py-10`; 404 page uses a narrower `max-w-[860px]` column.
- **Sections with hash targets:** `scroll-mt-24` so the sticky top bar never covers a heading after `#formats` / `#roadmap` navigation.
- **Radii:** pills/badges `rounded-full`; buttons/inputs/tabs `rounded-lg`–`rounded-xl`; cards/panels `rounded-2xl`; hero `rounded-3xl`; dialogs/sheets `rounded-2xl` (sheet is full-height on the left edge); brand tile uses SVG rx 11.25 at 40 px.
- **Borders:** 1 px `border-line`; hover/active `border-line-strong`; accent chips use coloured border at low alpha (`border-turf-400/20`–`/30`, `border-gold-300/25`).
- **Shadows:** mostly flat with borders; elevated overlays (dialogs, dropdowns, tooltips, toasts, hero card) use `shadow-panel` (`0 30px 90px -36px rgba(0,0,0,.85)`); the hero uses `.tg-hero-glow` + `.tg-grid-overlay`.
- **Breakpoints:** mobile-first; verified at 390, 768, 1024 and 1440 px. The sidebar becomes a modal `Sheet` drawer below `lg` (`1024px`); the dashboard hero splits into two columns at `xl` (`1280px`) so it stays readable beside the sidebar at 1024–1279 px; the dashboard formats/toolkit grid splits at `xl`; the roadmap uses 1 / 2 / 3 columns. The studio viewport/inspector grid splits into `minmax(0,1fr) 336px` at `xl`; below that the inspector stacks under the viewport.

---

## 5. Motion

- Calm, purposeful motion; nothing loops except tiny live-status dots.
- Entry reveal: `.tg-rise` = 720 ms cubic-bezier(0.22, 1, 0.36, 1), 14 px upward + fade; stagger with `.tg-rise-2` (90 ms), `.tg-rise-3` (180 ms), `.tg-rise-4` (260 ms).
- Live dot: `.tg-pulse` 2.8 s box-shadow pulse.
- Overlay motion (Phase 1): `.tg-fade-in` 180 ms backdrop fades; `.tg-dialog-panel` 240 ms rise/scale; `.tg-sheet-panel` 260 ms slide-in from the left; `.tg-dropdown-in` 150 ms; `.tg-toast-in` 220 ms. Sidebar width animates over 300 ms.
- Transitions on links/cards/borders: `transition-colors duration-200` (legacy sections may still use `duration-300`).
- **Studio camera transitions (Phase 2):** 650 ms cubic ease-out between camera presets / Reset view / aspect refit; skipped (instant) under `prefers-reduced-motion: reduce`. Orbit/zoom/pan drag handled by Drei `OrbitControls` with damping (frame-rate independent; no extra CSS animation).
- `prefers-reduced-motion: reduce` disables rise, pulse, fade, dialog, sheet, dropdown and toast animations and sets smooth scrolling to auto.
- Interactive states: 150–200 ms hovers, 200–260 ms overlays; no flashing or layout-shifting animation.

---

## 6. Components (Implemented vs Planned)

### Implemented primitives — `src/components/ui/` (Phase 1)

| Component | File | Notes |
| --- | --- | --- |
| `Button` + `getButtonClassName` | `Button.tsx`, `buttonStyles.ts` | Variants `primary` / `secondary` / `ghost` / `danger`; sizes `sm` / `md` / `lg`. The class helper lets router `<Link>`s render identical button styles. |
| `IconButton` | `IconButton.tsx` | Requires `label` (becomes `aria-label`); `ghost` / `outline`, `sm` / `md`. |
| `Badge` | `Badge.tsx` | Tones `neutral` / `turf` / `gold` / `info` / `danger`; optional icon; `sm` / `md`. Used for statuses such as "Complete", "Current build", "Planned · Phase X", "Live data". |
| `Card` | `Card.tsx` | Base `rounded-2xl border-line bg-surface/75` surface. |
| `SectionHeader` | `SectionHeader.tsx` | Eyebrow, title (`h2` or `h3`), description, actions slot. |
| `PageHeader` | `PageHeader.tsx` | Page-level `h1` block with icon, meta badges and actions; used by planned, 404 and error-free status pages. |
| `Tabs` | `Tabs.tsx` | Tablist with automatic activation: ArrowLeft/Right, Home/End; roving `tabIndex`; panels linked by `aria-controls` / `aria-labelledby`; inactive panels `hidden`. |
| `Dialog` | `Dialog.tsx` | Portal modal with backdrop, `role="dialog"` + `aria-modal`, focus trap, Escape, scroll lock, focus restore. Bottom-aligned on mobile, centred from `sm`. Sizes `sm` / `md` / `lg`. |
| `Sheet` | `Sheet.tsx` | Left-side modal drawer for the mobile navigation; shares `useFocusTrap` behaviour with `Dialog`. |
| `DropdownMenu` | `DropdownMenu.tsx` | Menu button + portal-free popover. Auto-focuses first item on open, ArrowUp/Down, Home/End, Escape (restores trigger focus), Tab/outside click close; closes automatically when navigation completes. Items can be router links or actions. |
| `TextField` | `TextField.tsx` | Labelled input with optional hidden label, leading icon, hint or error text wired through `aria-describedby` / `aria-invalid`. |
| `Select` | `Select.tsx` | Native select with custom chevron, typed option values, hidden-label support. |
| `EmptyState` | `EmptyState.tsx` | Dashed placeholder panel with icon, title, explanation and optional action; `compact` variant. |
| `Tooltip` | `Tooltip.tsx` | Fixed-position portal tooltip on hover/focus; hides on scroll, resize and Escape. Purely visual (`aria-hidden`); triggers must carry their own accessible name. |
| `ToastProvider` / `useToast` | `toast/ToastProvider.tsx`, `toast/toastContext.ts` | Context provider with polite live region; `success` / `info` / `error` tones; auto-dismiss (3.6 s default), manual dismiss, timers cleaned up on unmount. |
| `useFocusTrap` | `src/hooks/useFocusTrap.ts` | Shared modal focus management: initial focus (`[data-autofocus]` or first focusable), Tab/Shift+Tab cycling, Escape callback, body scroll lock, focus restoration. |

### Implemented brand, pitch & shell components

- `BrandMark` (`src/components/brand/BrandMark.tsx`) — accessible inline SVG logo.
- `FormatBlueprintPreview` (`src/components/pitch/FormatBlueprintPreview.tsx`) — data-driven SVG pitch preview for 11-a-side / 7-a-side / futsal, drawn from domain official specs at a shared scale; used in `FormatSpecExplorer`.
- `FormatSpecExplorer` (`src/features/formats/`) — live domain-driven spec explorer with tabs for the three formats; shown on the dashboard and in the studio's `#formats` reference section.
- Shell (`src/app/shell/`): `AppShell`, `Sidebar`, `SidebarContent`, `MobileNav`, `Topbar`, `AboutBuildDialog`, `buildSummary`.
- `ErrorBoundary` (`src/app/ErrorBoundary.tsx`) — branded recovery screen with "Try again" and "Back to dashboard" (full reload), shows a `TG-…` reference.
- **Studio feature (`src/features/studio/`, Phase 2):** `StudioPage` (max-width 1240 px content column, two-column layout at `xl` with 336 px inspector aside, viewport card with bordered header and footer bars, `clamp(320px, 52vh, 540px)` canvas height), `StudioHeader` (PageHeader with real Official/Training + venue badges and format selector action), `FormatSelector` (three-button segmented control with pressed states), `StudioViewport` (heading, dimension/spec badges, preset bar, Reset view, bottom-left orbit hint overlay on `sm+`), `StudioInspector` (stacked cards at 16 px padding: pitch standard + segmented control, render quality, live diagnostics, session/workspaces, planned-phase rows). Scene fallback/context-loss panels use centred rounded cards on a deep green radial background with amber warning icons and a primary recovery action.

### Not yet built (planned for later phases)

`Textarea`, `NumberInput`, `Toggle`/`Checkbox`, `Skeleton`, `ConfirmDialog` pattern, form-level validation helpers, data tables, command palette. Form/input primitives needed by the squad, formation and session editors will be added in Phases 3–5 alongside their real use.

Component rules:

- Use tokens instead of raw hex values in product UI (except data-driven colours such as team kits and drawing styles).
- Every interactive control must have hover, focus-visible, active, and disabled states; icon-only buttons need `aria-label` + tooltip.
- Destructive actions require confirmation and use danger styling with explicit verb labels (e.g. "Delete session").
- Dialogs/sheets trap focus, close on Escape, and restore focus on close.
- Menus/dropdowns support arrow keys; tool palettes expose pressed/selected state via ARIA.
- Empty states explain what is missing and offer the primary next action — never fake content to fill space.
- Loading skeletons mirror final layout; errors explain what happened and how to recover.

---

## 7. Iconography

- Library: `lucide-react` only (no emoji as UI icons, no mixed icon packs).
- Sizes: `size-3`–`size-3.5` inside compact pills and metadata; `size-4` inside standard buttons; `size-4`–`size-5` in panel headers.
- Stroke: 1.8 for feature/panel icons; 2.2–2.5 for tiny status/check icons; `aria-hidden` on decorative icons; accessible name on standalone icons.
- Icon containers: `size-9 rounded-xl border border-line bg-canvas/70` like the pillar cards.
- Custom sport-specific icons (e.g. pressing-zone glyphs) may be added as inline SVGs when Lucide lacks a clear metaphor, following the same 24 px grid and 1.8 stroke.

---

## 8. Accessibility & Content Style

- Landmarks: `<header>`, `<main id="main-content">`, `<footer>`, plus navigation landmarks (`Primary`, `Breadcrumb`, `Browse planned modules`); each section is labelled via `aria-labelledby` or a heading. The shell starts with a "Skip to main content" link that becomes visible on focus and moves focus to `<main tabindex="-1">`.
- Focus outline is global (`outline: 2px solid turf-300; outline-offset: 2px`); never remove without a visible replacement. After client-side navigation, focus moves to `<main>` (initial page load focus is left untouched); hash navigation scrolls the target into view.
- Route changes update `document.title` via `useDocumentTitle` (e.g. `Tactical Studio — Tactical Genius` when live; planned pages still use `… (Planned) — Tactical Genius`).
- The mobile drawer and dialogs lock body scroll, trap focus, close on Escape/backdrop and restore focus to the trigger.
- Selection colour is translucent turf green; colour-scheme dark.
- Text language: concise, professional football terminology (build-up, rest defence, half-space, pressing zone, line breaking). Button labels are verbs; status labels are honest ("Planned", "Not configured", "Insufficient data").
- Never market unbuilt modules as functional in UI copy; roadmap/status labels must match `DEVELOPMENT_PROGRESS.md`.
- Data-heavy displays use `font-mono` + tabular numbers (`tabular-nums`) for dimensions, shirt numbers, timers, and metrics.

---

## 9. Future Design Considerations

- **3D studio palette (implemented in `src/features/studio/scene/scenePalette.ts`):** dark charcoal UI chrome; the turf surface is the visual hero. Three distinct data-defined environments:
  - **11-a-side** (evening match under floodlights): deep two-tone striped green `#1c7442` / `#23854c`, white lines `#f3f8f4`, gold accents/flags `#e8c468`, background/fog `#08130f`, green apron `#1a5e38`.
  - **7-a-side** (brighter afternoon mini-soccer): lighter, warmer two-tone grass `#3b9c56` / `#48ad61`, background/fog `#0d1c15`, apron `#2c7f47`, pale gold flag cloth `#f3d68f`.
  - **Futsal** (indoor arena): warm timber court `#b47f45` / `#bd8a50` with teal apron `#0e3b46`, cool dark arena background/fog `#061218`, no flags; markings `#f5eddc`.
  - All formats use white/off-white lines and goal frames with soft net texture; lighting/fog intensities and exposure (1.05–1.08) vary per palette. High fidelity enables PCF shadows via directional key light; Performance disables shadows and caps DPR at 1×.
  - Player overlays (Phase 3): team colours come from kit data with contrast-safe number/name chips and a captain badge. Projected DOM labels stay screen-sized and allow pointer events through to the 3D tokens. Drawing colours (Phase 4): home = turf/light green, away = sky/blue, neutral = gold, danger = red — always pair colour with line style/arrowheads/labels so meaning never relies on colour alone.
- **Studio controls pattern:** compact segmented groups (`role="group"` with `aria-label`, 32 px tall buttons, 11.5 px semibold text, turf tinted inset ring for pressed) used for pitch standard, render quality and camera presets; secondary bordered button for Reset view.
- **Density modes:** studio editing will use compact toolbars/panels; library/dashboards stay spacious.
- **Light theme:** not planned for launch; all tokens are dark-first. If added later, define semantic token aliases rather than duplicating component classes.
- **Export style:** PNG exports should carry a subtle Tactical Genius mark/wordmark and session/format metadata consistent with the brand.
