# Tactical Genius — Phased Implementation Plan

**Plan baseline:** 2026-12-17 (Phase 0) · **Last updated:** 2026-12-18 (Phase 8 implementation checkpoint)
**Execution rule:** one phase at a time. At the end of each phase: run checks and browser verification, update `DEVELOPMENT_PROGRESS.md` and docs, report honestly, and only then start the next phase. **Owner authorisation (Phase 2):** proceed autonomously and sequentially through Phases 3–8 without waiting for per-phase approval prompts, provided every quality gate passes with no known critical/high-severity defects; stop and report if a gate fails or a blocker is found.

Estimates are planning ranges for one experienced full-stack/3D developer, assuming existing Phase 0 foundation. They are not delivery commitments.

---

## Summary

| Phase | Name | Complexity | Estimate (dev-days) | Status |
| --- | --- | --- | --- | --- |
| 0 | Project inspection & architecture | Low–Medium | 0.5–1 | **Complete** |
| 1 | UI foundation & dashboard | Medium | 1.5–2.5 | **Complete** (2026-12-18) |
| 2 | 3D multi-format pitch engine | High | 4–6 | **Complete** (2026-12-18) |
| 3 | Players, squads & formations | High | 5–7 | **Complete** |
| 4 | Tactical editing system | High | 4–6 | **Complete** |
| 5 | Data & project management | Medium–High | 3–4 | **Complete** |
| 6 | Match simulation engine | High | 5–8 | **Complete** |
| 7 | AI tactical intelligence | High | 3–5 | **Complete at repository gate** |
| 8 | Professional workspace & launch | Very High | 6–10 | **In progress — live cloud/launch gates pending** |
| | **Remaining** | | **External Phase 8 validation and deferred collaboration scope** | |

**Critical path / dependencies:** Phase 1 → 2 → 3 → 4 → 5 are largely sequential (editor depends on players/formations and 3D scene; persistence validates all data created earlier). Phase 6 depends on tactics/formats from Phases 2–5. Phase 7 depends on structured session data and (optionally) simulation results. Phase 8 depends on all persisted models and can absorb earlier auth requirements only after app features exist. Phase 1 navigation shows planned modules as clearly labelled unavailable pages.

---

## Phase 0 — Project Inspection & Architecture (COMPLETE)

**Objective:** Inspect the environment, establish the architecture, and create a working foundation without implementing later product features.

**Tasks completed**

