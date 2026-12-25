# Tactical Genius

> **v1.0.0 — identity landing, legal pages, installable PWA and analytics.** The brand-first landing page, bilingual `/privacy` and `/terms` pages, installable PWA with link capturing and the optional Google Analytics 4 helper land alongside the Phase 8 Coach Workspace (optional Supabase auth, RLS, local recovery). Live cloud deployment and cross-user policy verification still require operator credentials. See [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) and [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

**AI-Powered Football Intelligence Platform** — a professional tactical workspace for coaches, tactical analysts, and performance departments.

The repository contains the domain foundation, routed application shell, accessible UI primitives, dashboard, live 3D Tactical Studio for three formats, squad/player management, formation editing, tactical drawings, local persistence, deterministic simulation, grounded analysis and an optional local-first cloud workspace.

---

## Product Vision

Tactical Genius will bring the following into one premium desktop-first workspace:

1. A professional 3D Tactical Studio.
2. A multi-format football pitch system (11-a-side, 7-a-side, futsal).
3. Formation and squad management.
4. Tactical drawing and movement tools.
5. A rule-based match simulation engine.
6. A grounded AI Tactical Analyst.
7. Performance analysis from real imported data.
8. A tactical library.
9. A coach workspace with collaboration.

Future modules remain clearly labelled **Planned** until they are genuinely functional. No fabricated AI insights, match statistics, or performance data will be shown.

---

## What Exists Today (Phases 0–8)

**Phase 4 (verified):** Select, pass, movement, running path, defensive line, pressing zone, tactical area, freehand and note tools; pitch selection and drawing style/caption editing; confirmed clear and delete; player/team instruction forms; bounded grouped undo/redo and keyboard shortcuts. Run `npm run smoke:phase4` for the new browser workflows alongside `npm run smoke` for regression coverage.

- **Squads & Players** (`/squads`): create/edit/duplicate/delete squads; kit colours, notes and format scope; player profiles, unique shirt numbers, main/secondary positions, roles, optional coach-entered attributes and photos; roster transfers and deletion with linked-lineup consequences.
- **Formations** (`/formations`): 26 protected presets (16 eleven-a-side, five seven-a-side, five futsal), previews and custom create/duplicate/edit/rename/delete. Slot coordinates can be edited numerically or by dragging on the preview.
- **Studio lineups**: assign Home/Away squads, apply formations, position-fit auto-pick, short-squad guidance, bench swaps, captaincy and token selection/dragging. Number/name/both label modes and independent per-format lineup snapshots preserve edits during format switches. These edits currently last for the page session only.

- **Live 3D Tactical Studio** (`/studio`) — a lazy-loaded React Three Fiber scene driven by the real pitch domain data:
  - three genuinely distinct environments: striped **11-a-side** grass, a brighter/lighter **7-a-side** mini-soccer pitch, and an indoor timber **futsal** court with teal apron;
  - all markings generated from the official/training pitch specifications in metres (boundary, halfway line, centre circle, penalty/goal areas, penalty spots and arcs, futsal quarter-circle penalty areas, second penalty marks, flank marks and substitution zones), 3D goal frames with nets, corner flags on outdoor formats only, and run-off surrounds;
  - merged band, ribbon, box, cylinder and net geometries (≈ 9–10 draw calls and ≈ 800–1,100 triangles per frame) with per-format palettes, fog, hemisphere/ambient/directional lighting, ACES tone mapping and optional PCF shadows;
  - constrained `OrbitControls` (rotate, zoom, pinch/scroll, right-drag pan) with four animated camera presets — **Broadcast**, **Tactical**, **Low touchline**, **End-to-end** — and **Reset view**, respecting `prefers-reduced-motion`;
  - format selector wired to a Zustand workspace store: per-format workspaces are created lazily, previous workspaces (including pitch standard and camera preset) are preserved on format round-trips, and the canvas/WebGL context is reused without remounting;
  - **Official / Training** pitch standard toggle and header/viewport badges derived from the real validated configuration, plus a **High fidelity / Performance** render-quality toggle (the only stored preference: `tg:ui:studio-quality` in `localStorage`);
  - live **render diagnostics** sampled from the renderer (draw calls, triangles, FPS) and local save status;
  - honest failure handling: WebGL capability check before mounting the canvas with an explanatory fallback panel, a scene error boundary, and a `webglcontextlost` overlay with **Reload 3D view** recovery;
  - the lower `#formats` reference section remains available on `/studio` for the Build-menu deep link.
- **Application shell** — routed React app (`react-router-dom` 7) with skip link, collapsible desktop sidebar (preference remembered locally), mobile drawer, top bar with breadcrumb and Build menu, About-build dialog with copyable summary, footer, route titles, scroll/hash handling and focus management.
- **Identity landing, legal pages & installable PWA (v1.0.0)** — a brand-first bilingual landing page at `/` for anonymous browser visitors, with smart bypass for signed-in users, installed (`standalone`) windows, deep/invite links and the legal routes. Standalone AR/EN `/privacy` and `/terms` pages include a Last Updated badge, collapsible/sticky Quick Jump table of contents, numbered sections and subtle anchor links. The PWA ships `manifest.webmanifest`, 192/512/maskable + Apple touch icons, a build-versioned service worker (network-first HTML, static-assets-only caching, never `/api/*`, Supabase or analytics), a localized Update Available prompt, and link capturing (`launch_handler` + `handle_links`) wired to an in-app Navigation API deep-link bridge. Optional GA4 uses a typed helper with manual SPA page views and allowlisted custom events. Social/contact URLs live in `src/config/socialLinks.ts`; empty entries stay hidden.
- **Clean open 3D venue** — the dark stadium bowl, stand tiers, perimeter walls, seat blocks, advertising boards and futsal roof trusses were removed so every format (11v11, 7v7, 5v5 Futsal) shows the clean pitch, apron, goals, ball and tokens. Floodlight masts, the horizon fog and distant bokeh/glow atmosphere remain unchanged.
- **Reusable UI primitives** (`src/components/ui/`) — Button, IconButton, Badge, Card, SectionHeader, PageHeader, Tabs, Dialog, Sheet, DropdownMenu, TextField, Select, EmptyState, Tooltip, Toast system, plus a shared focus-trap hook.
- **Dashboard** (`/` for signed-in / installed users; anonymous browser visitors see the landing page) — working actions, format specifications for 11-a-side / 7-a-side / Futsal, recent local sessions and domain toolkit counts.
- **Local projects** — `/sessions` manages sessions and JSON imports; `/library` manages shared squads and custom formations. Changes autosave in IndexedDB. Save errors retain work in memory and offer JSON export; corrupt data also offers raw backup. PNG export captures the Studio view and projected labels.
- **Match Simulator** (`/simulator`) — deterministic metre-based rehearsal, saved and importable scenario snapshots, playback controls, derived event/movement results and equal-duration comparisons. Inputs are saved in a separate local IndexedDB database. Every result is labelled simulated.
- **AI Tactical Analyst** (`/analyst`) computes spatial facts from active workspace data and validates evidence-linked server responses. Provider configuration remains server-side.
- **Coach Workspace** (`/workspace`) keeps Supabase as the account source of truth with IndexedDB as an offline cache: automatic personal-workspace sync, team workspaces with member invites, owner/admin controls and HTML coaching report export.
- **Recovery** — designed 404 page with existing-route links and branded error boundaries with reference codes and retry actions.
- **Framework-free domain layer** (`src/domain/`) — sessions, squads, players, formations, tactics, drawings, instructions, pitch models and the pure metre-space `pitchGeometry` plan builders as plain, serialisable TypeScript/JSON.
- **Three distinct pitch specifications** — official and training configurations for 11-a-side, 7-a-side, and futsal, with validation for dimensions, marking geometry, and format identity.
- **Coordinate system** — normalised pitch space, team-relative formation space, metre conversion, world-space mapping and home/away mirroring helpers.
- **Design foundation** — deep charcoal/turf-green design tokens, local Manrope + JetBrains Mono fonts, overlay motion with reduced-motion support, and custom brand mark/favicon.
- **Verification** — strict TypeScript, Oxlint, 197 Vitest unit tests (22 files), production build and 1,624 browser checks in each of development and production preview pass for v0.4.0. Coverage includes real squad/player/formation forms, lineup interactions, camera regression, WebGL fallback and context-loss recovery across four viewports.
- **Documentation** — architecture, data models, design system, implementation plan, and progress tracking.

### Routes

| Path | Module | Status |
| --- | --- | --- |
| `/` | Identity landing page (anonymous browser) or Dashboard (signed-in, standalone, deep links) | **Live** |
| `/studio` | Tactical Studio (live 3D studio + `#formats` reference section) | **Live** |
| `/sessions` | Sessions | **Live — Phase 5 complete** |
| `/squads` | Squads & Players | **Live — Phase 3 complete** |
| `/formations` | Formations | **Live — Phase 3 complete** |
| `/library` | Tactical Library | **Live — Phase 5 complete** |
| `/simulator` | Match Simulator | **Live — Phase 6 complete** |
| `/analyst` | AI Tactical Analyst | **Live — Phase 7 complete** |
| `/performance` | Performance Analysis | **Live — saved runs and coach-entered data** |
| `/performance-analysis` | Performance Analysis alias | **Live** |
| `/workspace` | Coach Workspace | **Live — Phase 8 verification in progress** |
| `/privacy` | Privacy Policy | **Live** |
| `/terms` | Terms of Service | **Live** |
| any other path | Not found (404) | Live |

> **Hosting note:** routing uses HTML5 history. Production hosts must rewrite unknown paths to `index.html` (SPA fallback); Vite's dev server and `vite preview` already do this.

---

## Tech Stack

| Area | Technology | Version | Status |
| --- | --- | --- | --- |
| UI | React + React DOM | 19.3 | Installed and active |
| Routing | react-router-dom | 7.18 | Installed and active (Phase 1) |
| Language | TypeScript | 7.0 | Installed and active |
| Build | Vite | 8.4 | Installed and active |
| 3D | Three.js | 0.187 | Installed and active (Phase 2, lazy studio chunk) |
| 3D React | @react-three/fiber | 9.8 | Installed and active (Phase 2) |
| 3D helpers | @react-three/drei | 10.7 | Installed and active (Phase 2 — `OrbitControls`) |
| State | Zustand | 5.1 | Installed and active (Phase 2 — studio workspace store) |
| Styling | Tailwind CSS + `@tailwindcss/vite` | 4.3 | Installed and active |
| Icons | lucide-react | 1.94 | Installed and active |
| Fonts | Fontsource Variable (Manrope, JetBrains Mono) | 5.x | Installed and active |
| Unit tests | Vitest | 5.1 | Active (Node, no DOM) |
| Lint | Oxlint | 1.97 | Active |
| Browser smoke | playwright-core + local Chrome/Edge | 1.66 | Active |
| Auth / DB | Supabase-compatible REST | Optional | **Phase 8 adapter and RLS migration; live project setup required** |
| AI analysis API | Server-side provider endpoint | Optional | **Phase 7 contract and validation; live endpoint setup required** |

No Supabase or AI SDK is required; both integrations use typed HTTP contracts. Configure cloud credentials only in deployment settings. See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) and [docs/ANALYSIS_API.md](./docs/ANALYSIS_API.md).

