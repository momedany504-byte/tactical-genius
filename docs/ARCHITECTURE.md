# Tactical Genius — Architecture

**Document status:** Phases 3 and 4 verified; Phase 5 implemented with verification in progress (2026-12-18, v0.6.0). Earlier phase sections retain their historical context.
**Audience:** maintainers, reviewers, future phase implementers

**Phase 5 addendum:** `services/persistence/` defines the versioned project envelope, recursive runtime validation, explicit migration dispatch and `PersistenceAdapter`. `IndexedDbAdapter` commits sessions, squads, formations and metadata in one transaction. A monotonically increasing revision protects against stale-tab writes; synchronous write exceptions abort the whole transaction, including already queued writes. Records remain plain JSON. No database wrapper dependency was added.

`projectStore.ts` coordinates hydration, a single serialized writer and 700 ms debounced autosave. Edits made while saving trigger a subsequent save. Editor history is excluded from persisted data; session switches clear history and transient selections. Shared squad/formation edits reconcile references in all local sessions. `PersistenceBoundary` gates editing until hydration finishes and warns on unload while unsaved. Missing or invalid storage switches to memory mode with export available; corrupt records are retained for raw backup and never overwritten automatically. Quota failures permit manual retry; revision conflicts retain work for export before reload.

Sessions and Tactical Library are live routes. JSON replacement validates the entire input before confirmation and preserves exact IDs on import. PNG export requests a synchronous scene render, immediately copies WebGL pixels, composites visible projected text labels and adds a session/format footer. It captures the current view and uses no permanent `preserveDrawingBuffer`. PNG text chips approximate the DOM styling; camera state and history are intentionally transient. Local data has no cloud backup; users can export projects. New browser scripts cover reload round-trips and real IndexedDB failure scenarios.

**Phase 4 addendum:** `domain/drawing.ts` validates committed drawing shapes and styles; `drawingGeometry.ts` owns framework-free distance, polygon hit-test, simplification and arrowhead helpers. `store/editorActions.ts` applies drawing and instruction commands to the existing workspace model. The Zustand commit boundary calls `editorHistory.ts` to retain up to 80 immutable document snapshots. A snapshot includes session, squads and custom formations, so undo cannot reintroduce a lineup referencing an absent library item. Transient UI state is excluded; token gestures explicitly begin, finish or cancel a history group. Format activation is a recorded document change.

The scene directory owns ground-plane pointer projection, camera isolation, ribbon/dash/arrow geometry, curved running paths and polygon triangulation. Drawing previews are local to a component keyed by tool and format, so changing either disposes a draft. Committed data stays plain JSON in `SessionWorkspace.drawings`; meshes and buffers are disposed on replacement. The editor toolbar, drawing inspector, note dialog, keyboard hook and instruction panels live in `features/studio/editor/`. Instructions apply explicitly for one-step undo. No new dependencies or persistence layer were introduced.

**Phase 3 implementation addendum (v0.4.0; verified):** `/squads` and `/formations` are live alongside Dashboard and Studio; six routes remain planned. Phase 3 adds `domain/formationPresets.ts` and `domain/lineup.ts`; `store/squadLibraryState.ts`, `lineupLibraryState.ts` and `studioTeamSetup.ts` hold pure transitions/builders wrapped by the existing Zustand store. Squad and formation libraries, selected slot and active team side extend that store without changing its architecture.

Lineups copy formation slots into independent snapshots. Dragging changes only the workspace lineup. Editing a custom formation updates its library definition and linked display name, preserving existing lineup coordinates; applying it explicitly rebuilds the lineup. Deleting a custom formation resets linked teams to the format default and re-picks suitable players. Squad/player deletion and moves clear obsolete lineup, bench and captain references across all existing workspaces. New formats inherit compatible linked squads and use format-specific default formations; existing workspaces retain their edits.

`PlayerTokens`, `PlayerLabels`, `playerTokenGeometry3d`, `playerTokens3d` and `useTokenDrag` extend the isolated scene directory. World-space raycasts convert to team-relative coordinates clamped to 0.02–0.98. Window pointer listeners, pointer capture and animation-frame throttling keep dragging responsive; shared OrbitControls are disabled during a drag and restored on pointer-up, cancellation, blur or cleanup. Labels expose number/name/both and captain markers. UI forms reuse native fields and shared dialogs; optional attributes are coach-entered, photos are bounded data URLs, and built-in presets are protected. Persistence still begins in Phase 5.

---

## 1. Context & Constraints

### 1.1 Project inspection findings

Phase 0 began by inspecting the available environment before creating any files:

