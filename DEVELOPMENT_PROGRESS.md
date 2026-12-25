# Tactical Genius — Development Progress

**Last updated:** 2026-12-26
**Current status:** Phases 6–7 complete (v0.7.0–v0.8.0); Phase 8 — Professional Workspace & Launch implemented locally, external cloud launch verification pending. Performance Analysis is live for saved simulation runs and coach-entered data. The Tactical Operations Room now uses the async analysis queue (`analysis_queue` + `provider_health` migration, `/api/analyze`, `/api/worker/process-queue`, Supabase Realtime row subscription with an unconditional 2.5 s polling fallback) and the Studio ships the compact Training Equipment toolset.
**Next phase:** Complete the Phase 8 external Supabase and hosting gates when project credentials are available. No further product phase is planned.

> This file is updated after every phase and is the source of truth for what actually works. Planned modules are not functional until listed under "Completed phases" / "Implemented features".

---

## Upgrade #12 — open 3D venue + identity landing, legal, PWA & GA4 (v1.0.0, 2026-12-26)

**Status: implemented and locally verified.** This upgrade sits on top of the v0.9.0 Phase 8 workspace without changing `server/analysisProviders.ts` or `server/analysisPrompt.ts`, the 3-per-day AI analysis limit, the 2-per-day Live Lecture host limit, Simulation Mode, Smart Ball Snap, Performance Analysis playback/video export, AI context awareness, caching/cleanup, white-label UI, coaching language, `<bdi>` fixes or tablet canvas broadcast.

- **3D venue cleanup:** removed every bowl, stand tier, perimeter rail/wall, seat block, advertising board and futsal roof truss from `Stadium.tsx` / `stadiumLayout.ts`; only the free-standing outdoor floodlight masts remain. Lights, sky dome, fog and bokeh are untouched; pitch dimensions, camera poses and player tokens were not changed. `stadiumLayout.test.ts` now asserts the reduced open layout (no legacy builders, no boxes, no seats/boards/trusses, no floodlight footprint over play).
- **Identity landing page (`/`):** brand-first hero with a bilingual AR/EN headline pair, version badge (`v1.0.0`, from `BRAND.version` / `package.json`), two CTAs (Open Studio / ابدأ الآن and Install App / تثبيت التطبيق), a lightweight tactical-board illustration, four feature cards and a 3-step Quick Start strip directly above the footer. `RootGate` + `landingGate.ts` bypass the landing for signed-in users, standalone/window-controls-overlay windows, all non-root routes, legal pages and deep/invite links (`?live=`, `?room=`, `?code=`, `?invite=`, `?tactic=`, `?share=`), normalising root links to their target screen. The 23 gate tests cover these cases.
- **Brand footer & legal:** `SiteFooter` centralises localised inline SVG icons for YouTube, WhatsApp, Instagram, Facebook, TikTok, X, Discord and Telegram (no LinkedIn) from `src/config/socialLinks.ts`; empty or unsafe URLs are hidden (8 config tests). Share App uses `navigator.share` and falls back to clipboard with the localized "Link copied / تم نسخ الرابط" toast. `/privacy` (10 sections) and `/terms` (11 sections) are standalone, bilingual and available logged out, with a Last Updated badge, collapsible mobile + sticky desktop Quick Jump table of contents, numbered sections, anchor links, a Back to Tactical Genius link, a `<bdi>`-protected footer and contact channels sourced from the config. Terms state the rolling 3-per-24h AI limit, the 2-per-24h Live Lecture host limit, the single active room policy and the right to adjust quotas.
- **Installable PWA:** `public/manifest.webmanifest` (name, short_name, description, standalone + window-controls-overlay, orientation any, start_url/scope `/`, theme/background colours, 192/512 any + maskable icons, apple touch icon, shortcuts, `launch_handler.client_mode: ["navigate-existing","auto"]`, `handle_links: "preferred"`), five generated PNG icons derived from the existing brand mark (generator script included), index.html meta/link tags, and `vercel.json` cache headers plus the CSP `script-src` entry for googletagmanager. The service worker is registered only in production as `/sw.js?v=<build id>` (build id injected via `define`); HTML is network-first with an offline fallback, static assets are stale-while-revalidate, and `/api/*`, Supabase auth/rest/realtime/storage/functions, cross-origin/Jitsi/GA, authorized and Range requests are never handled or cached. A new build's worker waits; `PwaUpdatePrompt` shows the localized Update Available banner and only reloads after Refresh. Browser checks verified the two-build update flow, old-cache cleanup and the cached-entry allowlist.
- **Deep-link capturing:** `DeepLinkHandler` intercepts cross-document same-origin navigations with the Navigation API and routes client-side (verified to preserve in-memory Studio state); a focus/visibility fallback re-syncs the router. Root room, invite and tactic links redirect to their screens without showing the landing.
- **Google Analytics 4:** `src/lib/analytics.ts` is a typed, injectable helper: silent no-op for empty/placeholder/invalid IDs, async `gtag.js` injection (CSP updated), `anonymize_ip: true`, `send_page_view: false`, pathname-only page views (no query strings, room tokens or hashes) and an allowlist for event names/params. `AnalyticsTracker` sends manual SPA page views on pathname changes; events wired: `open_studio`, `install_app_click`, `pwa_installed`, `share_app`, `social_click`, `run_simulation`, `ai_analysis_requested`, `live_lecture_started`, `export_video`, `language_changed`. `.env.example` documents the only new Vercel variable, `VITE_GA_MEASUREMENT_ID`.
- **Verification:** `npm run typecheck` passed; `npm run lint` 0 warnings / 0 errors; `npm run test -- --pool=threads` 91 files / 679 tests passed; `npm run build` passed (existing >500 kB chunk warning; main JS 1,074.52 kB / gzip 325.64 kB, CSS 98.44 kB / gzip 22.32 kB). Playwright checks: 110 landing/legal/routing/PWA assertions, 13 update-flow assertions across two real builds and 19 assertions against a GA-configured build. Screenshots are under `test-results/upgrade12-*.png`.
- **Owner actions:** add real profile URLs/contact details to `src/config/socialLinks.ts` (empty entries stay hidden) and add **`VITE_GA_MEASUREMENT_ID`** in Vercel once the GA4 property exists (see `docs/DEPLOYMENT.md`). The deployment notes also explain which GA4 Enhanced Measurement setting to switch off to avoid double page views.

---

## 1. Phase Status

| Phase | Name | Status | Completion report |
| --- | --- | --- | --- |
| 0 | Project inspection & architecture | **Complete** | Delivered in Phase 0 report; approved by user |
| 1 | UI foundation & dashboard | **Complete** (v0.2.0) | Delivered in Phase 1 report; approved by user |
| 2 | 3D multi-format pitch engine | **Complete** (v0.3.0) | This report; verified against quality gate before Phase 3 starts |
| 3 | Players, squads & formations | **Complete** (v0.4.0) | 197 unit tests; 1,624 browser checks on dev and preview each |
| 4 | Tactical editing system | **Complete** (v0.5.0) | 211 unit tests; 208 new + 1,624 regression browser checks per environment |
| 5 | Data & project management | **Complete** (v0.6.0) | 227 unit tests; 1,863 browser checks per environment, with development mobile rerun |
| 6 | Match simulation engine | **Complete** (v0.7.0) | 236 unit tests; 72 Phase 6 browser checks per environment across four viewports; visual review passed |
| 7 | AI tactical intelligence | **Complete** (v0.8.0) | 239 unit tests at the phase gate; 36 browser checks per environment across four viewports; external provider deployment not configured |
| 8 | Professional workspace & launch | In progress (v0.9.0) | Local-first cloud/auth adapter, RLS migration, migration/restore UI and deployment docs; live Supabase and host gates pending |