- Inspected `C:\Users\hp` and `D:\`: no existing Tactical Genius project; confirmed tooling/version constraints.
- Scaffolded Vite + React + TypeScript at `C:\Users\hp\tactical-genius`; installed required runtime/test dependencies; removed template cruft.
- Established framework-free domain layer: formats, pitch specs/validators, players, squads, formations, coordinates, tactics/drawings/instructions, sessions/workspaces.
- Defined official and training pitch specifications for 11-a-side, 7-a-side, and futsal as three distinct systems.
- Added design tokens, local fonts, brand mark/favicon, reduced-motion handling, and a responsive foundation status screen.
- Added strict tsconfig, alias, Tailwind v4 Vite plugin, Vitest config, Oxlint, browser smoke script.
- Wrote README, architecture, data models, design system, implementation plan, and progress log.

**Deliverables:** foundation project that type-checks, lints, tests, builds, and renders cleanly at desktop/tablet/mobile viewports; 46 unit tests; documentation set.

**Verification:** `npm run check` and `npm run smoke` (results in [DEVELOPMENT_PROGRESS.md](../DEVELOPMENT_PROGRESS.md)).

---

## Phase 1 — UI Foundation & Dashboard (COMPLETE)

**Objective:** Replace the Phase 0 status screen with a polished, navigable application shell and design-system primitives, without faking unbuilt modules.

**Status (2026-12-18):** Complete and verified. Delivered in package version **0.2.0**. See [DEVELOPMENT_PROGRESS.md §3](../DEVELOPMENT_PROGRESS.md#3-phase-1--what-was-actually-implemented) for implementation detail and §9 for final verification results. Completion notes:

- `react-router-dom` 7.18.8 installed; `BrowserRouter` + route table in `src/app/AppRoutes.tsx`; SPA history-fallback requirement documented in `docs/ARCHITECTURE.md` for deployment.
- Shell: skip link, collapsible desktop sidebar (preference stored under `tg:ui:sidebar-collapsed`), mobile `Sheet` drawer below `lg`, top bar with breadcrumb / read-only "No active session · Phase 5" context chip / Build menu, footer; route-change title, scroll/hash handling and focus management.
- Primitives implemented in `src/components/ui/`: Button (+ shared `buttonStyles.ts`), IconButton, Badge, Card, SectionHeader, PageHeader, Tabs, Dialog, Sheet, DropdownMenu, TextField, Select, EmptyState, Tooltip, Toast provider/hook, plus `useFocusTrap` hook.
- Dashboard: hero with working actions; format spec explorer driven by real `src/domain` data; session-library empty state; domain toolkit counts; filterable roadmap (keyword + status, empty state, reset) with Complete / Current build / Planned labels and planned-module disclaimer.
- Nine planned module routes render honest planned pages (target phase, what is not built yet, committed scope, existing foundation, roadmap context, sibling navigation). Tactical Studio's planned page also hosts the live format explorer (`/studio#formats`).
- Error boundary with retry/dashboard recovery and a designed 404 page; About dialog with copyable build summary and toast feedback.
- Phase 0 `FoundationScreen`/`app/foundation` retired; blueprint preview moved to `src/components/pitch/FormatBlueprintPreview.tsx`.
- Deviation from plan wording: documentation is not served over HTTP in this build; the hero's secondary action jumps to the in-app format specifications and the planned pages link to the roadmap, keeping every action genuinely functional.
- Verification: `npm run check` passes (9 unit test files / 65 tests, lint clean, production build); expanded smoke suite passes 718 checks on dev and production preview across 1440, 1024, 768 and 390 px.

**Original tasks (all delivered or explicitly addressed above)****

1. Add client routing (planned: `react-router-dom` with `BrowserRouter`; document host rewrite requirements) and route-level layout.
2. Build the shell: persistent left sidebar (collapsible, responsive drawer on mobile), top bar with session/workspace context, page header, content canvas, keyboard/focus skip link.
3. Navigation sections:
   - Workspace: Dashboard, Tactical Studio (route reserved; honest "arrives in Phase 2" state), Sessions, Squads, Formations, Tactical Library (planned).
   - Intelligence: Match Simulator (Live — Phase 6), AI Tactical Analyst (Live — Phase 7), Performance Analysis (Live — saved simulation and coach-entered data).
   - Organisation: Coach Workspace (Planned — Phase 8).
   - Each planned route renders a designed, honest status view with what will arrive and why it is not interactive yet. No fake charts, metrics, or buttons that do nothing.
4. Build reusable UI primitives: Button, IconButton, Badge/Pill, Card/Panel, SectionHeader, Tabs, Dialog/Sheet, Dropdown menu, TextField/Select, EmptyState, Toast, Tooltip. Keep accessible names, focus states, keyboard behaviour.
5. Dashboard (honest initial state):
   - Welcome/hero area with primary actions that actually work within current functionality (e.g. navigate to Studio shell, open documentation links if served, theme none since dark-only).
   - "Session library" empty state (no fabricated recent sessions); quick start panel when real data exists later.
   - Module roadmap/status card from the product phases, clearly marking planned modules.
   - Foundation capability summary (formats and specs) from real domain data.
6. Routing error boundary, 404 page, responsive navigation tests.
7. Refine design system docs; extract shared class patterns; add skip link + landmarks.

**Out of scope:** 3D pitch, real squads/formations CRUD, persistence, simulator, AI. Navigation to planned pages must not claim they work.

**Acceptance criteria**

- Every route resolves; browser back/forward works; refresh on nested route works in dev/preview (host config documented for deployment).
- Sidebar/topbar/dashboard are polished at 1440, 1024, 768, 390 px with no horizontal overflow, no console errors.
- Planned modules clearly labelled "Planned" with target phase.
- Keyboard navigation and visible focus work; interactive elements have accessible names.
- `npm run check` and expanded smoke tests pass.