---

## Getting Started

Verified environment: **Windows, Node v22.20.0, npm 10.9.3, Chrome**. Vite 8 requires Node `^20.19.0 || >=22.12.0`.

```powershell
cd C:\Users\hp\tactical-genius
npm install
npm run dev
```

Open http://127.0.0.1:5173/ and choose **Open Tactical Studio**.

> On this Windows machine PowerShell blocks `npm.ps1` because of the execution policy. Use `cmd /c "npm run dev"` (or `npm.cmd run dev`) if you see that error.

> The 3D studio needs WebGL (hardware acceleration enabled in the browser). Without WebGL the studio shows an explanatory fallback panel and the rest of the page stays usable.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Type-check and build for production (`dist/`). |
| `npm run typecheck` | Strict TypeScript project check (`tsc -b`). |
| `npm run lint` | Oxlint across the repository. |
| `npm run test` | Run Vitest once. |
| `npm run test:watch` | Run Vitest in watch mode. |
| `npm run check` | Typecheck → lint → unit tests → production build. |
| `npm run smoke:phase7` | Grounded analysis payload and response workflow across four viewports. |
| `npm run smoke:phase8` | Local-first workspace, export and offline workflow across four viewports. |
| `npm run preview` | Serve the production build locally (default port 4173). |
| `npm run smoke` | Browser smoke test against a running dev/preview server; writes screenshots to `test-results/`. |