**Completed phases:** 0, 1, 2, 3, 4, 5, 6, 7.
**Incomplete phases:** Phase 8 external deployment, live RLS/policy checks, invitations/sharing, cloud library/storage sync, cross-browser checks and performance-budget closure.

### Phase 3 completion report (2026-12-18)

**Gate: PASS.** Typecheck, lint, 197 unit tests across 22 files and production build passed. The full browser suite passed **1,624 checks on development and 1,624 checks on production preview**, across all four viewport sizes, including WebGL fallback and previous-phase regressions. Screenshot review confirmed the corrected formation bounds and responsive squad, formation and lineup layouts. No console errors or horizontal overflow were reported. The checkpoint below records the verification work leading to this result. No new dependencies were introduced; domain data remains in memory until Phase 5. Phase 4 begins under the existing authorization.

The code had progressed beyond the last completed-phase report: package version 0.4.0 includes the squad/player and custom-formation workspaces, 26 built-in formations (16/5/5), pure library and lineup transitions, and Studio token selection/drag, labels, bench swaps and captaincy. The previous handoff recorded clean typecheck/lint and 195 tests across 21 files, plus a limited browser probe. These are not a completed Phase 3 quality gate.

Development and production-preview verification pass: strict typecheck, Oxlint, 197 tests across 22 files, production build and 1,624 browser checks per environment across desktop (1440×1000), laptop (1024×768), tablet (768×1024) and mobile (390×844). `scripts/smoke.mjs` retains earlier regressions and calls `scripts/smoke-phase3.mjs` for form-driven squad/player/formation CRUD, validation and photos, transfers, lineup assignment, labels, captaincy, bench swaps, pointer dragging, format retention and linked-deletion checks. No test data is preloaded into the product.

Architecture and design continue from the original plan. No new dependencies were added. Git is still unavailable and no `.git` directory exists. Domain data remains in memory until Phase 5.

Verification findings addressed so far:

- Confirmation buttons now expose valid `data-*` hooks used by the browser workflows.
- Projected token-label hosts replace Drei `Html` to eliminate React 19 synchronous-root-unmount errors during lineup changes and route transitions. A focused run passed the desktop, laptop and mobile workflows without console errors.
- Screenshot review found that formation SVG bounds cropped the bottom/right pitch edges. Padded view bounds now include the full pitch, goals and edge markers; pointer mapping uses the SVG screen matrix. Geometry regressions cover boundary visibility and coordinate round trips.
- The tablet formation drag assertion failed in the previous focused run. The revised browser interaction waits for the marker to be actionable before dragging; it now passes in the full four-viewport development suite.

Corrected screenshots reviewed include the desktop formation gallery and tablet/mobile formation editors. Pitch boundaries, both goals and slot markers are fully visible; the editor stacks its coordinate controls at narrow widths. Earlier reviews covered squad rosters and Studio lineups. All four viewport runs report zero console errors and no horizontal overflow.

### Phase 3 implementation inventory

- **Squad and player libraries:** empty initial state; squad create/edit/duplicate/delete, format scope and kit colours; player profiles, shirt-number uniqueness, main/secondary positions, tactical role, optional coach-entered attributes and bounded photo uploads; roster sorting, transfers and linked-deletion consequences.
- **Formation library:** 16 eleven-a-side, five seven-a-side and five futsal presets; protected built-ins; custom create/duplicate/edit/rename/delete; SVG dragging and numeric slot coordinates; validation of names, positions, keys and goalkeeper count.
- **Studio:** compatible Home/Away squad assignment, position-fit selection, short-squad guidance, bench swaps, vacating slots and captaincy; coloured 3D tokens, three label modes, selection and clamped pointer dragging with stationary camera; independent format workspaces preserve existing lineups and inherit compatible squads for new formats.
- **State consistency:** custom formation edits preserve existing lineup coordinates; explicit application rebuilds a lineup; deleting a linked custom formation resets the team to its format default. Player/squad changes propagate through linked workspaces and clear obsolete references.
- **Architecture:** existing domain/pure-transition/Zustand/isolated-scene structure retained. Shared deletion dialogs and formation coordinate controls keep UI responsibilities focused. No additional dependencies.
- **Build:** main JS 468.40 kB (gzip 141.48 kB), CSS 65.09 kB (gzip 16.65 kB), lazy StudioCanvas 964.54 kB (gzip 256.24 kB). The documented large Three.js chunk warning remains; performance optimisation is scheduled in Phase 8.
- **Limitations:** library and workspace edits are in memory until Phase 5. Browser tests use headless local Chrome and verify functionality/layout; they are not hardware performance benchmarks. Tactical drawings, persistence, simulation, AI and cloud services remain planned.

---

## 2. Earlier Phases (summary)

### Phase 6 completion report (2026-12-18)

Added separate scenario, participant, frame, event, run and comparison models plus a pure metre-based engine in `services/simulation/`. Scenario creation snapshots actual assigned players and rejects empty sides/invalid parameters. Initial movement rules cover formations, tactics, controlled player tags, movement paths and pressing zones; ball travel, geometric interception, passes, possession, zone entries and distances produce traceable results. Runs use a seeded generator and bounded tick budget. Rules and limitations are documented in `docs/SIMULATION_RULES.md`.

**Gate: PASS.** `npm run check` passed typecheck, lint, 236 unit tests across 30 files and production build. The dedicated Phase 6 browser workflow passed 72 checks on development and 72 checks on production preview across desktop, laptop, tablet and mobile. It covers real lineup creation and assignment, scenario setup, deterministic engine-version playback, timeline controls, play/pause, saved-run reload, JSON export, equal-duration comparison, malformed-record recovery export, no horizontal overflow and no browser console errors. Screenshots were reviewed at all four viewport sizes; the existing sticky shell remains readable over long full-page captures and the simulator layout stacks correctly on tablet/mobile.

The simulator captures actual assigned players and coach-entered tactics, instructions and drawings into detached snapshots. Unfilled lineup slots remain empty; no sample players or generated match statistics are introduced. Scenario records use a separate IndexedDB database and regenerate frames from the recorded engine version. Results are explicitly labelled as rule-based simulated output. Phase 6 is complete; Phase 7 proceeds under standing authorization.

### Phase 7 completion report (2026-12-18)

**Gate: PASS for repository scope.** `npm run check` passed typecheck, lint, 239 tests across 31 files and production build. The Phase 7 browser workflow passed 36 checks on development and 36 on production preview across desktop, laptop, tablet and mobile. Screenshots were reviewed at all four sizes. The browser tests use an explicit mocked server response to verify request payloads and client-side schema/evidence validation; they do not claim a live provider deployment.