**Complexity:** Medium · **Estimate:** 1.5–2.5 dev-days · **Dependencies:** Phase 0.

---

## Phase 2 — 3D Multi-Format Pitch Engine (COMPLETE)

**Objective:** Render three distinct, real 3D football environments with cameras and format switching.

**Status (2026-12-18):** Complete and verified. Delivered in package version **0.3.0**. See [DEVELOPMENT_PROGRESS.md §3](../DEVELOPMENT_PROGRESS.md#3-phase-2--3d-multi-format-pitch-engine-complete-v030) and §6 for verification results. Completion notes:

- `/studio` is live: header (validated pitch-standard + venue badges), three-button format selector, lazy-loaded R3F viewport with camera preset bar/reset and live render diagnostics, inspector with Official/Training and High fidelity/Performance toggles, created-format workspace list, planned-phase rows and in-memory notes, plus the `#formats` reference section for deep links.
- Framework-free plan geometry `src/domain/pitchGeometry.ts` generates boundaries, halfway line, centre circle/spot, corner arcs, penalty areas (boxes vs futsal quarter-circle arcs with 3.16 m join), goal areas, penalty spots/arcs, futsal second penalty mark/flank marks and substitution zones from resolved `PitchConfiguration` metres; pure camera framing math in `scene/cameraPoses.ts`.
- Three.js scene (imports confined to `src/features/studio/scene/`): merged banded surfaces, marking ribbons, run-off/apron, goal frames + nets, outdoor corner flags, per-format palettes (striped 11-a-side grass, brighter 7-a-side grass, indoor timber futsal court with teal apron), lighting, fog, ACES tone mapping and high-quality PCF shadows.
- Camera: constrained orbit (rotate, wheel/pinch zoom, right-drag pan), four eased presets (Broadcast, Tactical, Low touchline, End-to-end), Reset view, custom-state tracking, reduced-motion support and aspect refit on resize.
- State: pure `studioState.ts` transitions + Zustand `studioStore.ts`; per-format workspaces are created lazily and previous ones (pitch standard, camera preset) are preserved by reference with the canvas reused. Teams stay honest empty defaults. Only `tg:ui:studio-quality` is persisted (`localStorage`, try/catch); domain data is in-memory until Phase 5.
- Resilience: WebGL probe + `[data-webgl-fallback]` alert panel without mounting a canvas; scene error boundary; capture-phase `webglcontextlost` overlay with Reload 3D view recovery. High quality uses `shadows="percentage"` to avoid three r187's removed `PCFSoftShadowMap`.
- Verification: `npm run check` passes (16 unit test files / 133 tests, lint clean, build passes with lazy `StudioCanvas` chunk and expected chunk-size warning); smoke suite expanded to **1,340 checks** across four viewports on dev and production preview, including WebGL-disabled fallback contexts and synthetic context loss; screenshots reviewed.
- Honest limitation: Training standard validates and switches to a real `training` pitch configuration but keeps the format's reference length/width until a pitch-dimensions editor is added in a later editing phase; workspaces reset on reload until Phase 5.

**Original tasks (all delivered or explicitly addressed above)**

1. Create studio feature layout: 3D viewport + header controls + minimal inspector scaffold (full editor panels come Phase 4).
2. Build R3F `<Canvas>` with DPR limits, lighting, tone mapping, resize handling, WebGL fallback/error boundary, context-loss handling.
3. Build pitch renderer from `SessionWorkspace.pitch` / `PITCH_FORMATS`:
   - Turf surface with subtle mowing stripes appropriate to format; outdoor vs indoor presentation. 11-a-side distinct full-size pitch; separate 7-a-side field; futsal court surface (indoor wood/sport court colour distinct from grass).
   - Markings generated from model: boundary lines, halfway line, centre circle/spot, corner arcs, penalty areas (boxes / futsal arcs), goal areas where present, penalty marks/arcs, second penalty mark + flanks + substitution zones for futsal. All accurate to specs and metre units.
   - 3D goals: posts, crossbar, net geometry (lighter for smaller formats); corner flags for outdoor formats.
   - Run-off / surround area per format.
4. Camera rig: perspective camera, OrbitControls with rotate/zoom/pan limits; camera presets (Broadcast, Tactical top-down, Low touchline, End-to-end); smooth animated reset/focus; touch controls work.
5. Format selector in studio header wired to `setActiveFormat` workspace logic (lazily create workspace when missing, preserve existing workspaces/squads). Selecting format updates pitch, camera framing, markings, and store state.
6. Display utilities: pitch dimension/standard badge (Official vs Training) derived from real config; lighting/quality toggle if needed.
7. Performance: target smooth 60 fps on desktop where possible; measure draw calls; merge marking geometries/lines; memoise geometry creation.
8. Tests: unit tests for geometry builders (arcs, boxes, futsal paths, coordinate mapping to world); browser interaction tests for format switching and camera presets; screenshots of all three formats.

**Acceptance criteria**

- 11-a-side, 7-a-side, and futsal are each fully rendered and visually distinct, with format-correct markings and goals derived from domain specs.
- Camera rotation, zoom, pan, and all presets function; no controls stuck/blocked; canvas resizes cleanly.
- Switching format updates the whole environment and returns to prior workspace state when switching back; squads untouched.
- No WebGL errors; fallback message appears if WebGL is unavailable.
- `npm run check` + smoke/interaction tests pass; screenshots reviewed.

**Complexity:** High · **Estimate:** 4–6 dev-days · **Dependencies:** Phase 1 shell/routing. **Key risks:** marking geometry accuracy, OrbitControls tuning, WebGL performance.

---

## Phase 3 — Players, Squads & Formations (COMPLETE)

**Objective:** Make players, squads, lineups, and formations fully manageable in-memory across all formats.

**Status (2026-12-18):** Complete in v0.4.0. Typecheck, lint, 197 tests, build, screenshot review and 1,624 browser checks on each of development and production preview passed. Libraries start empty with working create flows; no demo players are bundled. Original scope below remains unchanged.

**Tasks**

1. State/stores for squads, formations, and the active workspace lineup; domain actions + selectors; seed a small built-in demo squad only if clearly labelled as sample and removable (or start empty with a working "create squad" flow; final decision documented before implementation — no hidden fake data).
2. 3D player objects: readable tokens/figures for home/away/GK using team colours, selection highlight, hover state; labels via name/number/both (`display.playerLabelMode`) always legible and not obscuring ball/space; distinguish captain.
3. Player selection, drag-and-drop on pitch (raycast to pitch plane, clamp, global→team-relative conversion), snapping optional, camera controls disabled during drag. Placement persists in the active workspace lineup.
4. Player profile editor: full name, shirt number (validated 1–99, duplicates warned/resolved), main position, secondary position, tactical role, team assignment, optional photo (preview/validation; store data URL for now), optional attributes (0–100). Create/edit/remove players.
5. Squad management UI: create/rename/duplicate/delete reusable squad profiles; add/remove players; team colours; starting lineup per format (auto-pick from squad based on formation/default positions or manual assignment), substitutes/bench ordering, captain assignment, swap starter↔bench, clear error messaging when squad has fewer players than the format requires.
6. Formation engine:
   - Author all 16 11-a-side presets: 4-3-3, 4-2-3-1, 4-4-2, 4-4-1-1, 4-1-4-1, 4-3-1-2, 4-3-2-1, 3-5-2, 3-4-3, 3-4-2-1, 3-4-1-2, 5-3-2, 5-4-1, 5-2-3, 4-2-2-2, 4-1-2-1-2.
   - Author suitable 7-a-side presets (e.g. 2-3-1, 3-2-1, 2-2-2, 3-1-2) and futsal presets (e.g. 2-2, 1-2-1, 3-1, 1-3, 4-0), validated with `validateFormation`.
   - Apply formation to home/away; preview; preserve custom dragged positions separately from formation definition (lineup snapshot).
   - Custom formation CRUD: create from scratch or duplicate existing, edit slot positions (top-view coach board/coordinate editor or numeric controls, drag if feasible), rename, save, delete (guard built-ins), reuse across sessions; validation feedback.
7. Format switching: when activating a format without a workspace, build TeamSetups from linked squads using valid default formation for that format; players remain; previous workspace lineups preserved. If squad sizes are insufficient, show guided state.
8. Tests: formation preset validity (slot counts, unique keys, coordinates, GK presence), squad/lineup actions, format-switch retention, browser drag/select/profile/formation CRUD flows.

**Acceptance criteria**

- Users can create/edit/delete players and squads; name + shirt number show on the 3D pitch in all three label modes.
- All 16 11-a-side presets plus 7-a-side and 5-a-side presets exist, pass validation, and visibly arrange players correctly.
- Custom formation create/duplicate/edit/rename/save/delete work.
- Lineups, bench, captain, shirt numbers, positions, roles, and team assignment work per format without destroying saved player data on format switch.
- `npm run check` + smoke/interaction tests pass; docs/progress updated.

**Complexity:** High · **Estimate:** 5–7 dev-days · **Dependencies:** Phase 2 pitch/studio. **Key risks:** scope size; label readability/perf; drag precision; formation editor UX. (Persistence arrives in Phase 5; note clearly that reloading before then loses in-memory edits.)

---

## Phase 4 — Tactical Editing System (COMPLETE)

**Status (2026-12-18):** Complete in v0.5.0. Typecheck, lint, 211 unit tests, build, screenshot review and both browser suites passed: 208 Phase 4 checks plus 1,624 regression checks per environment on development and production preview across four viewport sizes. Original scope below remains unchanged.

**Objective:** Complete, functional tactical drawing and instruction editor with undo/redo.

**Tasks**

1. Editing toolbar with tools: Select, Passing line, Movement arrow, Running path, Defensive line, Pressing zone, Tactical area, Freehand annotation, Text note. Active tool state, cursor hints, keyboard shortcuts (V/P/M/R/D/Z/A/F/N, Esc, Delete).
2. Drawing interactions on pitch:
   - Two-point tools (pass, movement, defensive line): click-drag or click-click, preview, arrowheads for pass/movement, straight defensive line.
   - Multi-point path (run) and polygon (zones): point-by-point preview, finish (double-click/Enter/click first point for polygon), cancel (Esc), vertex limits.
   - Freehand: pointer path sampling with simplification into normalised points.
   - Note: click anchor → enter text; edit/delete later.
   - Use global normalised coordinates; render overlays clearly above turf below labels; distinct default colours/styles per tool/team; zone fills translucent.
3. Selection & editing: click to select drawing or player; highlight; delete selected drawing; edit style (colour, line style/solid/dashed, opacity, width within bounds), label/caption; move/delete handles if feasible (at minimum delete/edit style/label). Clear all drawings with confirmation.
4. Player instructions panel: per selected player duty + structured tags + note; team tactics panel (mentality, build-up, pressing, width, defensive line, transition, notes) persisted to workspace; all controls functional.
5. Undo/redo system: history stack covering editor actions (moves, formation changes, drawings, delete, clear, instructions) with sensible grouping; buttons + Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z / Ctrl+Y; disabled states; bounded history.
6. Toolbar indicators: active format, dirty/save indicator (save wired Phase 5), drawing count, selection state.
7. Tests: domain reducers/commands + history, geometry helpers (arrow, polygon hit-test), browser tests for each drawing tool creation, undo/redo, delete, clear, instruction editing, and screenshots.

**Acceptance criteria**

- Every listed drawing tool creates correct visible geometry in 3D; selection and deletion work; undo/redo restores exact prior states; clear requires confirmation.
- Player instructions (duty, tags, note) and team tactical instructions are editable and reflected in domain state.
- Orbit controls do not interfere while drawing/dragging; Esc cancels cleanly; no stuck modes.
- Keyboard shortcuts don't fire while typing in inputs; accessible controls/labels present.
- `npm run check` + interaction tests pass.

**Complexity:** High · **Estimate:** 4–6 dev-days · **Dependencies:** Phases 2–3. **Key risks:** pointer interaction conflicts, 3D overlay legibility, undo granularity.

---

## Phase 5 — Data & Project Management (COMPLETE)

**Status (2026-12-18):** Complete in v0.6.0. Typecheck, lint, 227 tests and build pass. Development and production browser coverage passed 92 persistence/export workflows, 11 storage-failure cases, 208 editor checks and 1,552 general regressions, with an isolated development mobile rerun. Final mobile PNG checks passed in both environments; all four viewport screenshots and exported images were reviewed. See the Phase 5 completion report in DEVELOPMENT_PROGRESS.md for limitations and fixes.

**Objective:** Reliable, validated persistence and export for sessions, squads, and formations.

**Tasks**

1. Define persistence adapter interface and IndexedDB implementation (`sessions`, `squads`, `formations`, optional `meta`); structured envelopes `{ schemaVersion, savedAt, data }`; debounced autosave + manual save; storage error/quota handling; SSR/no-IndexedDB fallback messaging.
2. Runtime validation at load for every entity (session/workspace/team/lineup/drawing invariants from `DATA_MODELS.md`; pitch/formations validators; squad/player constraints) and migration hook; reject or repair safely without silent data loss (raw backup available).
3. Session management UI/actions: create (name, description, initial format), list/search/sort, save, load, rename, duplicate, delete (confirmation), show available formats, last updated; unsaved state handling on navigation/unload.
4. Library: save squads and formations independently; duplicate/rename/delete from library; reuse across sessions; seed/demo content policy documented (none hidden).
5. PNG export: capture current 3D view with annotations/labels (implement reliable snapshot strategy, e.g. render scene at fixed resolution or temporary preserveDrawingBuffer + composite overlays) and download as `{session}-{format}-{timestamp}.png`; verify exported image visually at multiple aspect ratios; include title/format watermark if useful.
6. JSON project export/import (sessions bundle, squads, formations) with validation and clear error reporting; schema version included.
7. Persistence tests: unit tests with fake-indexeddb or adapter mock; reload persistence E2E via Playwright; migration fixtures; corrupt data tests; quota error handling; export file verification.

**Acceptance criteria**

- Sessions/squads/formations survive page reload; create/save/load/rename/duplicate/delete all work and are tested.
- Switching format and reloading preserves all workspaces and squad data.
- Invalid saved data never crashes the app; messages are actionable.
- PNG export downloads a correct image of the current tactical scene; JSON export/import round-trips.
- `npm run check` + E2E tests pass.

**Complexity:** Medium–High · **Estimate:** 3–4 dev-days · **Dependencies:** Phases 2–4. **Key risks:** validation coverage, IndexedDB testing, WebGL capture correctness.

---

## Phase 6 — Match Simulation Engine (IN PROGRESS)

**Objective:** Deterministic rule-based tactical simulation with scenario comparison, derived only from real inputs.

**Tasks**

1. Simulation domain models (separate from editable workspace): `SimulationScenario` (workspace snapshot/reference, ball start, possession, duration/ticks, seed, parameters), `SimulationRun`, `SimulationEvent`, `SimulationFrame` (positions over time), `ScenarioComparison`.
2. Pure engine in `services/simulation` (no React/Three imports) working in metres:
   - Convert lineups, team-relative coords, formations, instructions, team tactics, drawings, and pitch dimensions to physical state.
   - Movement rules: role/duty base positions, ball attraction, team compactness/width/defensive line, pressing triggers by zone and tactics, support distances, offside-ish line behaviour if feasible, stamina/speed parameters clearly documented as simplified.
   - Ball/passing rules: pass selection based on openness/progress/safety, pass completion model rule-based (not statistical fake), player reception/movement; shots/goals optional only with explicit simple deterministic rules; rondo/possession sequences.
   - Attacking transition (win ball → widen/stretch/run in behind) and defensive transition (counter-press/drop/rest defense) driven by tactics.
   - Deterministic seeded PRNG; tick loop; clamp positions inside bounds; engine version recorded.
3. Scenario setup UI: pick workspace/format, ball start & possession, duration/tick speed, scenario name, save/duplicate scenarios; run simulation with playback controls in 3D (play/pause/restart/scrub/speed) using frames produced by engine — clearly labelled as rule-based simulation.
4. Results panel: real derived events (passes, turnovers, presses triggered, entries into zones, final-third visits, shots if implemented), possession/zone counts, distances covered computed from frames; timeline; heatmaps/passing network from simulation frames only if shown with clear "simulated" label. No claims of real-match prediction.
5. Scenario comparison: run two scenarios side-by-side/summary table with delta metrics from actual runs; overlay or toggle playback; comparison scope and assumptions visible.
6. Tests: deterministic same-seed runs, invariants (positions in bounds, reproducible events), rule unit tests, performance budget, UI E2E for running/playing/comparing.

**Implementation checkpoint:** The routed simulator supports frozen lineup snapshots, local save/duplicate/delete/import/export, seeded run reproduction, 3D timeline playback, derived metrics and event review, equal-duration scenario deltas, and raw recovery export for invalid stored records. Engine assumptions are listed in `docs/SIMULATION_RULES.md`. The module is live during this phase; completion depends on all verification gates recorded in `DEVELOPMENT_PROGRESS.md`.

**Acceptance criteria**

- A user can configure a scenario, run it, watch simulated movement in 3D, inspect events/metrics, and compare two scenarios.
- Identical inputs + seed produce identical outputs; different tactics/pressing zones measurably affect behaviour in understandable ways.
- All displayed results trace to actual simulation data; no fabricated stats; UI clearly labels rule-based simulation.
- `npm run check` + tests pass.

**Complexity:** High · **Estimate:** 5–8 dev-days · **Dependencies:** Phases 2–5 (tactics/drawings/instructions data + playback scene). **Key risks:** rule tuning/credibility, 3D animation performance, scope explosion; keep rules documented and tested.

---

## Phase 7 — AI Tactical Intelligence

**Objective:** Grounded AI tactical analysis of actual workspace/simulation data via a secure server-side API integration.

**Tasks**

1. Choose provider; implement server-side function (Supabase Edge Function or equivalent) holding API key in server secrets; client calls function with auth token; local dev mock strategy for tests (not fake production analysis).
2. Define compact, versioned analysis payload from real data: format, pitch, lineups with coordinates/instructions, team tactics, drawings, optional simulation run summary/events. Compute deterministic spatial facts locally where possible (e.g. line spacing, width/depth, numerical overloads, distances between lines, zone occupancy) and pass them as candidate facts to reduce hallucination.
3. Structured output schema: findings with category (spatial weakness, positioning, defensive gap, pressing structure, transition, set-up suggestion), severity, explanation, evidence references (player/slot/zone/drawing IDs + coordinates), assumptions/uncertainty, recommended adjustments. Validate response against schema; reject malformed output with retry/error.
4. UI: AI Analyst module (only enabled when data available & configured) with analysis scope selection, run/compare alternatives, rendered findings linked to pitch (highlight referenced player/zone/drawing), loading/error/rate-limit states, history of analyses, explicit disclaimers that suggestions are decision support and depend on configured data. No data / not configured → explain clearly, no canned analysis.
5. Prompting & safety: system instructions to use only supplied facts, cite evidence, say "insufficient evidence" when needed, no invented player names/numbers/stats; token/cost limits; log prompt/model/version metadata (not secrets); guardrail review.
6. Comparison: analyze baseline vs modified tactical setup (e.g. two saved scenarios/workspaces) and compare grounded findings; never fabricate metrics.
7. Tests: mock server/provider unit tests for payload builder + schema validation; edge function tests; E2E with mocked analysis or opt-in live test; failure/rate-limit handling; secret scan.

**Acceptance criteria**

- AI analysis runs end-to-end via server-side function using actual active tactical data; output is structured, evidence-linked, and validated.
- No API keys in client bundle/env; missing configuration, empty data, timeouts, and malformed responses handled gracefully.
- No fabricated observations/statistics; evidence links correspond to real entities/coordinates.
- `npm run check` + tests pass; privacy/data-handling note documented.

**Complexity:** High · **Estimate:** 3–5 dev-days (+ provider setup) · **Dependencies:** Phases 4–6 (structured data; simulation optional but valuable), server environment. **Key risks:** hallucination, API cost/latency, secret security, schema drift.

---

## Phase 8 — Professional Workspace & Launch (IN PROGRESS)

**Objective:** Production-ready foundation: authentication, database, team management, sharing, performance, reliability, deployment.

**Tasks**

1. Supabase project setup; env config (`.env.example`); typed client; auth flows (sign up, sign in, magic link/OAuth as chosen, sign out, password reset, session persistence); protected routes; graceful unauthenticated/local mode decision documented.
2. Postgres schema + migrations for profiles, organisations/teams, team memberships/roles, sessions, squads, formations, library items, scenarios/analyses, shares; JSONB payloads + indexed metadata; RLS policies for tenant isolation; automated policy tests.
3. Sync/adapter layer: migrate local IndexedDB projects to cloud on sign-in (user choice), conflict handling, offline-first queue or clear sync status; Storage for profile images and export assets.
4. Coach workspace UI: team management, members/invites (as feasible), shared tactical libraries, session organisation/folders/tags, coaching reports (export PDF/PNG summaries from real content), sharing via scoped links/permissions; audit basic activity.
5. Performance optimisation: lazy-loaded studio/Three route, code splitting, font subsetting, texture/geometry budgets, memoisation, React profiling; bundle analysis and budgets.
6. Reliability: global error boundary, route-level error states, toast system, form validation, offline/network status, empty/loading skeletons, WebGL fallback, accessibility pass, cross-browser check (Chrome/Edge/Firefox if available; note test limitations).
7. Testing: expand Playwright-core E2E for auth (test project), cloud CRUD, sharing permissions, local-to-cloud migration; SQL/RLS tests; regression suite; deployment smoke.
8. Deployment preparation: hosting config (Vercel/Netlify/Cloudflare Pages or chosen host, SPA rewrites, security headers), env vars, edge function deploy, database migration steps, backup notes, monitoring/error reporting option, launch checklist and runbook.

**Acceptance criteria**

- Auth, cloud persistence, team/role management, sharing, and reports work end-to-end with RLS verified (users cannot access others' data).
- Local data migration to cloud is safe and explained; offline/error states handled.
- Performance budgets met; production build deployed to staging/preview and smoke-tested; rollback path documented.
- No known critical bugs; remaining minor issues listed; docs complete.

**Complexity:** Very High · **Estimate:** 6–10 dev-days · **Dependencies:** Phases 0–7. **Key risks:** auth/RLS mistakes, sync conflicts, scope of "team management/reports", hosting config.

---

## Cross-Phase Quality Gates

Every phase must satisfy all of the following before its completion report:

1. **Scope:** every feature promised for the phase is implemented and genuinely functional; anything omitted is explicitly reported as incomplete (never silently skipped or replaced with a fake placeholder).
2. **Automated checks:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` all pass.
3. **Browser verification:** run dev/preview in a real browser (Chrome via local install/Playwright-core); exercise new interactions; test responsive viewports; collect screenshots where visual output matters; watch console for errors.
4. **Regression:** previously working features still work; saved data remains compatible (migration tests once persistence exists).
5. **Documentation:** update `DEVELOPMENT_PROGRESS.md` (completed/incomplete phases, implemented features, known bugs, test results, next tasks) and relevant docs (architecture/data models/user notes).
6. **Honesty:** planned/future modules remain labelled Planned; no fabricated AI/analytics/simulation output.
7. **Completion report gate:** deliver an honest completion report (what was actually built, tested features, unresolved bugs/limitations, exact test commands, next phase). Per the owner's standing authorisation, if every gate item passes with no known critical/high-severity defect, proceed to the next phase autonomously; if a gate fails, stop and resolve or report the blocker rather than advancing.

---

## Risks Overview

Top technical/product risks and mitigations are maintained in [ARCHITECTURE.md §11](./ARCHITECTURE.md#11-technical-risks--mitigations). Current highest-risk phases are **2** (3D accuracy/performance), **4** (pointer interaction complexity), **6** (simulation credibility/scope), **7** (grounded AI + secrets), and **8** (auth/RLS/sync). Each phase plan is intentionally conservative and gated.