Browser smoke test:

```powershell
# Terminal 1
cmd /c "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"

# Terminal 2
cmd /c "npm run smoke"
# or against a preview server:
# cmd /c "set SMOKE_URL=http://127.0.0.1:4173/&& npm run smoke"
```

`scripts/smoke.mjs` looks for a locally installed Chrome/Edge (`CHROME_PATH` can override the path), does not download a browser, and checks the dashboard, live 3D studio (format switching, camera presets, orbit/zoom/pan, reset, quality toggle, resize, reference deep link, context-loss overlay and recovery), WebGL-disabled fallback (separate context), planned routes, 404, error-free console, keyboard interactions, overlays and layout at 1440×1000, 1024×768, 768×1024 and 390×844.

---

## Project Structure

```text
tactical-genius/
├─ docs/
│  ├─ ARCHITECTURE.md          # System design, routing/shell, 3D scene, state, decisions, risks
│  ├─ DATA_MODELS.md           # Entity reference, invariants, example JSON
│  ├─ DESIGN_SYSTEM.md         # Colour, typography, spacing, motion, implemented primitives
│  └─ IMPLEMENTATION_PLAN.md   # Phase-by-phase plan, acceptance criteria, estimates
├─ public/
│  └─ favicon.svg
├─ scripts/
│  └─ smoke.mjs                # Playwright-core responsive browser smoke test (1,340 checks)
├─ src/
│  ├─ app/
│  │  ├─ App.tsx               # ErrorBoundary → BrowserRouter → ToastProvider → AppRoutes
│  │  ├─ AppRoutes.tsx         # Dashboard, live Studio, eight planned module routes, 404
│  │  ├─ ErrorBoundary.tsx     # Branded recovery screen with TG-… reference
│  │  ├─ shell/                # AppShell, Sidebar, MobileNav, Topbar, AboutBuildDialog…
│  │  └─ pages/NotFoundPage.tsx
│  ├─ components/
│  │  ├─ brand/BrandMark.tsx
│  │  ├─ pitch/FormatBlueprintPreview.tsx
│  │  └─ ui/                   # Button, IconButton, Badge, Card, SectionHeader, PageHeader,
│  │                           # Tabs, Dialog, Sheet, DropdownMenu, TextField, Select,
│  │                           # EmptyState, Tooltip, toast/, buttonStyles.ts
│  ├─ config/
│  │  ├─ brand.ts              # Brand, version (0.6.0), current phase metadata
│  │  ├─ modules.ts            # Navigation + planned-module content (single source of truth)
│  │  ├─ roadmap.ts            # Nine-phase roadmap + pure filter helper
│  │  ├─ studio.ts             # Camera presets, display quality, pitch-standard options
│  │  └─ __tests__/
│  ├─ features/
│  │  ├─ dashboard/            # DashboardPage, DashboardHero, SessionLibraryCard…
│  │  ├─ formats/              # FormatSpecExplorer (live domain-driven spec tabs)
│  │  ├─ studio/               # StudioPage, StudioHeader, FormatSelector, StudioViewport,
│  │  │  │                     # StudioInspector
│  │  │  └─ scene/             # StudioCanvas (lazy), PitchScene, Pitch, Goals, CornerFlags,
│  │  │                        # CameraRig, SceneMetrics, SceneErrorBoundary,
│  │  │                        # pitchGeometry3d.ts, cameraPoses.ts, scenePalette.ts, webgl.ts
│  │  └─ planned/              # PlannedModulePage
│  ├─ hooks/                   # useFocusTrap, useDocumentTitle
│  ├─ domain/                  # Framework-free TypeScript domain layer + pitchGeometry.ts
│  ├─ store/                   # studioState.ts (pure transitions), studioStore.ts (Zustand)
│  ├─ lib/                     # cn, format, clipboard, id + __tests__/
│  ├─ index.css                # Tailwind v4 theme tokens, base styles, motion utilities
│  └─ main.tsx
├─ DEVELOPMENT_PROGRESS.md     # Living status log, updated after every phase
├─ index.html
├─ package.json
├─ vite.config.ts
└─ tsconfig*.json
```