Delivered a versioned analysis payload, locally computed spatial facts tied to actual player/slot/drawing IDs, bounded result schema, validated local history and responsive Analyst page. The server adapter validates the signed-in Supabase access token before calling the provider and keeps the provider key server-side. Empty workspaces do not send requests or show canned findings. Live provider credentials and server deployment remain operator configuration. Phase 7 is complete at the code and browser-contract level; Phase 8 proceeds under the standing authorization.

### Async Tactical Analysis Queue & Training Equipment (2026-12-23)

**Tactical Operations Room queue.** `POST /api/analyze` now authenticates the Supabase user, enforces the 10-per-UTC-day quota (`429` with localized English/Arabic resets-tomorrow message), rejects concurrent pending/processing jobs with `409` (localized wait message), applies priority `0` for `ADMIN_PRIORITY_EMAILS` (case-insensitive, bypasses quota and lock, `remaining_today: null`), `1` for live/VIP flags, `2` for the first accepted request of the day and `3` for repeats, then inserts into `public.analysis_queue` and returns `{ job_id, remaining_today }`. Immediately after a successful insert it triggers one queue worker pass (`processNextAnalysisJob`) directly: inside Vercel `waitUntil` from `@vercel/functions` when a request context exists (so the `202` returns before the AI call while the function stays alive up to the 60 s `maxDuration` configured in `vercel.json`), or awaited inline on runtimes without `waitUntil`; failures are logged clearly with credentials redacted. `GET|POST /api/worker/process-queue` remains protected by `CRON_SECRET` (Bearer or `x-cron-secret`, constant-time digest compare) for optional external/cron triggers, claims the next pending job by `priority ASC, created_at ASC`, marks it `processing` and increments `attempts`, then tries the env-configured providers in order: Gemini (default `gemini-3.5-flash-lite`, always first when `GEMINI_API_KEY` is set), Groq (default `openai/gpt-oss-120b`), Cerebras, Mistral, OpenRouter (`openrouter/free`), GitHub Models and Cloudflare Workers AI. Every provider receives the same UEFA Pro / FIFA Performance Analyst system prompt (temperature 0.2, exact coordinates/format/opponent/equipment grounding, full Principles of Play vocabulary, strict JSON schema) and writes all human-readable output in `payload.language`. HTTP 429s, timeouts, invalid output and transport errors mark the provider `cooldown` for 60 seconds in `provider_health` and fail over; HTTP 402 billing failures use a 24-hour cooldown (so Mistral is not retried on every request), all-cooling jobs are released back to `pending`, unconfigured deployments fail clearly. `supabase/migrations/202612230001_analysis_queue.sql` creates both tables, seeds the seven providers, enables RLS with select-own access to `analysis_queue` and adds it to `supabase_realtime`.

**Browser flow.** `AnalystPage` renders instant local geometric metrics (formation lines, width, depth, line spacing, equipment count) before any network call, then shows a smooth four-stage localized progress panel with no queue numbers or job ids. It watches its specific `analysis_queue` row through Supabase Realtime (`id=eq.<job_id>`) plus an independent polling fallback that reads immediately and every 2.5 s even when Realtime subscribes successfully and refreshes a near-expiry session (`watchAnalysisJob`); on `completed`/`failed` (or unmount) polling stops, in-flight reads abort and the channel is removed before the terminal row is handled. `buildQueuedAnalysisResult` validates the schema-version-2 `QueuedAnalysisResult`, which is saved to scoped history and rendered as Executive Summary, Principles of Play cards (in possession, out of possession, transitions), Strengths and Gaps, Player-by-Player Movements and Actionable Tactical Solutions in the requested text direction.

**Training Equipment.** One compact localized "Training Equipment" toolbar button opens a categorized popover with icons and labels: Markings (Cones, Flat Disc Cones, Slalom Poles, Agility Rings), Agility & Speed (Hurdles, Agility Ladder), Goals & Finishing (Mini Goals, Training Mannequins, Rebounder) and Balls & Zones (Extra Balls, Shaded Drill Zones). Items drag onto the pitch, can be selected, rotated, recoloured and deleted, persist with the per-format workspace alongside formations, and are sent in the analysis payload with exact `(x, y)` coordinates, rotation, colour and type. All new labels, stages, errors and equipment names are localized in English and Arabic.

**Verification.** `npm run check` (typecheck, lint, Vitest, production build) passes with 68 test files / 451 tests, including new suites for the queue schema/migration, handler (auth, admin bypass, quota, lock, priority, payload), immediate post-enqueue worker trigger (`waitUntil` scheduling, inline fallback, failure logging/redaction, deferral), the `/api/analyze` and `/api/worker/process-queue` Vercel adapters (HTTP 200 + `completed`/`failed` row updates), provider registry and failover, worker claim/cooldown/deferral, prompt contract, client error mapping, Realtime parsing/subscription plus the `watchAnalysisJob` polling watcher (immediate read, 2.5 s cadence with Realtime subscribed, stop/unsubscribe on `completed`/`failed`/unmount, transient-error resilience, session refresh), completed-row parsing/validation and server-rendered `ResultView` output (all sections, provider attribution, RTL), payload equipment, metrics, history v2, equipment domain/store, persistence round-trip and Arabic localization coverage. `npm run smoke:phase7` passes 180 browser checks across desktop, laptop, tablet and mobile (45 per viewport) with a mocked `/api/analyze` enqueue response and mocked `analysis_queue` polling row: instant local metrics, the four-stage progress panel without queue ids, Training Equipment palette/inspector, payload contents, rendered result sections, saved v2 history, no horizontal overflow and no console errors. A 1024–1279 px layout overflow from long saved-summary text was found by that run and fixed with explicit `grid-cols-1`/`min-w-0` columns. `docs/ANALYSIS_API.md` documents the queue lifecycle, endpoints, environment variables, prompt/output contract and browser behaviour; `docs/DEPLOYMENT.md` lists the new migration and server variables. External Supabase credentials, provider keys and a deployed worker trigger remain operator configuration.

### Phase 8 implementation and verification checkpoint (2026-12-18)

The `/workspace` route now provides explicit local-only mode, sign-up/sign-in/sign-out with refresh-token handling, online/offline status, organization membership display and creation, validated project migration, confirmed cloud restore, project JSON backup and escaped HTML coaching report export. No upload runs without credentials or without a coach action. `supabase/migrations/202612180001_phase8_workspace.sql` creates profiles, organizations, memberships and project snapshots with tenant RLS. `.env.example`, `vercel.json` and `docs/DEPLOYMENT.md` document setup, recovery and rollback.

**Repository gate: PASS.** `cmd /c npm run check` passed typecheck, lint, 244 tests across 33 files and production build. `cmd /c npm run smoke:phase8` passed 40 browser checks on development and 40 on production preview across desktop, laptop, tablet and mobile. Updated Phase 7 workflow runs also passed 36 checks per environment. The Phase 8 checks cover unconfigured local mode, absence of cloud requests, project/report downloads, offline status, no horizontal overflow and no console errors. All four viewport screenshots were reviewed. The existing 971.74 kB lazy Studio chunk warning remains; Phase 8 did not close a bundle-size budget.

