import {
  Building2,
  ChartNoAxesColumn,
  CirclePlay,
  FolderKanban,
  LayoutDashboard,
  Library,
  Network,
  Presentation,
  Sparkles,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type NavGroupId = 'workspace' | 'intelligence' | 'organisation'
export type ModuleStatus = 'live' | 'planned'

export interface NavGroup {
  id: NavGroupId
  label: string
}

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'intelligence', label: 'Intelligence' },
  { id: 'organisation', label: 'Organisation' },
]

export interface ModuleDefinition {
  id: string
  label: string
  path: string
  icon: LucideIcon
  group: NavGroupId
  status: ModuleStatus
  summary: string
  /** Target phase for planned modules, e.g. "Phase 2". Always present when status is planned. */
  targetPhase?: string
  /** Short badge shown in the sidebar for planned modules, e.g. "P2". */
  phaseBadge?: string
  /** Honest explanation of why the module is not interactive yet. */
  notYet?: string
  /** What will be delivered in the target phase. */
  highlights?: readonly string[]
  /** Existing Phase 0 foundation the target phase will build on. */
  foundation?: readonly string[]
}

export const MODULES: readonly ModuleDefinition[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    group: 'workspace',
    status: 'live',
    summary: 'Workspace overview, format specifications and delivery status.',
  },
  {
    id: 'studio',
    label: 'Tactical Studio',
    path: '/studio',
    icon: Presentation,
    group: 'workspace',
    status: 'live',
    summary:
      'Live 3D studio with three format-accurate pitches, camera presets, squad lineups and draggable player tokens.',
  },
  {
    id: 'sessions',
    label: 'Sessions',
    path: '/sessions',
    icon: FolderKanban,
    group: 'workspace',
    status: 'live',
    targetPhase: 'Phase 5',
    phaseBadge: 'P5',
    summary: 'Create, organise and reopen tactical sessions.',
    notYet:
      'Session saving and the project library arrive in Phase 5 alongside local persistence. Nothing is stored or loaded in this build.',
    highlights: [
      'Create, rename, duplicate and delete tactical sessions with clear confirmation for destructive actions.',
      'Debounced autosave to IndexedDB with load-time validation, schema versions and migrations.',
      'A session library with search, sort, format badges and last-updated context.',
      'PNG scene export plus JSON project export and import for sharing or backup.',
    ],
    foundation: [
      'Versioned session schema (v1) with one workspace per match format.',
      'Summary helper and per-format workspace helpers already unit-tested.',
      'Pitch and formation validators ready to feed the persistence validation layer.',
    ],
  },
  {
    id: 'squads',
    label: 'Squads',
    path: '/squads',
    icon: Users,
    group: 'workspace',
    status: 'live',
    summary:
      'Reusable team profiles and real player rosters with positions, optional attributes and photos.',
  },
  {
    id: 'formations',
    label: 'Formations',
    path: '/formations',
    icon: Network,
    group: 'workspace',
    status: 'live',
    summary:
      '26 built-in presets across 11-a-side, 7-a-side and futsal, plus a custom formation editor with live previews.',
  },
  {
    id: 'library',
    label: 'Tactical Library',
    path: '/library',
    icon: Library,
    group: 'workspace',
    status: 'live',
    targetPhase: 'Phase 5',
    phaseBadge: 'P5',
    summary: 'Saved squads, custom formations and session templates in one place.',
    notYet:
      'The tactical library is built in Phase 5 on top of the persistence layer. There is nothing saved to list yet.',
    highlights: [
      'Save reusable squads and custom formations independently of any single session.',
      'Duplicate, rename, delete and organise library items, then reuse them across sessions.',
      'Filter by format and type once real saved content exists.',
      'Extend to shared and cloud-backed libraries in Phase 8.',
    ],
    foundation: [
      'Serialisable Squad, Formation and TacticalSession records with stable prefixed IDs.',
      'Reusable squad profiles already separated from session lineups.',
      'Versioned schema baseline ready for Phase 5 storage envelopes.',
    ],
  },
  {
    id: 'simulator',
    label: 'Match Simulator',
    path: '/simulator',
    icon: CirclePlay,
    group: 'intelligence',
    status: 'live',
    summary: 'Deterministic rehearsal of real lineups, with 3D playback and scenario comparison.',
    highlights: [
      'Freeze coach-entered lineup slots, team instructions and drawn areas into a scenario snapshot.',
      'Run a bounded, seeded movement and passing model with reproducible results.',
      'Inspect 3D playback, actual rule events, movement and possession totals.',
      'Compare equal-duration runs and save or exchange scenario JSON.',
    ],
    foundation: [
      'Structured TeamTactics, PlayerInstruction duties and 16 controlled instruction tags.',
      'Drawing kinds including pressing zones and tactical areas in global pitch space.',
      'Metre conversions and format-specific pitch dimensions for physical state.',
    ],
  },
  {
    id: 'analyst',
    label: 'AI Tactical Analyst',
    path: '/analyst',
    icon: Sparkles,
    group: 'intelligence',
    status: 'live',
    targetPhase: 'Phase 7',
    phaseBadge: 'P7',
    summary: 'Grounded AI analysis of your actual tactical setup.',
    notYet: undefined,
    highlights: [
      'Structured findings linked to real players, drawings, zones and coordinates when the server function is configured.',
      'Secure server-side API integration — provider keys never ship in the browser bundle.',
      'Analyses built only from supplied workspace and simulation facts, with explicit uncertainty.',
      'Clear not-configured, insufficient-data, loading and rate-limit states.',
    ],
    foundation: [
      'Plain, validated JSON workspaces ready to serialise into a compact analysis payload.',
      'Deterministic spatial facts such as line spacing and zone occupancy are computed locally.',
      'Phase 6 simulation outputs are available for optional grounding.',
    ],
  },
  {
    id: 'performance',
    label: 'Performance Analysis',
    path: '/performance',
    icon: ChartNoAxesColumn,
    group: 'intelligence',
    status: 'planned',
    targetPhase: 'Phase 7–8',
    phaseBadge: 'P7–8',
    summary: 'Performance analysis from real imported data and simulated runs.',
    notYet:
      'Performance analysis is planned for Phases 7–8. No invented metrics, heatmaps or player ratings are displayed.',
    highlights: [
      'Analysis built from real imported datasets and completed simulation runs.',
      'Passing networks, zone occupancy, workload views and comparison tools.',
      'Clear data-source and coverage labelling so no figure is ever detached from its origin.',
      'Exportable coaching reports generated from real content.',
    ],
    foundation: [
      'Optional, coach-entered player attributes on a 0–100 scale.',
      'Pitch coordinate spaces ready for heatmaps and zone aggregation.',
      'Simulation run and frame models planned for Phase 6.',
    ],
  },
  {
    id: 'workspace',
    label: 'Coach Workspace',
    path: '/workspace',
    icon: Building2,
    group: 'organisation',
    status: 'live',
    targetPhase: 'Phase 8',
    phaseBadge: 'P8',
    summary: 'Coach workspace with optional cloud accounts, project migration and reports.',
    notYet: undefined,
    highlights: [
      'Optional Supabase authentication, Postgres storage and row-level security for tenant isolation.',
      'Organizations with owner/admin/coach/analyst/viewer membership roles in the RLS schema.',
      'Explicit local-to-cloud project migration and confirmed cloud-to-local restore.',
      'Real-content JSON and HTML report exports plus deployment guidance.',
    ],
    foundation: [
      'Local-first session, squad and formation models designed for versioned persistence.',
      'Local-first project storage stays usable when cloud configuration is absent.',
      'A typed fetch adapter and migration contract keep provider credentials out of the client.',
    ],
  },
]