- No existing Tactical Genius repository, scaffold, or source files were found under `C:\Users\hp` (or on `D:\`). The home directory contains unrelated personal files, documents, and installers only.
- A fresh Vite project was therefore created at **`C:\Users\hp\tactical-genius`**. No existing user files were modified or deleted.
- Environment: Windows, Node **v22.20.0**, npm **10.9.3**, Chrome (local install), NVIDIA Quadro P2000 GPU.
- `git` is not installed/available on `PATH`, so the project is currently not a git repository. Version control should be initialised by the owner as soon as possible.
- PowerShell's execution policy blocks `npm.ps1`; commands are run via `cmd /c "npm ..."` or `npm.cmd`.
- System drive `C:` has limited free space (≈ 3.6 GB at inspection time). Keep dependencies lean and avoid large browser/test binaries.
- Network access to the npm registry works; all dependencies were installed and audited (0 known vulnerabilities at install time).

### 1.2 Product constraints

- Desktop-first professional tactical tool; responsive enough to remain usable on tablet and mobile for review/light editing.
- Must support 11-a-side, 7-a-side, and futsal as **separate pitch systems**, not resized copies.
- Must never destroy saved player/squad data when switching match format.
- Domain data must stay independent of 3D rendering components.
- Supabase (auth, database, storage) and an AI analysis API are future integrations (Phases 7–8); Phase 0 does not fake them.
- Build in controlled, reviewed phases. Each phase must pass typecheck, lint, unit tests, production build, and browser verification.

### 1.3 Non-goals for the current baseline

Phases 0–2 are implemented: the domain foundation, routed shell with primitives and dashboard, and the live 3D Tactical Studio (`/studio`) driven by real pitch specs. Player/squad/formation CRUD, tactical drawing, persistence, match simulation, AI calls, and authentication do **not** exist yet — those remain planned for Phases 3–8 and are labelled accordingly in the UI and docs.

---

## 2. System Overview

Tactical Genius is a client-side single-page application. Tactical data is normalised, versioned JSON; rendering and UI are projections of that data.

```text
┌──────────────────────────────────────────────────────────────────────┐
│                            UI FEATURES                               │
│  shell · dashboard (live) · 3D Tactical Studio (live, Phase 2)       │
│  planned-module pages · squads · formations · sessions · simulator   │
│  analysis · library · workspace  (planned for Phases 3–8)            │
│  (React components, Tailwind design system, lucide icons)            │
└───────────────┬──────────────────────────────────────────────────────┘
                │ reads via selectors, writes via actions
┌───────────────▼──────────────────────────────────────────────────────┐
│                    STATE (Zustand, active from Phase 2)              │
│  studioStore: in-memory TacticalSession workspaces + camera/quality  │
│  persisted domain state (sessions, squads, formations, library)      │
│  arrives Phase 5; transient editor state (tool, selection) Phase 4   │
│  tiny UI prefs in localStorage only (sidebar, studio quality)        │
└───────┬───────────────────────────────┬──────────────────────────────┘
        │ pure calls                    │ commands / snapshots
┌───────▼───────────────────────┐  ┌────▼─────────────────────────────┐
│      DOMAIN LAYER (pure TS)   │  │            SERVICES              │
│  formats, pitch specs,        │  │  persistence adapter (Phase 5)    │
│  players, squads, formations, │  │  PNG export (Phase 5)             │
│  tactics, drawings, sessions, │  │  simulation engine (Phase 6)      │
│  coordinate math, pitch plan  │  │  AI client → edge function (P7)   │
│  validators (no React/Three)  │  │  Supabase client (Phase 8)        │
└───────────────▲───────────────┘  └──────────────────────────────────┘
                │ props / selectors (never raw Three.js objects)
┌───────────────┴──────────────────────────────────────────────────────┐
│                3D RENDERING (live from Phase 2, lazy chunk)          │
│  R3F Canvas · data-driven pitch meshes/lines · goals · flags         │
│  OrbitControls camera rig · telemetry · fallback/context-loss guard  │
│  consumes resolved workspace → renders; emits domain-level intents   │
└──────────────────────────────────────────────────────────────────────┘
```

**Golden rules**

1. Domain code (`src/domain/`) imports only other domain modules. No React, Three.js, Zustand, DOM, or network access.
2. Zustand stores hold serialisable domain state plus explicitly separated transient UI state. Three.js objects (`Mesh`, `Object3D`, materials, textures) are never stored in persisted state.
3. Persisted models never reference DOM nodes, Three.js objects, component types, or functions.
4. Any future export/AI/simulation feature consumes the same JSON models the user edits.

---

## 3. Key Technical Decisions (ADRs)

| ID | Decision | Rationale | Consequences / Trade-offs |
| --- | --- | --- | --- |
| ADR-001 | Create a fresh Vite + React + TypeScript project after confirming no existing project | No pre-existing Tactical Genius code existed; the prompt mandates inspecting before editing | Project lives at `C:\Users\hp\tactical-genius`; unrelated user files untouched |
| ADR-002 | Use plain TypeScript types and JSON-compatible data, not classes or an ORM | Structured clone, persistence, simulation, AI serialisation, and testing are simpler; schemas are explicit | Validation functions are required at boundaries (validators included for pitch/formations; session persistence validation in Phase 5) |
| ADR-003 | Use normalised pitch coordinates for tactical data; team-relative space for formations/lineups; metres for physical marking specs | Pitch sizes vary per format and training mode; normalisation keeps drawings stable when dimensions change; metres keep physical markings accurate | Conversion helpers in `domain/coordinates.ts` are mandatory at renderer/editor/simulator boundaries |
| ADR-004 | A `TacticalSession` owns one `SessionWorkspace` per match format; switching format activates or lazily creates a workspace | Switching format must update the entire environment without overwriting drawings, lineups, or player data | Session payload is larger when multiple formats are used, but it is the most robust way to preserve work; UI should indicate which formats a session contains |
| ADR-005 | Official pitch specs are immutable per format; training mode allows configurable dimensions/markings within bounds **without changing the marking family** | Satisfies "official standard vs configurable training" and prevents a 7-a-side or futsal setup from turning into a different code | Validator enforces bounds, geometry sanity, and presence of format-specific features |
| ADR-006 | 3D components consume domain data through props/selectors and emit domain-level intents (`movePlayer`, `addDrawing`, ...) | Keeps tactical data independent of rendering; enables undo/redo, persistence, simulation, and tests without WebGL | Slight indirection cost in Phase 2–4; worth it for maintainability |
| ADR-007 | Zustand slices by domain; separate persisted state from transient editor state; undo/redo via history of workspace snapshots/commands in Phase 4 | Small, testable slices; avoids camera/tool state polluting saved projects | Active from Phase 2: `src/store/studioStore.ts` holds the in-memory session workspaces plus camera/quality UI state; pure transitions live in `studioState.ts`. Further slices (library/editor/simulation/analysis) arrive with their phases (see §7) |
| ADR-008 | Persist locally in Phase 5 through a storage adapter (IndexedDB primary, JSON export/import for portability); validate + migrate schema on load | Professional tools must survive reloads and schema evolution; IndexedDB handles larger projects and image blobs better than `localStorage` | Phase 5 adds validation/migrations. Until then no domain data is persisted; only non-critical UI prefs use `localStorage` (`tg:ui:sidebar-collapsed`, `tg:ui:studio-quality`) |
| ADR-009 | Do not install or call Supabase/AI SDKs yet. Phase 7 AI calls go through a server-side edge function with no client-held API keys; Phase 8 adds Supabase auth/DB/storage with RLS | Avoids unused dependencies and insecure client-side secrets; AI must only analyse real user data and clearly report missing inputs | Requires environment configuration and server-side function deployment in Phases 7–8; until then those modules remain **Planned** |
| ADR-010 | Verification stack: `tsc -b` strict + Oxlint + Vitest + Vite build + Playwright-core smoke against local Chrome | Fast, low-footprint, no large browser download (important given disk space); visual checkout of responsive layouts | 3D interactions need dedicated browser tests from Phase 2 onward (raycast drag, camera, format switch) |
| ADR-011 | Client-side routing with `react-router-dom` 7.18 (`BrowserRouter` + declarative `<Routes>`), no data-router loaders yet | Clean URLs, nested layout route for the shell, trivial back/forward and hash navigation; declarative routes are easy to unit-test (pure config helpers) and meet Phase 1 needs | Static hosts must rewrite unknown paths to `index.html` (SPA history fallback); Vite dev and preview do this automatically. Revisit loaders only if a phase needs them |
| ADR-012 | Build UI primitives in-repo on native elements (no Radix/Headless UI dependency) with a shared `useFocusTrap` hook and portal-based `Dialog`/`Sheet`/`Tooltip` | Keeps the dependency footprint small, avoids version churn, and gives full control over Tailwind tokens and keyboard behaviour; every behaviour is covered by the browser smoke suite | We own the accessibility details (focus trap, scroll lock, Escape, roving tabindex, menu keyboard support); reuse the primitives instead of re-implementing per feature |
| ADR-013 | Only non-critical UI preferences are stored in `localStorage` before Phase 5 (`tg:ui:sidebar-collapsed`, `tg:ui:studio-quality`), wrapped in try/catch; no domain data persisted | Preserves UI prefs without pretending sessions exist; the dashboard's "No sessions yet" state and the studio's reload-reset behaviour remain honest | Phase 5 replaces this with an IndexedDB persistence adapter for domain records; UI prefs can stay in `localStorage` |
| ADR-014 | Rendering is isolated behind a lazy-loaded `StudioCanvas` chunk; all Three.js/R3F/Drei imports stay inside `src/features/studio/scene/`; pitch geometry is built from pure domain `PitchPlan` data with merged `BufferGeometry` per material | Keeps main bundle lean (Three code loads only on `/studio`), keeps domain geometry unit-testable without WebGL, and keeps draw calls low (≈ 9–10 per frame) | The lazy chunk is ~956 kB (gzip ≈ 253 kB) and triggers Vite's chunk-size warning; splitting/font work deferred to the Phase 8 performance pass. Geometry builders must dispose merged geometry properly |
| ADR-015 | The 3D canvas is mounted once and reused across format switches; format/pitch/camera/quality changes flow as props into the scene, while the store preserves per-format workspaces and camera presets | Avoids WebGL context churn when switching formats and guarantees prior workspace state survives round-trips | `PitchScene` must rebuild only changed geometry/materials and dispose replaced resources; all format-specific state has to be derived from props, not captured at mount |
| ADR-016 | WebGL failures are handled before and during render: capability probe before mounting `<Canvas>` (explicit alert fallback, no canvas), scene-level error boundary, and capture-phase `webglcontextlost` overlay with explicit Reload 3D view remount | The surrounding studio controls stay usable in every failure mode and no silent blank canvas is shown | Context restoration is manual by design; users see an explanatory overlay. Automated smoke verifies both fallback and synthetic context loss |

### 3.1 Version choices

- React 19.3 with React Three Fiber 9.8 (peer range `>=19 <19.4`) and Drei 10.7.
- TypeScript 7.0 (strict, `erasableSyntaxOnly`, `noUncheckedIndexedAccess`) — string-literal unions and `as const` objects replace enums; no parameter properties/namespaces.
- Vite 8.4 + `@vitejs/plugin-react` 6.3 with Oxlint (create-vite default, no ESLint dependency overhead).
- Tailwind CSS 4.3 via `@tailwindcss/vite` and CSS-first `@theme` tokens (no `tailwind.config.js` needed).
- Vitest 5.1 reuses the Vite config/aliases. Tests import from `vitest` explicitly (no globals).
- `playwright-core` drives the already-installed Chrome/Edge; no Playwright browser downloads.

---

## 4. Module & Directory Blueprint

### 4.1 Current structure (implemented, Phase 2)

```text
src/
  app/
    App.tsx                    # ErrorBoundary → BrowserRouter → ToastProvider → AppRoutes
    AppRoutes.tsx              # index dashboard, live studio, eight planned routes, 404
    ErrorBoundary.tsx          # branded recovery screen (Try again / Back to dashboard)
    shell/
      AppShell.tsx             # skip link, sidebar, mobile drawer, topbar, <main>, footer
      Sidebar.tsx, SidebarContent.tsx, MobileNav.tsx
      Topbar.tsx               # breadcrumb, "No active session · Phase 5" chip, Build menu
      AboutBuildDialog.tsx, buildSummary.ts
    pages/NotFoundPage.tsx     # designed 404 with existing-route links
  components/
    brand/BrandMark.tsx
    pitch/FormatBlueprintPreview.tsx   # 2D SVG blueprint used in FormatSpecExplorer
    ui/                        # Button, IconButton, Badge, Card, SectionHeader, PageHeader,
                               # Tabs, Dialog, Sheet, DropdownMenu, TextField, Select,
                               # EmptyState, Tooltip, toast/{ToastProvider,toastContext}, buttonStyles
  config/
    brand.ts                   # v0.4.0, Phase 3 metadata
    modules.ts                 # navigation groups, module definitions, planned content
    roadmap.ts                 # nine delivery phases + pure roadmap filter
    studio.ts                  # camera presets, quality/pitch-standard options, storage key
    __tests__/
  features/
    dashboard/                 # DashboardPage, DashboardHero, SessionLibraryCard,
                               # FoundationToolkitCard, RoadmapSection
    formats/FormatSpecExplorer.tsx     # live domain-driven spec tabs
    planned/PlannedModulePage.tsx      # honest planned-module view (non-live routes)
    studio/
      StudioPage.tsx           # live /studio page + #formats reference section
      StudioHeader.tsx, FormatSelector.tsx, StudioViewport.tsx, StudioInspector.tsx
      scene/                   # ONLY place Three.js/R3F/Drei are imported
        StudioCanvas.tsx       # lazy default export: WebGL probe, fallback, context-loss,
                               # error boundary, R3F Canvas, tone mapping, quality modes
        PitchScene.tsx         # lights/background/fog + scene composition + telemetry
        Pitch.tsx, Goals.tsx, CornerFlags.tsx
        CameraRig.tsx          # OrbitControls wrapper, presets, reset, custom-state telemetry
        SceneMetrics.tsx, sceneTelemetry.ts
        SceneErrorBoundary.tsx
        pitchGeometry3d.ts     # merged banded surface/ribbon/apron/goal/net/flag geometry
        cameraPoses.ts         # pure preset framing math
        scenePalette.ts        # per-format environment palettes
        webgl.ts               # capability probe
        __tests__/
  hooks/
    useDocumentTitle.ts, useFocusTrap.ts
  domain/                      # framework-free layer from Phase 0 + Phase 2 plan geometry
    pitchGeometry.ts           # PitchPlan (metres), world mapping, arc/polyline builders
  store/
    studioState.ts             # pure studio transitions/selectors (session + UI state)
    studioStore.ts             # Zustand store + display-quality localStorage pref
    index.ts, __tests__/
  lib/
    cn.ts, format.ts, id.ts, clipboard.ts
    __tests__/
  index.css                    # @theme tokens, base, motion utilities + reduced-motion
  main.tsx
```

Retired: `src/app/foundation/` (Phase 1) and the `/studio` planned page (replaced by live Studio in Phase 2).

### 4.2 Planned structure (folders are created only when their phase starts)

```text
src/
  app/shell/                 # existing; Phase 8 adds account/team context
  components/ui/             # existing primitives; add fields/dialogs as features need them
  features/
    dashboard/, formats/, planned/     # existing (Phase 1)
    studio/                  # Phase 2: 3D scene + header/format selector; Phases 3–4 add editor
      scene/                 # R3F components: Pitch, Goals, Markings, Players, Drawings, CameraRig
      panels/                # Toolbars, inspector, format selector, display settings
    squads/                  # Phase 3
    formations/              # Phase 3
    sessions/                # Phase 5
    library/                 # Phase 5 (cloud extensions Phase 8)
    simulator/               # Phase 6
    analysis/                # Phase 7 (performance views Phase 7–8)
    workspace/               # Phase 8
  store/                     # Zustand slices + selectors (Phase 2+)
  services/
    persistence/             # IndexedDB adapter, migrations, validation (Phase 5)
    export/                  # PNG/JSON export (Phase 5)
    simulation/              # Rule engine, scenario runner (Phase 6)
    ai/                      # Client for edge function; prompt/response schema (Phase 7)
    supabase/                # Auth/DB/storage client (Phase 8)
  hooks/                     # existing shared hooks + feature hooks
  domain/                    # existing pure models, specs, math, validators
  lib/                       # existing generic utilities
  config/                    # existing brand/modules/roadmap config
```

**Rules of thumb**

- Components stay focused; if a feature component exceeds ~250–300 lines or mixes rendering + state orchestration + persistence, split it.
- 3D scene pieces are pure-ish R3F components with explicit props; interaction logic lives in hooks/services that emit domain actions.
- Anything reusable by more than one feature goes in `components/ui`, `lib`, or `domain`.
- No direct `three`/R3F imports outside `features/studio/scene` (and export service when rendering snapshots).

---

## 5. Runtime Data Flow

### 5.1 Routing & application shell (implemented in Phase 1)

Route table (top-level layout route `AppShell`; all children render inside its `<main id="main-content">`):

| Path | Module | Status | Notes |
| --- | --- | --- | --- |
| `/` | Dashboard | **Live (Phase 1)** | Hero, format specs (`#formats`), session empty state, domain toolkit, roadmap (`#roadmap`) |
| `/studio` | Tactical Studio | **Live (Phase 2)** | 3D viewport, format selector, camera presets, inspector, live diagnostics, `#formats` reference |
| `/sessions` | Sessions | Live — Phase 5 complete | Local sessions and project export |
| `/squads` | Squads & Players | Live — Phase 3 complete | Squad library and player roster |
| `/formations` | Formations | Live — Phase 3 complete | Presets and custom formation editor |
| `/library` | Tactical Library | Live — Phase 5 complete | Shared local squad/formation library |
| `/simulator` | Match Simulator | Live — Phase 6 complete | Deterministic rule-based rehearsal |
| `/analyst` | AI Tactical Analyst | Live — Phase 7 complete | Grounded facts and validated server analysis |
| `/performance` | Performance Analysis | Live | Saved simulation passing, zone and workload analysis |
| `/performance-analysis` | Performance Analysis | Live alias | Same module route |
| `/workspace` | Coach Workspace | Live — Phase 8 in progress | Automatic account workspace sync, team workspaces and member invites |
| `*` | Not found | — | Designed 404 inside the shell |

- **Configuration-driven:** `src/config/modules.ts` is the single source for navigation, planned-page content, About-dialog targets and route generation (`AppRoutes.tsx` maps `PLANNED_MODULES` to `<PlannedModulePage>`). `src/config/roadmap.ts` drives the dashboard roadmap and its pure filter. Unit tests assert ids/paths are unique and remaining planned modules carry complete honest-status content.
- **Shell behaviour (`AppShell.tsx`):** first focusable element is the skip link (`#main-content`). After a client-side navigation (location key change) scroll resets to top or to the hash target (`scroll-mt-24` clears the sticky top bar) and focus moves to `<main>`. Initial page load never steals focus; comparing React Router location keys (instead of a "first render" flag) keeps this true under React StrictMode's double-invoked effects.
- **Sidebar:** persistent, sticky, `lg+`; collapsible to a 76 px rail. Collapsed state is stored in `localStorage` (`tg:ui:sidebar-collapsed`) inside try/catch. Collapsed links expose tooltips and accessible names that include planned status. Below `lg`, the same navigation renders inside a modal `Sheet` drawer; the drawer's open state is derived from the pathname that opened it, so navigation automatically dismisses it.
- **Top bar:** breadcrumb derived from module/group config; read-only "No active session · Phase 5" chip (hidden below `xl`); Build menu (`DropdownMenu`) with About dialog, `#formats` link and roadmap link. `AboutBuildDialog` renders the build summary from config and copies it with `lib/clipboard.ts` (async Clipboard API with legacy fallback) and toast feedback.
- **Error handling:** `ErrorBoundary` wraps the router and shows a branded recovery card with a `TG-…` reference, retry (re-renders children) and a full-reload link to `/`. Unknown paths render `NotFoundPage` with the attempted path and links to existing routes. Verified during Phase 1 with a temporary crashing route (removed afterwards).
- **Deployment requirement:** because routing uses HTML5 history (`BrowserRouter`), production hosting must serve `index.html` for unknown paths (SPA rewrite / fallback to `/index.html`, e.g. Vercel `rewrites`, Netlify `_redirects` or `/* /index.html 200`, Nginx `try_files $uri /index.html`). Vite's dev server and `vite preview` already do this, so nested-route refresh works locally.
- **Honesty boundary:** planned routes contain only links (Dashboard, roadmap, sibling planned modules) and static explanatory content. They contain no disabled fake toolbars, placeholder charts, sample players or invented metrics. The live studio shows real pitch specs, real validation, real renderer metrics and honest Empty/Unassigned states for squads (Phase 3) and drawings (Phase 4). Domain data is in-memory until Phase 5; the only stored values are the sidebar and studio display-quality UI preferences.

### 5.2 Format switch (implemented in Phase 2 studio subset)

```text
User picks format F
  → store action setActiveFormat(F):
      if session.workspaces[F] exists → activeFormat = F
      else → create workspace F:
               pitch = createPitchConfiguration(F, { standard: 'official' })
               home/away = default empty TeamSetups (default kits & tactics)
               drawings = []
      → activeFormat = F, updatedAt = now
      → remember camera preset for F (Broadcast for new formats)
  → selectors resolve active workspace → 3D scene rebuilds pitch geometry/palette/camera
```

Implemented in `src/store/studioState.ts` (`activateFormat`, `ensureWorkspace`): existing workspaces keep their exact object references, the canvas element is never remounted, and per-format pitch standard and camera preset are restored on round-trips. Phase 3 carries compatible linked squads into newly created workspaces, with format-specific default formations and position-fit selection; existing workspaces retain their lineups.

### 5.2.1 3D studio pipeline & resilience (implemented in Phase 2)

```text
StudioPage (route /studio)
  → useStudioStore: session.workspaces[activeFormat].pitch, activeFormat, preset, quality
  → StudioHeader + FormatSelector (ARIA pressed states)
  → StudioViewport
      → lazy <StudioCanvas> (Suspense fallback "Building the 3D pitch…")
          → detectWebGLSupport()
              unsupported → [data-webgl-fallback] alert, no <canvas>
          → capture-phase webglcontextlost on wrapper → [data-context-lost] overlay
              → "Reload 3D view" remounts Canvas via key
          → R3F <Canvas shadows={quality === 'high' ? 'percentage' : false}
                        dpr={quality === 'high' ? [1,2] : 1}>
              → PitchScene(format, pitch, preset, resetNonce, quality)
                  → buildPitchPlan(format, pitch)  (pure domain metres)
                  → pitchGeometry3d merges surfaces/ribbons/apron/goals/nets/flags
                  → scenePalette → background/fog/lights (shadows only in high)
                  → CameraRig: OrbitControls + eased preset transitions/refit
                  → SceneMetrics: gl.info draw calls/triangles + sampled FPS
  → StudioInspector: validation, reference, standard/quality toggles, workspace list,
                     live diagnostics, planned-phase rows
```

- **Camera rig:** Drei `OrbitControls` with damping, min/max polar angle, distance limits and pan enabled; preset poses computed in `cameraPoses.ts` from pitch dimensions and viewport aspect; user orbit/zoom/pan flips telemetry to `custom` while the selected preset label stays; Reset view / preset click / resize refit via eased tween (instant under `prefers-reduced-motion`).
- **Quality modes:** High fidelity uses DPR `[1, 2]` and PCF shadows (`shadows="percentage"` → `THREE.PCFShadowMap`, avoiding the removed `PCFSoftShadowMap` in three r187); Performance uses DPR `1` and no shadows. Only `tg:ui:studio-quality` is persisted locally.
- **Telemetry diagnostics:** `[data-studio-viewport]` exposes `data-format`, `data-camera-state`, `data-camera-preset`, `data-camera-position`, `data-quality`, `data-webgl`; the inspector shows live draw calls, triangles and FPS sampled from the real renderer.
- **Resource ownership:** geometry built in `pitchGeometry3d.ts` / scene components is memoised per pitch plan and disposed when replaced (format switch, pitch standard change, unmount) so the single reused WebGL context does not leak buffers/textures.

### 5.3 Player drag (Phase 3)

`TokenLabelOverlay` projects DOM labels from world positions each frame. Its host is removed immediately on cleanup and its React root is disposed in a microtask after the current commit. This avoids React 19 synchronous-unmount errors encountered with Drei `Html` when replacing lineups or leaving Studio. Each StrictMode effect owns a fresh host; labels ignore pointer events so the token hit volumes receive drags.

Formation SVG previews keep pitch dimensions separate from the padded view bounds, so goals and touchline markers remain visible. Editor pointer coordinates use the inverse SVG screen matrix, preserving accurate dragging after responsive resizing and scrolling. Numeric controls provide a keyboard alternative.

```text
Pointer down on player → select lineup slot
Pointer move over pitch plane → raycast to plane → global normalised point
  → clamp to editable bounds → globalPointToFormation(point, side)
  → store.action moveLineupSlot(slotId, x, y)   // domain update only
Pointer up → commit history entry (Phase 4)
```

### 5.4 Drawing tools (Phase 4)

- Tools: `pass`, `movement`, `run` (multi-point), `defensive-line`, `pressing-zone`, `tactical-area`, `freehand`, `note`.
- In-progress stroke lives in transient state; committing produces a `TacticalDrawing` in the workspace. Undo/redo restores workspace snapshots/history commands; delete-selected and clear-drawings operate through domain actions.
- Renderer draws 2D/3D overlays from `TacticalDrawing` data; strokes are never the source of truth.

### 5.5 Persistence (Phase 5)

```text
UI action → store state → persistence service (debounced autosave + explicit save)
  → validate record → write envelope { schemaVersion, savedAt, data } to IndexedDB
Load → read → schema validation → migrate if needed → hydrate store → surface recoverable errors
```

### 5.6 Simulation & AI (Phases 6–7)

- Simulation converts the active workspace to physical metres and runs deterministic rules over structured team tactics/player instructions/drawings. Results include a scenario id, engine version, seed, timeline/events, and metrics **derived only from the simulation**. UI labels results as a rule-based simulation, not real-match predictions.
- AI analysis serialises the actual workspace (and optionally simulation output) and sends it to a server-side function. The model must return structured findings with evidence references to real entities/points; if data is insufficient (e.g. empty lineup), the UI says so and does not call AI for invented analysis.

---

## 6. Coordinate System & Rendering Boundary

Defined and tested in `src/domain/coordinates.ts`:

| Space | `x` | `y` | Used by |
| --- | --- | --- | --- |
| Global normalised | 0 = left goal line → 1 = right goal line | 0 = top touchline → 1 = bottom touchline | Drawings, selection, pitch anchors, notes |
| Team-relative (attacking) | 0 = own goal line → 1 = opponent goal line | 0 = team's left touchline → 1 = right touchline facing opponent goal | Formation slots, lineup positions |
| Physical metres | metres along length | metres across width | Pitch markings, goal geometry, simulation |

- Home attacks **left → right**; away attacks **right → left**.
- `formationPointToGlobal(point, side)` maps team-relative → global (`away` mirrors both axes).
- `globalPointToFormation` is the inverse used when dragging players.
- `normalizedToMeters` / `metersToNormalized` convert to/from physical units.
- **Plan geometry & 3D mapping (implemented in Phase 2):** `src/domain/pitchGeometry.ts` builds plan polylines/marks/goal anchors in pitch metres from a resolved `PitchConfiguration`; `meterToWorld` maps to Three.js world space with the scene centre at the origin: world `x = metreX − length/2`, world `z = metreY − width/2`, `y` is height. `src/features/studio/scene/pitchGeometry3d.ts` turns the plan into merged world-space `BufferGeometry` (ribbons for lines, banded turf planes, aprons, goal frames/nets, flags). Camera, lights, and geometry never leak into domain data.
- **Pitch origin in previews:** the SVG preview uses top-view coordinates where x runs along the pitch and y across; its arc sweep direction is purely presentational.
- **Futsal geometry (implemented in Phase 2):** penalty area arcs are quarter circles of radius 6 m centred on the outside of each goalpost, spanning from the goal line (6 m outward from the post) to the end of the 6 m line drawn at right angles to the goal line; the two ends are joined by a 3.16 m line parallel to the goal line. The bounded area is 15.16 m wide on the goal line and 6 m deep. `buildFutsalPenaltyAreaPoints` samples these arcs and the join; tests cover the endpoints and interior points.

---

## 7. State Management Plan (Zustand)

Active from Phase 2: `src/store/studioStore.ts` (Zustand 5) wraps pure transitions in `studioState.ts`. It holds the in-memory `TacticalSession` with per-format workspaces plus transient camera preset memory, camera refit nonce and display quality (seeded from the `tg:ui:studio-quality` localStorage pref). Domain data is not persisted yet.

Slices to introduce as needed (not empty files now):

| Slice | Persisted? | Contents |
| --- | --- | --- |
| `libraryStore` / catalog slices | Yes | Saved squads, custom formations, sessions (Phase 3/5) |
| `editorStore` | Session + UI mix | Active session/workspace, selection, active tool, drawing draft, undo/redo history pointers |
| `uiStore` | No (except optional small prefs) | Sidebar state, dialogs, toasts, active format menu, camera presets |
| `simulationStore` | No (runs saved separately if needed) | Scenarios, runs, comparison selection (Phase 6) |
| `analysisStore` | No | AI request state, results/evidence, errors (Phase 7) |

Selectors (`selectActiveWorkspace`, `selectWorkspaceTeam`, `selectSquadPlayers`, ...) keep components decoupled from store shape. Actions call pure domain helpers for all changes so logic is unit-testable without React.

---

## 8. Persistence Strategy (Phase 5)

- **Primary store:** IndexedDB behind `PersistenceAdapter` interface (`list/get/put/delete` + `export/import`). Chosen over `localStorage` for capacity, structured data, and future image/profile blobs.
- **Records:** typed collections for `sessions`, `squads`, `formations`; each stored with a versioned envelope (`schemaVersion`, `savedAt`, `data`).
- **Validation:** structural validation at load; invalid records are not silently dropped — surface clear recoverable errors and keep raw backup.
- **Migrations:** pure migration functions keyed by `schemaVersion` (session schema currently `1`). Session schema changes must bump the version and add a migration test.
- **Autosave + explicit save:** debounced writes after edits; explicit save/indicator for user confidence. Errors (quota, private mode) surface toast/alert.
- **Portability:** JSON export/import (sessions/squads/formations) and PNG scene export for sharing.
- **Cloud migration:** the Phase 8 adapter adds explicit local-to-cloud migration and confirmed restore. It uses a revision-checked update for existing snapshots; there is no automatic two-way sync or offline write queue.

---

## 9. Supabase & AI Integration Approach (Phases 7–8)

- **Secrets:** never put Supabase service-role keys or AI API keys in Vite env vars. Client uses only public Supabase anon key + RLS. AI provider key lives in a Supabase Edge Function (or equivalent server endpoint) secret store.
- **AI pipeline (Phase 7):** client builds grounded facts from the actual active workspace; the server adapter validates the caller's Supabase access token, calls the provider with a server-only key, preserves submitted facts and rejects evidence IDs absent from the request. If analysis is not configured, the UI shows an unavailable/error state instead of canned analysis. A live provider deployment and rate-limit policy remain operator setup.
- **Supabase (Phase 8):** the repository includes email/password auth over Supabase REST, profile/organization/membership/project tables and tenant RLS, local project migration/restore with revision checks, plus HTML/JSON exports. The schema and deployment runbook are provided as SQL/docs. Storage uploads, Realtime, invites, scoped sharing links and automatic offline sync remain future work.
- **Schema alignment:** client domain records remain the source of truth for app shape; server stores versioned payloads plus queryable columns (`id`, `owner_id`, `team_id`, `updated_at`, ...).

---

## 10. Future Modules Readiness

| Module | Domain foundation already present | Still required | Phase | Status |
| --- | --- | --- | --- | --- |
| Multi-format 3D studio | Pitch specs, validation, coordinates, display settings, `pitchGeometry.ts` | — | 2 | **Complete** |
| Squads & players | CRUD, validated profiles, transfers, lineups, bench, captaincy, token dragging and labels | — | 3 | Complete |
| Formations | 26 protected presets, custom CRUD, SVG/numeric editing, linked deletion handling | — | 3 | Complete |
| Tactical editor | Drawing kinds/styles, instruction tags, team tactics | Interaction tools, overlays, undo/redo, delete/clear | 4 | Planned |
| Sessions & export | Session/workspace models, summary helper | Persistence validation, CRUD UI, PNG export, import/export | 5 | Planned |
| Match simulator | Team/player tactics, duty tags, drawings, metres conversion | Deterministic rule engine, scenarios, timeline, comparison | 6 | Planned |
| AI tactical analyst | Serialisable workspace/simulation data | Edge function integration, grounded prompts, evidence UI | 7 | Planned |
| Performance analysis | Player attributes (manual), real data import hooks | Real data ingestion, heatmaps, passing networks, comparisons | 7–8 | Planned |
| Coach workspace | Squad/session/formation IDs | Auth, DB, storage, teams, sharing, reports | 8 | Planned |

Modules listed as **Planned** must show a clear planned/unavailable state in the UI and must not display synthetic data.

---

## 11. Technical Risks & Mitigations

| Risk | Likelihood / impact | Mitigation |
| --- | --- | --- |
| Scope creep across 9 phases in one codebase | High / High | Strict phase gate, documented acceptance criteria, no future-module implementation before its phase |
| 3D performance (many line segments, shadows, labels) | Medium / High | Instance markings where sensible, flat/line geometry, capped DPR, demand rendering only if needed, lazy-load Three code, test on Quadro P2000 and mobile viewport |
| WebGL context loss / unsupported devices | Medium / Medium | Error boundary + fallback panel, `webglcontextlost` handling, avoid huge textures; check in Phase 2 |
| OrbitControls conflicts with drag/draw tools | High / Medium | Disable camera controls during drag/draw/selection gestures; explicit tool modes; pointer capture tests |
| Raycast drag imprecision and coordinate drift | Medium / Medium | Drag on y=0 plane, clamp, convert via tested coordinate helpers; visual snapping; unit tests for math |
| Player label legibility and React root lifecycle | Medium / Medium | Screen-sized projected DOM labels with number/name/both modes; remove hosts immediately and defer root disposal after React commits; verify route and lineup transitions without console errors |
| PNG export of WebGL canvas (preserveDrawingBuffer, overlays missing) | Medium / High | Dedicated offscreen/orthographic export render or `preserveDrawingBuffer` moment + render annotations; test in Phase 5 |
| Persistence schema drift / corrupt data | Medium / High | Versioned envelopes, validators + migrations, non-destructive error handling, unit tests |
| IndexedDB quota & profile images | Medium / Medium | Compress/resize avatars client-side; store blobs in IndexedDB/Storage; warn on quota |
| AI hallucination / fake analytics | High / High | Grounded prompt with actual data only, evidence refs in schema, empty-data guard, labels; no canned outputs |
| Secret leakage via client-side AI calls | Medium / High | Server-side edge function only; public env keys restricted; review before Phase 7/8 |
| Windows dev environment quirks (npm.ps1 policy, no git) | Medium / Medium | Use `cmd /c "npm ..."` documented; recommend installing git; smoke script resolves Chrome path |
| Dependency churn (major versions in 2026) | Medium / Medium | Versions pinned in lockfile; avoid unnecessary packages; phase verification catches breakage |
| Testing 3D interactions | Medium / Medium | Domain math unit tests; Playwright-core browser tests for interactions + screenshots; manual review |

---

## 12. Development Conventions

- **TypeScript:** `strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `erasableSyntaxOnly`. Use `import type`. No `enum`, no namespaces, no parameter properties.
- **Imports:** alias `@/` → `src/`; within `domain/`, relative imports are fine. Type-only leaf modules (e.g. `format.types.ts`) avoid runtime cycles.
- **Naming:** React components PascalCase files; domain/hook/util files camelCase; constants UPPER_SNAKE_CASE in domain/config; IDs prefixed with `createId(kind)` (`ses`, `wrk`, `sqd`, `ply`, `frm`, `slt`, `lnp`, `drw`).
- **Styling:** Tailwind utilities + theme tokens (`bg-surface`, `text-ink-muted`, `border-line`, `text-turf-300`, `shadow-panel`); avoid arbitrary hex colours in components when a token exists. Extract shared UI primitives into `components/ui`.
- **Icons:** `lucide-react` at 1.8 stroke for panels, 2.2–2.5 for status marks; decorative icons `aria-hidden`, icon-only buttons need accessible names.
- **Accessibility:** semantic landmarks, labelled controls, visible focus via global `:focus-visible`, sufficient contrast, `prefers-reduced-motion` respected. Keyboard alternatives required for core editor actions (Phase 4).
- **Testing:** new domain logic gets Vitest tests; each phase adds browser smoke coverage in `scripts/smoke.mjs` or dedicated scripts. Visual screenshots go to `test-results/` (gitignored).
- **Docs:** update `DEVELOPMENT_PROGRESS.md` after every phase and relevant docs when decisions change.
- **Definition of done per phase:** requested features actually work and are verified; `npm run check` passes; browser smoke/manual interaction tests pass; known issues listed honestly; documentation updated; phase report delivered. The owner's standing authorisation permits autonomous sequential progression through Phases 3–8 after each gate passes; resolve or report a failed gate before advancing.

---

## 13. Environment Notes

| Item | Value |
| --- | --- |
| OS | Windows (PowerShell) |
| Node / npm | v22.20.0 / 10.9.3 |
| Git | Not available on PATH — initialise version control manually |
| Browser available | Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`), Edge |
| GPU | NVIDIA Quadro P2000 |
| Project path | `C:\Users\hp\tactical-genius` |
| Dev server (verification) | `http://127.0.0.1:5173/` (preview: `http://127.0.0.1:4173/`) |