**Launch gate remains open.** No Supabase project, credentials, deployed AI function, hosting account or second-user test identities are available in this workspace. Therefore live auth, migration/restore against Postgres, RLS isolation between tenants, invite delivery, shared library/storage behavior, live production deployment, and Chrome/Edge/Firefox comparison have not been verified. Invite delivery, scoped sharing links, cloud library sync, Storage uploads, Realtime collaboration and offline write queues are not implemented. The shipped migration is a reviewable starting schema and must be applied and tested in an operator-owned project before production use. Phase 8 remains in progress until those gates pass; there is no Phase 9 to advance to.

### Performance Analysis module implementation (2026-12-18)

`/performance` and `/performance-analysis` now open the live Performance Analysis page. It loads completed saved runs from the simulation IndexedDB store and reproduces their versioned engine outputs, then aggregates pass completion, saved drawing zone-entry events and participant distance. Equal-duration runs can be compared by team and metric. The page separately labels coach-entered squad attributes and distinguishes active session, format, squad and formation context from simulated output. With no saved run or imported dataset, it shows empty states with direct links to Match Simulator and Tactical Studio; no external dataset importer is currently configured. The HTML coaching report uses the shared download service and contains only local project counts and saved run output.

Browser verification exercises both empty and populated states: it creates real squads in an isolated browser context, assigns those squads in Studio, saves two equal-duration runs, compares their outputs and downloads the report. The responsive check covers desktop, laptop, tablet and mobile. The general suite retains the existing route and shell regressions; focused phase suites cover Simulator, Analyst and Workspace.

### Phase 5 completion report (2026-12-18)

**Gate: PASS.** Final `npm run check` passed typecheck, lint, 227 unit tests across 29 files and production build. Development and production preview covered 92 Phase 5 workflows, 11 real IndexedDB fault cases, 208 editor checks and 1,552 general regression checks across desktop, laptop, tablet and mobile (1,863 checks per environment). Development's mobile regression initially timed out on a formation-editor click; its isolated 388-check rerun passed. The final PNG placement correction passed the 23 mobile workflows and 11 fault cases in both environments. No browser console errors or horizontal overflow were reported in passing runs.

Delivered: versioned, recursively validated local projects; atomic IndexedDB writes with revision conflicts; startup hydration, debounced autosave, manual retry and unload protection; session create/open/rename/duplicate/confirmed delete/search/sort; reusable shared squad and custom-formation library management; cross-session reference reconciliation; validated JSON import/export; real WebGL PNG capture with projected labels. Storage failures retain work for export; malformed stored projects retain raw backups. No sample players, generated analysis or dependencies were added.

Screenshots and exported images were reviewed at all four sizes. The final mobile PNG keeps the full goalkeeper caption visible and relocates the overlapping midfield caption with a connector to its original anchor. Documentation covers the schema, adapter, recovery and backup workflow. The earlier checkpoints below are historical and superseded by this report.

Limits: local storage is specific to browser/origin; camera state and undo history are transient; crowded PNG captions may move with connector lines and approximate DOM styling. Tests used headless local Chrome, not hardware performance benchmarks. The 971.51 kB lazy Three.js chunk warning remains for Phase 8. No known critical/high-severity defects remain in Phase 5 scope. Phase 6 proceeds under standing authorization.

### Phase 5 verification update (v0.6.0)

The development mobile regression rerun passed all 388 checks, completing viewport coverage after the earlier click timeout. Final PNG review still found a caption collision: the vertical placement search was too short for the dense mobile formation, so it now searches the available image height. Its verification stopped because Oxlint scanned the temporary `dist-phase5-final` build. Windows denied moving that generated directory; it is now explicitly ignored alongside the standard build output. Source lint, build and the affected mobile workflows must pass before this phase closes.

The final caption-collision correction passes `npm run check` (227 tests). An isolated preview attempt was rejected by Vite's single-preview process lock. The temporary runner has been removed; the existing preview on port 4173 will verify the final build now that its earlier full regression run has completed. This was a verification-runner issue, not a failed application check.

Production preview has now passed the full suite: 92 Phase 5 workflows, 11 IndexedDB fault checks, 208 editor checks and 1,552 general regression checks (1,863 total) across all four viewports. The development regression rerun is still pending. Subsequent PNG review confirmed that edge clamping retained the full mobile goalkeeper caption but created a collision with the adjacent slot caption. Export now moves overlapping captions vertically and draws a connector to the original position. The final build and affected production export workflows are running against a separate preview on port 4174; Phase 5 remains open until those results and visual review pass.

Development persistence/export verification subsequently passed all 92 expanded browser checks across four viewports, all 11 real IndexedDB fault checks, and all 208 Phase 4 drawing/editor checks. The full older regression suite passed normal interactions at every viewport but its desktop WebGL-fallback probe ran before asynchronous hydration/scene readiness; the probe now explicitly waits for capability detection before asserting fallback behavior. That regression rerun and production-preview verification remain pending.

The remaining session screenshots and lineup PNGs were reviewed at desktop/tablet/mobile. Mobile PNG review found a partially clipped goalkeeper caption; export now keeps partially visible captions inside the image edge while excluding completely offscreen labels. Checks and the affected export workflows are rerunning for this final correction. Phase 5 is still awaiting its complete gate.

The latest `npm run check` passed typecheck, lint, 227 tests across 29 files and the production build. New coordinator tests cover serialized saves during concurrent edits, session switches before autosave, quota retry, corrupt-data preservation and cancellation of intermediate drag snapshots. Validation now rejects saved teams that omit a squad player from both lineup and bench.

Reload testing exposed an accessible-name issue with populated instruction textareas; explicit accessible names fix it. Earlier regression workflows now create a fresh session when testing first-time format creation, since old workspaces correctly survive reload. Extended persistence workflows passed laptop, tablet and mobile; a desktop rerun is underway, along with full development regressions and production-preview verification. No Phase 5 completion claim is made yet.

Visual review of `test-results/phase5-review.png` confirmed futsal PNG geometry, visible notes and session/format footers across all four aspect ratios, projected lineup labels in laptop/tablet exports, and responsive session management in laptop/mobile screenshots. Remaining final screenshots and browser-gate results are pending. The Three.js chunk-size warning remains tracked for Phase 8; no dependencies were added.

### Phase 5 implementation checkpoint (2026-12-18)

Persistence foundations now exist in `src/services/persistence/`: a versioned project envelope and adapter contract, recursive runtime validation, explicit migration dispatch, JSON parsing with an import-size limit, and an IndexedDB adapter with separate session/squad/formation/meta stores committed atomically. Revision checks reject conflicting writes from another tab. Invalid data is returned raw for recovery rather than discarded. Missing IndexedDB, blocked upgrades and quota errors have actionable messages. New validation tests cover all three formats, malformed input, missing references, incompatible versions and unavailable storage.

The adapter is now connected through a hydration boundary and serialized, debounced autosave with manual retry. `/sessions` supports create/open/search/sort/rename/duplicate/confirmed delete, validated JSON replacement and project export. `/library` lists shared squads/custom formations, filters them, and supports rename/duplicate/confirmed delete. Shared library edits reconcile references across sessions. PNG capture synchronously renders WebGL then composites projected labels and a session/format footer without preserving every frame's drawing buffer.