export const PLANNED_MODULES = MODULES.filter((module) => module.status === 'planned')

export const NAV_SECTIONS = NAV_GROUPS.map((group) => ({
  ...group,
  items: MODULES.filter((module) => module.group === group.id),
}))

export interface PlannedModuleInput {
  status?: ModuleStatus
  targetPhase?: string
  phaseBadge?: string
  notYet?: string
  highlights?: readonly string[]
  foundation?: readonly string[]
}

/** Returns true when a planned module has all of the honest-status content the planned page needs. */
export function hasCompletePlannedContent(module: PlannedModuleInput): boolean {
  return (
    module.status !== 'planned' ||
    (typeof module.targetPhase === 'string' &&
      module.targetPhase.length > 0 &&
      typeof module.phaseBadge === 'string' &&
      module.phaseBadge.length > 0 &&
      typeof module.notYet === 'string' &&
      module.notYet.length > 0 &&
      (module.highlights?.length ?? 0) > 0 &&
      (module.foundation?.length ?? 0) > 0)
  )
}

function normalisePathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1)
  }
  return pathname
}

export function getModuleByPath(pathname: string): ModuleDefinition | undefined {
  const normalised = normalisePathname(pathname)
  return MODULES.find((module) => module.path === normalised)
}

export function getNavGroup(id: NavGroupId): NavGroup {
  const group = NAV_GROUPS.find((candidate) => candidate.id === id)
  if (!group) {
    throw new Error(`Unknown navigation group "${id}".`)
  }
  return group
}