Phase 3 adds `src/features/squads/`, `src/features/formations/`, scene token/label/drag files, `domain/formationPresets.ts`, `domain/lineup.ts`, and pure library transitions in `src/store/`. Browser workflows live in `scripts/smoke-phase3.mjs`, called by the existing smoke runner.

Phase 5 adds `features/sessions/`, `features/library/`, `services/persistence/`, `services/export/` and `store/projectStore.ts`. Run `npm run smoke:phase5` for reload/CRUD/export checks and real IndexedDB fault tests. Browser data is local to this origin and profile; export JSON for portable backups. No demo squads or players are seeded. Camera state and undo history remain transient.

Planned feature folders: `simulator/` (Phase 6), `analysis/` (Phase 7–8) and `workspace/` (Phase 8).

---

## Documentation

- [Architecture & technical decisions](./docs/ARCHITECTURE.md)
- [Data models & invariants](./docs/DATA_MODELS.md)
- [Design system](./docs/DESIGN_SYSTEM.md)
- [Phased implementation plan & estimates](./docs/IMPLEMENTATION_PLAN.md)
- [Development progress & test results](./DEVELOPMENT_PROGRESS.md)

---

## Development Rules

- One phase at a time: each phase is completed, verified against its quality gate and documented before the next begins. The owner has authorized autonomous sequential delivery through Phases 3–8 under the same gates.
- Never omit a required feature silently or replace it with a fake placeholder.
- Future modules stay labelled **Planned** until functional.
- Pure domain logic stays independent of React/Three.js.
- Three.js/R3F imports stay inside `src/features/studio/scene/`.
- Every phase ends with typecheck, lint, unit tests, production build, browser verification, documentation updates, and a completion report.

© 2026 Tactical Genius — Phase 8 build v0.9.0.