Intermediate verification passed typecheck, lint, 218 tests and production build, plus 18 focused desktop browser checks for reload persistence, session CRUD, library duplication/rename, saved drawings/formats, PNG download and JSON round-trip. The exported desktop futsal PNG was visually reviewed: correct pitch, anchored note and footer are visible. Additional reconciliation tests and real-browser fault scenarios (missing IndexedDB, atomic rollback on quota failure, corrupt metadata/raw backup, stale-tab conflicts) have since been added. Full responsive/regression/production-preview gates, metadata/copy reconciliation and complete documentation remain pending. Phase 5 is in progress and is not yet complete.

### Phase 4 completion report (2026-12-18)

**Gate: PASS.** `npm run check` passed strict typecheck, lint, 211 tests across 26 files and production build. `npm run smoke:phase4` passed 208 checks and `npm run smoke` passed 1,624 checks on both development and production preview (`SMOKE_URL=http://127.0.0.1:4173/`), at desktop, laptop, tablet and mobile sizes. Screenshots were reviewed for all four sizes and a full-size pitch crop confirmed visible paths, arrowheads and translucent zones. Browser runs reported no console errors or horizontal overflow. Existing features and WebGL fallback passed regression. No known critical/high-severity defects remain. Data/history remain in memory, drawing vertices cannot be repositioned after creation (style/caption/delete are supported as planned), and the large lazy Three.js bundle remains for Phase 8 optimization. Phase 5 proceeds under standing authorization.

- Nine accessible toolbar tools (Select plus eight drawing kinds) and V/P/M/R/D/Z/A/F/N shortcuts; shortcuts ignore text fields and dialogs. Global pitch coordinates are raycast from actual pointer input. Two-point tools accept drag or two clicks; running paths and zones accept point-by-point input and Enter/double-click, with first-corner closing for zones; freehand samples and simplifies points; notes use a text dialog.
- Three.js ribbon geometry renders physical stroke widths, dashes and arrowheads; running paths use a centripetal curve; zones are triangulated with translucent fills. Drawing hosts use the existing projected-label lifecycle. A drawing list provides an accessible selection alternative to clicking geometry; caption, colour, width, opacity and dash controls apply to real stored data. Delete and clear work; clear requires confirmation.
- Player instructions edit duty, structured tags and note for a filled slot. Home/Away team tactics edit mentality, build-up, pressing, width, defensive line, transition and notes. Explicit Apply actions form one undo step.
- Pure history holds at most 80 structurally shared document snapshots, including libraries to avoid dangling restored references. Camera, tool and selection changes are transient. Domain edits, including format activation, are recorded. A full player drag is grouped into one entry; Escape/pointer cancellation restores its starting snapshot. New edits clear redo. Undo/redo buttons and Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z / Ctrl+Y are wired.
- Limits: 200 drawings per workspace, 256 path points, 64 zone corners, 240-character drawing captions/notes, stroke width 0.05–1.5 m and opacity 0.1–1. Invalid or capacity-limited drawing commits show guidance. History and all domain data remain in memory; saving belongs to Phase 5.
- Development and production-preview gates passed the commands and counts above. Coverage includes every drawing kind and shortcut, double-click completion, pitch selection, stroke/opacity controls, grouped token dragging, Escape rollback, formation undo, instructions, camera isolation, format retention and WebGL fallback. All four viewport screenshot reviews are complete.
- Added files: `domain/drawing.ts`, `drawingGeometry.ts`; `store/editorActions.ts`, `editorHistory.ts`; `features/studio/editor/`; scene drawing geometry, interaction and rendering files; `scripts/smoke-phase4.mjs`. Existing architecture and dependencies are retained. The Phase 4 gate is complete.

### Phase 0 — Inspection, architecture & domain foundation (Complete)

- Inspected `C:\Users\hp` and `D:\`: no existing project; scaffolded a fresh Vite 8 + React 19 + TypeScript 7 project at `C:\Users\hp\tactical-genius`; other personal files untouched.
- Environment: Windows, Node v22.20.0, npm 10.9.3, local Chrome/Edge, NVIDIA Quadro P2000; no `git` on PATH; PowerShell `npm.ps1` blocked (use `cmd /c "npm ..."`).
- Installed `three`, `@types/three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, `lucide-react`, `tailwindcss`, `@tailwindcss/vite`, Fontsource fonts, `vitest`, `playwright-core`. No Supabase/AI packages.
- Framework-free `src/domain/`: formats, official + training pitch specs with validators (`pitch.ts`, `pitchFormats.ts`), players (17 position codes, shirt-number/label helpers), squads/kits, formations, team-relative ↔ global ↔ metre coordinates, tactics/drawings (8 kinds)/player instructions (16 tags)/team tactics, sessions/workspaces (`SESSION_SCHEMA_VERSION = 1`), barrel exports.
- Design tokens and fonts; initial foundation screen (retired in Phase 1). 5 test files / 46 tests; docs set created.

### Phase 1 — UI foundation & dashboard (Complete, v0.2.0)

- Routing: `react-router-dom` 7 (`BrowserRouter`) with layout route `AppShell`; `/` Dashboard live, planned pages for the other eight modules (excluding live `/studio` from Phase 2), wildcard 404. History-fallback hosting requirement documented.
- Shell: skip link, sticky collapsible desktop sidebar (`tg:ui:sidebar-collapsed` in localStorage, try/catch), mobile modal `Sheet` drawer, breadcrumb top bar, read-only "No active session · Phase 5" chip, Build menu, footer, route titles, scroll/hash handling, focus management that never steals initial-load focus (StrictMode-safe via location key ref).
- Primitives in `src/components/ui/`: Button + `buttonStyles`, IconButton, Badge, Card, SectionHeader, PageHeader, Tabs, Dialog, Sheet, DropdownMenu, TextField, Select, EmptyState, Tooltip, ToastProvider/useToast, shared `useFocusTrap`; error boundary with `TG-…` reference and retry/dashboard recovery; designed 404.
- Dashboard: hero with working CTAs; `FormatSpecExplorer` (live domain-driven tabs + SVG blueprint preview); honest session-library empty state; domain toolkit counts; filterable nine-phase roadmap (search, status filter, count, empty state, reset).
- About-build dialog built from `config/brand.ts` + `buildSummary.ts`, copyable summary with toast; focus trap, Escape, focus restore.
- Verification: `npm run check` passed (9 files / 65 tests); smoke 718 checks on dev and production preview across four viewports.

---

## 3. Phase 2 — 3D Multi-Format Pitch Engine (Complete, v0.3.0)

**Package version:** `0.3.0` (`package.json`, `package-lock.json`, `BRAND`, roadmap) · **Phase label:** Phase 2 — 3D Multi-Format Pitch Engine · **New runtime dependencies:** none added (Three.js 0.187, R3F 9.8, Drei 10.7, Zustand 5.1 installed since Phase 0 are now used).

### 3.1 Domain geometry planning & camera framing (framework-free)

