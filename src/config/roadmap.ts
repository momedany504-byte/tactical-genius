export type RoadmapStatus = 'complete' | 'current' | 'planned'

export interface RoadmapPhase {
  phase: number
  code: string
  title: string
  scope: string
  status: RoadmapStatus
  statusLabel: string
  /** Honest delivery context shown under each phase, e.g. "Target · Phase 2". */
  targetLabel: string
}

export const ROADMAP_PHASES: readonly RoadmapPhase[] = [
  {
    phase: 0,
    code: 'P0',
    title: 'Architecture & foundation',
    scope: 'Domain models, three official pitch specifications, coordinate system, tooling and documentation.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered in Phase 0',
  },
  {
    phase: 1,
    code: 'P1',
    title: 'UI foundation & dashboard',
    scope: 'Application shell, routing, accessible UI primitives, format explorer and honest roadmap status.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered in Phase 1',
  },
  {
    phase: 2,
    code: 'P2',
    title: '3D multi-format pitch engine',
    scope: 'Three distinct 3D pitches, accurate markings and goals, camera presets and format switching.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered in Phase 2',
  },
  {
    phase: 3,
    code: 'P3',
    title: 'Players, squads & formations',
    scope: 'Player and squad management, lineups, bench, 16 11-a-side presets plus 7-a-side and futsal formations.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered · v0.4.0',
  },
  {
    phase: 4,
    code: 'P4',
    title: 'Tactical editing system',
    scope: 'Drawing tools, player instructions, team tactics, selection and undo / redo.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered · v0.5.0',
  },
  {
    phase: 5,
    code: 'P5',
    title: 'Data & project management',
    scope: 'Local persistence, validation and migrations, session library, PNG and JSON export.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered · v0.6.0',
  },
  {
    phase: 6,
    code: 'P6',
    title: 'Match simulation engine',
    scope: 'Deterministic rule-based simulation, 3D playback and scenario comparison derived only from real runs.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered · v0.7.0',
  },
  {
    phase: 7,
    code: 'P7',
    title: 'AI tactical intelligence',
    scope: 'Grounded, evidence-linked analysis through a secure server-side API function.',
    status: 'complete',
    statusLabel: 'Complete',
    targetLabel: 'Delivered · v0.8.0',
  },
  {
    phase: 8,
    code: 'P8',
    title: 'Professional workspace & launch',
    scope: 'Supabase auth, database and RLS, team collaboration, sharing, performance and deployment.',
    status: 'current',
    statusLabel: 'Current build',
    targetLabel: 'Live now · Phase 8',
  },
]

export type RoadmapStatusFilter = 'all' | RoadmapStatus

export const ROADMAP_STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All phases' },
  { value: 'complete', label: 'Complete' },
  { value: 'current', label: 'Current build' },
  { value: 'planned', label: 'Planned' },
] as const satisfies ReadonlyArray<{ value: RoadmapStatusFilter; label: string }>

export interface RoadmapFilter {
  query: string
  status: RoadmapStatusFilter
}

/** Pure roadmap filter used by the dashboard; keeps the roadmap useful as more phases ship. */
export function filterRoadmapPhases(
  phases: readonly RoadmapPhase[],
  filter: RoadmapFilter,
): RoadmapPhase[] {
  const query = filter.query.trim().toLowerCase()
  return phases.filter((phase) => {
    const matchesStatus = filter.status === 'all' || phase.status === filter.status
    if (!matchesStatus) return false
    if (query.length === 0) return true
    const haystack = `${phase.code} ${phase.title} ${phase.scope} ${phase.statusLabel}`.toLowerCase()
    return haystack.includes(query)
  })
}