- `src/domain/pitchGeometry.ts` — pure, framework-free plan-view builder from a resolved `PitchConfiguration`:
  - metre-space coordinate conventions, `meterToWorld` / `worldToMeter` mapping into Three.js world space (pitch centre at origin, world `x = metreX − L/2`, `z = metreY − W/2`, `y` up), `PITCH_RUN_OFF` per format;
  - `buildPitchPlan(format, config)` produces boundary + halfway + centre circle + centre mark, corner arcs, penalty-area boxes (11-a-side, 7-a-side) or futsal quarter-circle penalty areas built from six-metre arcs joined by a 3.16 m line, goal areas where defined, penalty spots, penalty arcs (`buildPenaltyArcPoints` skips the arc when geometry does not cross the box line), futsal second penalty mark + 5 m flank marks, substitution zones, goal anchors and dimension metadata — all in metres.
  - Arc/circle sampling helpers (`sampleArc`, `sampleCircle`) shared by plan and 3D builders.
- `src/features/studio/scene/cameraPoses.ts` — pure perspective camera framing math per format and aspect ratio: four presets (**Broadcast**, **Tactical**, **Low touchline**, **End-to-end**), `CAMERA_FOV_DEG`, distance fitting for pitch extents and aspect, constrained orbit target. Tests cover framing distance vs aspect and preset distinctness.
- `src/domain/__tests__/pitchGeometry.test.ts` — 10 tests covering view mapping, plan features per format, training dimension changes preserving the marking family, arc edge cases.

### 3.2 Studio state & store (`src/store/`)

- `studioState.ts` — pure transitions/selectors with no React/Three imports:
  - `StudioState` separates session data (`TacticalSession` with one `SessionWorkspace` per format, `SESSION_SCHEMA_VERSION = 1`) from transient UI state (`cameraPresetByFormat`, `cameraResetNonce`, `displayQuality`).
  - `createStudioSession` / `createInitialStudioState` create the active format's empty workspace (official pitch, default Home/Away team setups with default kits and tactics, no invented players/squads; `formationName: 'Unassigned'`).
  - `activateFormat` lazily creates a missing workspace (official pitch, fresh empty teams) while previously created workspaces keep their exact object references; initialises the new format's camera preset to Broadcast without touching existing ones.
  - `applyPitchStandard` rebuilds only the active workspace's pitch for Official/Training via `createPitchConfiguration` and validates it; throws on invalid configuration.
  - `applyCameraPreset` remembers the preset per format and bumps refit nonce; `resetActiveCamera` refits without changing preset; `applyDisplayQuality` switches high/performance.
  - Selectors: `selectActiveFormat`, `selectActiveWorkspace`, `selectActiveCameraPreset`, `selectCreatedFormats`.
- `studioStore.ts` — Zustand 5 store (`useStudioStore`) wrapping the pure transitions; reads the stored display-quality preference on init; writes only that non-critical preference to `localStorage` (`tg:ui:studio-quality`), try/catch guarded. No persistence of session/workspace data (Phase 5).
- `src/config/studio.ts` — camera preset definitions/labels/descriptions, display-quality options, pitch-standard options, `STUDIO_UI_STORAGE_KEYS`.
- Unit tests: `studioState.test.ts` (format activation, lazy creation, workspace preservation, standard switching validation, camera preset memory, quality) and `config/__tests__/studio.test.ts`.

### 3.3 Three.js scene (`src/features/studio/scene/`, the only place Three/R3F are imported)

- `pitchGeometry3d.ts` — converts the domain `PitchPlan` into merged `BufferGeometry`:
  - banded turf surface geometry (`createBandedSurfaceGeometry`) with alternating mowing stripes sized per format;
  - ribbon geometry for line markings (`createRibbonGeometry`) built from the plan polylines/arcs in metres, slightly raised to avoid z-fighting; thin surfaces merged per material to keep draw calls low;
  - apron/run-off geometry (`createApronGeometry`);
  - 3D goal frames (`createGoalFrameGeometry`) + nets (`createGoalNetGeometry`, `createNetTexture` canvas grid) + corner flag poles and cloth (only when plan/outdoor format provides flags).
- `scenePalette.ts` — per-format environment palette: 11-a-side deep striped green grass with outdoor sky/fog, 7-a-side brighter mini-soccer grass, futsal indoor timber court with teal apron, darker hall background and no flags. Pure data + helpers; unit tested.
- `Pitch.tsx` — renders pitch surface, lines, run-off and ground plane from the plan geometry/palette, receives shadows in high quality.
- `Goals.tsx`, `CornerFlags.tsx` — render goal frames/nets and corner flags from plan geometry.
- `PitchScene.tsx` — scene composition: palette-driven background/fog/lights (hemisphere, ambient, key directional light with shadows in high quality), `Pitch`, `Goals`, `CornerFlags`, `CameraRig`, `SceneMetrics`; exposes camera telemetry. Tone-mapping exposure is set via external helper, not ref mutation during render.
- `CameraRig.tsx` — R3F camera controller wrapping Drei `OrbitControls`: apply preset pose with eased transition (skipped under `prefers-reduced-motion`), constrained rotate/zoom/pan, custom-drag detection → `custom` state, reset via nonce, telemetry callback (position + state), cleanup of animation frames, fixed aspect re-fit on canvas resize.
- `SceneMetrics.tsx` / `sceneTelemetry.ts` — samples real renderer metrics (draw calls, triangles, FPS) without forcing per-frame React renders; reports upward to the inspector (refs updated in effects to satisfy lint).
- `webgl.ts` — `detectWebGLSupport` tries `webgl2`/`webgl`/`experimental-webgl` with a probe canvas; returns `{ supported, reason }`.
- `SceneErrorBoundary.tsx` — scene-local error boundary with retry action.
- `StudioCanvas.tsx` — **lazy-loaded default export** (dynamic `import()` from `StudioViewport`), wraps R3F `<Canvas>`:
  - WebGL capability check before mounting the canvas: unsupported → `[data-webgl-fallback]` alert panel ("3D viewport unavailable", cause and remedy) and no `<canvas>` in DOM; surrounding studio controls remain usable (`data-webgl="unavailable"`).
  - capture-phase `webglcontextlost` / `webglcontextrestored` listeners on the wrapper: loss shows `[data-context-lost]` overlay ("Graphics context lost — reload the 3D view", workspace untouched) and unmounts the canvas; **Reload 3D view** increments remount key to recreate the scene; `data-webgl="supported"` retained.
  - High fidelity: `dpr={[1, 2]}`, shadows on via `shadows="percentage"` (maps to `THREE.PCFShadowMap`; R3F boolean/`soft` modes still request the removed `PCFSoftShadowMap` in three r187); Performance: `dpr={1}`, shadows off.
  - `gl`: antialias, high-performance preference, `alpha: false`, `stencil: false`; `ACESFilmicToneMapping` at exposure 1.05.
  - Exposes telemetry data attributes on `[data-studio-viewport]` (`data-format`, `data-camera-state`, `data-camera-preset`, `data-camera-position`, `data-quality`, `data-webgl`) for diagnostics/tests.
- `scene/__tests__/pitchGeometry3d.test.ts` (19 tests), `scenePalette.test.ts`, `cameraPoses.test.ts`, `webgl.test.ts` cover geometry output, palettes, framing math and probe handling.

### 3.4 Studio UI (`src/features/studio/`)

- `StudioPage.tsx` — live `/studio` page: header (title + live badges), format selector, main grid with viewport card and inspector aside, plus the `#formats` reference section reused from Phase 1 (deep link from Build menu).
- `StudioHeader.tsx` — title, status badges derived from real active pitch configuration: pitch standard (`Official` / `Training`), venue (`Outdoor grass` for 11-a-side/7-a-side, `Indoor court` for futsal), plus live session context.
- `FormatSelector.tsx` — segmented three-button format control (`data-format-selector`, buttons `data-format="11-a-side|7-a-side|5-a-side"`, `aria-pressed`) wired to `setActiveFormat`.
- `StudioViewport.tsx` — viewport card with heading (`Live pitch · 11-a-side` / `7-a-side` / `Futsal (5-a-side)`), dimension badge (`105 × 68 m`, `54.86 × 36.58 m`, `40 × 20 m`), spec badge (`Official spec` / `Training spec`), camera preset buttons group (`aria-label="Camera presets"` with Broadcast / Tactical / Low touchline / End-to-end), **Reset view** button, and the lazy `StudioCanvas` inside a fixed-height responsive container (`clamp(320px, 52vh, 540px)`); Suspense fallback while the 3D chunk loads.
- `StudioInspector.tsx` — live workspace inspector:
  - pitches validation status ("Validated" / "Validated training configuration"), governing-body reference (IFAB Law 1 / FA Mini Soccer / FIFA Futsal Law 1), real dimension + line width readout, session name;
  - Official/Training pitch-standard toggle (`aria-pressed`); High fidelity/Performance display-quality toggle with real descriptions and persisted pref;
  - created-format workspaces list (`aria-label="Created format workspaces"`) with "new" badges for formats not yet visited;
  - live render diagnostics readout (draw calls, triangles, FPS) from `SceneMetrics` — populated only from the real renderer, honest "collecting…" state before first sample;
  - honest future-phase rows: squads `Unassigned · Phase 3`, tactical tools planned Phase 4, in-memory note (data persists from Phase 5).
  - Subscribes to stable `state.session.workspaces` and derives created formats during render (no unstable selector snapshots).
- `PlannedModulePage.tsx` no longer hosts studio content; `/studio` is a live route in `AppRoutes.tsx`.
- Config/version updates: `BRAND` → 0.3.0 / Phase 2 / "3D Multi-Format Pitch Engine"; `roadmap.ts` P2 `current` ("Live now · Phase 2"), P3–P8 `planned`; `modules.ts` `studio` → `live`, dashboard + studio live; dashboard/roadmap copy and tests updated (`modules.test.ts`, `roadmap.test.ts`, `buildSummary.test.ts`).
- **About build dialog:** version `v0.3.0 · Phase 2`, lists live 3D Tactical Studio, Phases 0–2 live, Next: Phase 3; copyable summary updated; privacy text now states workspaces live in memory until Phase 5 and only the display-quality preference is stored locally.
- **Sidebar collapsed tooltips:** live studio tooltip reads "Tactical Studio" (no planned suffix); planned modules keep `(Planned · Phase X)` suffix.

---

## 4. Known Bugs

**None known in the implemented Phase 0–2 scope.** All automated checks, unit tests and both browser smoke runs pass as of the verification below. Non-fatal upstream warnings are listed under limitations.

---

## 5. Known Limitations & Risks (Current)

- **No version control:** `git` is unavailable; no `.git` exists. Initialise version control manually.
- **Studio workspaces are in-memory only:** reloading `/studio` resets to a fresh session (11-a-side, Official, Broadcast, empty teams). Only non-critical UI preferences are stored: `tg:ui:sidebar-collapsed` and `tg:ui:studio-quality`. Session/squad/formation persistence arrives in **Phase 5**.
- **Training standard uses reference dimensions today:** switching Official → Training creates and validates a real `training` pitch configuration (format's marking family, training bounds) but there is no pitch-dimensions editor yet, so training pitches currently keep their format's reference length/width. Configurable training dimensions/markings (domain support already tested) need an editor UI in a later editing phase; the inspector says "same markings and reference dimensions until custom dimensions are editable".
- **No players, squads or drawings yet:** teams are honest empty defaults ("Unassigned"); the inspector labels players/squads as Phase 3 and tactical tools as Phase 4. No fake lineups or placeholders.
- **Futsal/7-a-side spec reference variance:** 7-a-side uses FA mini-soccer 60 × 40 yd converted (54.86 × 36.58 m); published small-sided guidance varies slightly on box depth/width and optional "D" — documented in `pitchFormats.ts`. Futsal uses FIFA international 40 × 20 m with 6 m arc radius and 3.16 m join.
- **Renderer performance on software GL:** headless Chrome runs WebGL through SwiftShader; interactive FPS in automated headless runs is low (~6–8) while geometry/draw-call metrics are real and small (≈ 9–10 draw calls, ≈ 800–1,800 triangles per format). Hardware GPU performance on the Quadro P2000 is expected to be far higher but was not benchmarked via automated tooling.
- **3D bundle size:** `StudioCanvas` lazy chunk is ~956 kB minified (gzip ≈ 253 kB) because Three.js/R3F/Drei are bundled there; Vite emits the expected >500 kB chunk warning. The main entry remains ~376 kB (gzip ≈ 116 kB). Further splitting/font subsetting is planned for the Phase 8 performance pass.
- **Upstream Three/R3F deprecation warning:** Three.js r187 logs `THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.` from R3F's internal clock. Non-fatal; no console errors. Shadow handling avoids the removed `PCFSoftShadowMap` warning by using `'percentage'`.
- **Low touchline camera preset** intentionally sits low; a large portion of the frame is sky/stand background as a coach-side view, and zoom-out may reveal the ground plane edge — acceptable for the preset, revisit if it reads poorly in later editing phases.
- **WebGL required for the 3D viewport:** without WebGL the studio shows an explanatory alert instead of a canvas; format/standard/preset/quality controls still update store state but the pitch cannot be drawn. Context loss is handled by overlay + manual reload (no automatic restore attempted).
- **Browser coverage:** automated smoke uses local headless Chrome via playwright-core only; Firefox/Safari and real touch devices untested. OrbitControls has `touch-action: none` styling for touch, not exercised in automated tests.
- **Routing deployment:** SPA history fallback required in production hosts (documented in `docs/ARCHITECTURE.md`).
- **Clipboard:** build-summary copy uses async Clipboard API with legacy fallback; restricted browsers may show error toast.
- **Documentation not served over HTTP:** docs live in the repo; in-app links target real routes/hash sections.
- **Fonts include extra subsets:** 10 font files; subsetting planned for Phase 8.
- **Windows environment:** PowerShell execution policy blocks `npm.ps1`; use `cmd /c "npm ..."`.
- **Future modules:** Supabase and AI API are not installed/configured; no analysis, stats or simulation data exists or is displayed. Planned routes remain clearly labelled.

---

## 6. Test Results (Phase 2)

**Date:** 2026-12-18
**Environment:** Windows, Node v22.20.0, npm 10.9.3, Chrome (local), project `C:\Users\hp\tactical-genius`.

### Commands used

```powershell
cd C:\Users\hp\tactical-genius
cmd /c "npm run check"        # typecheck → lint → unit tests → production build

# Browser smoke (dev server in another terminal)
cmd /c "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"
cmd /c "npm run smoke"

# Browser smoke (production preview in another terminal)
cmd /c "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort"
cmd /c "set SMOKE_URL=http://127.0.0.1:4173/&& npm run smoke"
```

### Phase 2 historical results

| Check | Result | Details |
| --- | --- | --- |
| TypeScript (`npm run typecheck`) | **Pass** | `tsc -b`, 0 errors (strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `erasableSyntaxOnly`) |
| Lint (`npm run lint`) | **Pass** | Oxlint, 0 warnings / 0 errors |
| Unit tests (`npm run test`) | **Pass** | **16 test files, 133 / 133 tests** passed (Phase 2 added 7 files / 68 tests: domain plan geometry, camera poses, 3D geometry builders, scene palette, WebGL probe, studio state/store, studio config) |
| Production build (`npm run build`) | **Pass** | Vite 8.4.4; `dist/index.html` 0.73 kB; main JS **376.18 kB** (gzip 115.85 kB); CSS **55.76 kB** (gzip 15.05 kB); lazy `StudioCanvas` chunk **955.57 kB** (gzip 253.41 kB, expected chunk-size warning); 10 local font files |
| Browser smoke — dev (`npm run smoke`, `:5173`) | **Pass** | **1,340 checks**, 4 viewports (1440×1000, 1024×768, 768×1024, 390×844) + WebGL-disabled fallback per viewport |
| Browser smoke — production preview (`:4173`) | **Pass** | **1,340 checks**, same 4 viewports + fallback contexts; SPA direct loads pass |
| Visual review | **Pass** | Screenshots reviewed (`test-results/phase2-*.png`): dashboard, studio 11-a-side / 7-a-side / futsal, tactical preset, reset, context-loss overlay, WebGL fallback, About dialog, 404 and mobile/tablet studio layouts |
| Servers stopped | **Pass** | Dev (5173) and preview (4173) processes terminated after verification |

**New Phase 2 smoke coverage** (`scripts/smoke.mjs`, updated from Phase 1):
- live `/studio` load: title, no planned labels, sidebar active link, header badges, data attributes, created-format badges, live render diagnostics populated; `#formats` deep link on fresh load and via Build menu.
- camera: Broadcast / Tactical / Low touchline / End-to-end preset clicks change pose + `aria-pressed` and stay in `preset` state; orbit drag → `custom` state and moved position; wheel zoom; right-drag pan; Reset view returns to Broadcast pose and `preset` state.
- format switching & workspace preservation: canvas element reused (marker survives via same DOM node) across format switches; per-format venue/dimensions/reference/diagnostics; 11-a-side Training toggle updates header/viewport badges and persists on round-trip; per-format camera preset memory restored after round-trips; all three workspaces marked created.
- quality toggle: Performance sets `data-quality="performance"`, buffer capped at 1× DPR, descriptions and `localStorage['tg:ui:studio-quality']` updated; High fidelity restores `[1, 2]`.
- viewport resize: container/canvas resize, drawing buffer matches CSS size, camera refits to new aspect, layout returns cleanly after restore, no overflow.
- context loss: synthetic `webglcontextlost` shows overlay, removes canvas; "Reload 3D view" restores canvas, format and pitch standard.
- WebGL-disabled fallback (fresh browser context overriding `getContext` for WebGL): empty-state alert, no canvas, surrounding format/standard/preset controls still functional, zero console errors, no overflow.
- plus updated Phase 1 regressions: dashboard, format explorer tabs (mouse + keyboard), roadmap filters (P2 current/P1–P0 complete), skip link, planned sibling navigation, browser back/forward, sidebar collapse persistence/tooltip, mobile drawer, Build menu, About dialog (`v0.3.0 · Phase 2`, clipboard summary), 404, 8 remaining planned routes.

### Issues found and fixed during Phase 2 verification

1. **Zustand selector infinite render loop (real runtime bug):** `StudioInspector` used `useStudioStore(selectCreatedFormats)`; the selector returned a fresh array on every snapshot, triggering React 19's "getSnapshot should be cached" loop and sending the page to the top-level ErrorBoundary. Fixed by subscribing to the stable `state.session.workspaces` object and deriving created formats locally; `selectCreatedFormats` stays as a pure helper for tests/non-hook use.
2. **Lint / React 19 ref rules:** `CameraRig` and `SceneMetrics` wrote refs during render and `PitchScene` mutated tone-mapping exposure via a ref; moved ref updates into effects, applied exposure via `gl.toneMappingExposure` / `onCreated`.
3. **Removed shadow-map warning:** R3F boolean/soft shadows requested `PCFSoftShadowMap`, removed in three r187, logging warnings; high quality now uses `shadows="percentage"` (→ `PCFShadowMap`).
4. **Smoke selector case sensitivity:** CSS `uppercase` made Playwright `innerText` return uppercase headings/badges; assertions normalized to lowercase rather than changing semantic UI text.
5. **Workspace memory test seeding:** smoke initially expected Tactical preset remembered after round-trip without ever selecting it for 11-a-side; now explicitly selects Tactical before switching and verifies restoration.
6. **Fresh-load deep-link test:** in-page navigation to `/studio#formats` only scrolled the existing session; test now navigates away first and asserts fresh state resets to a single created 11-a-side Official/Broadcast workspace.
7. **Mobile pixel rounding:** drawing-buffer vs client-size checks allow ±1 px rounding; verified Performance mode caps at 1× using a dedicated probe at DPR 1 (348×438 buffer vs 348×439 client height).
8. **About dialog honesty copy:** old text claimed "Nothing is stored"; updated to state domain data is in-memory until Phase 5 and only the display-quality preference is stored locally.

---

## 7. Historical Phase 3 Task List (completed)

Proceeding under the owner's authorisation to complete Phases 3–8 autonomously, with the same quality gate after each phase.

Planned scope (see [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md#phase-3--players-squads--formations)):

1. Domain/store work for squads, players, formations, lineups and bench/captain, with pure actions/selectors and tests.
2. 3D player tokens on the existing pitch scene with team colours, selection/hover states, captain marker and legible labels (`number` / `name` / `name-and-number`) across all three formats.
3. Pointer selection + drag on pitch plane using raycast → domain coordinates, clamped; camera controls disabled during drag; lineup positions persisted in workspace state (in-memory until Phase 5).
4. Player profile editor (name, shirt number validation/duplicate handling, positions, role, team, optional photo data URL, optional attributes) and squad management UI (create/rename/duplicate/delete, roster, kit colours).
5. Formation engine: 16 11-a-side presets, 7-a-side and futsal presets, apply to home/away, formation preview, custom formation CRUD with validation.
6. Format switching builds lineups for new workspaces from linked squads/default formations while preserving previous workspaces; guided insufficient-squad states.
7. Unit + browser interaction tests, screenshots, docs/progress update, honest report; then Phase 4.

---

## 8. Phase Gate

Phase 4 is complete and verified against every gate item. Phase 5 is implemented in part and undergoing verification; it must pass its full gate before Phase 6 begins. The standing authorization through Phase 8 remains in effect.
