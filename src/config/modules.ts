import {
  Building2,
  CalendarRange,
  ChartNoAxesColumn,
  CirclePlay,
  Clapperboard,
  FolderKanban,
  LayoutDashboard,
  Library,
  Network,
  Presentation,
  Settings,
  Sparkles,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type NavGroupId = 'workspace' | 'intelligence'
export type ModuleStatus = 'live' | 'planned'

export interface NavGroup {
  id: NavGroupId
  label: string
}

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'intelligence', label: 'Intelligence' },
]

export interface ModuleDefinition {
  id: string
  label: string
  /** Optional built-in Arabic nav label. Used when the shared catalog has no entry for `label`. */
  labelAr?: string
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
    id: 'matchweek',
    label: 'Matchweek Hub',
    labelAr: 'أسبوع المباراة',
    path: '/matchweek',
    icon: CalendarRange,
    group: 'workspace',
    status: 'live',
    summary: 'Plan the week around a match with linked resources, checklists and a read-only Player Brief.',
  },
  {
    id: 'sessions',
    label: 'Sessions',
    path: '/sessions',
    icon: FolderKanban,
    group: 'workspace',
    status: 'live',
    summary: 'Create, organise and reopen tactical sessions.',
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
    summary: 'Saved squads, custom formations and session templates in one place.',
  },
  {
    id: 'simulator',
    label: 'Match Simulator',
    path: '/simulator',
    icon: CirclePlay,
    group: 'intelligence',
    status: 'live',
    summary: 'Deterministic rehearsal of real lineups, with 3D playback and scenario comparison.',
  },
  {
    id: 'analyst',
    label: 'Tactical Analyst',
    path: '/analyst',
    icon: Sparkles,
    group: 'intelligence',
    status: 'live',
    summary: 'Grounded analysis of your actual tactical setup.',
  },
  {
    id: 'performance',
    label: 'Performance Analysis',
    path: '/performance',
    icon: ChartNoAxesColumn,
    group: 'intelligence',
    status: 'live',
    summary: 'Performance analysis from completed simulation runs and coach-entered workspace data.',
  },
  {
    id: 'settings',
    label: 'Club Identity',
    labelAr: 'هوية النادي',
    path: '/settings',
    icon: Settings,
    group: 'workspace',
    status: 'live',
    summary: 'Your club logo, team name, coach name and brand colours, available without an account.',
  },
  {
    id: 'workspace',
    label: 'Coach Workspace',
    path: '/workspace',
    icon: Building2,
    group: 'workspace',
    status: 'live',
    summary: 'Coach workspace with optional cloud accounts, project migration and reports.',
  },
  {
    id: 'telestrator',
    label: 'Video Telestrator',
    labelAr: 'الشرح المرئي التكتيكي',
    path: '/telestrator',
    icon: Clapperboard,
    group: 'intelligence',
    status: 'live',
    summary:
      'Draw arrows, passing lines, circles and zones over a local video frame or still image, then export a PNG snapshot.',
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

/**
 * Navigation label for the active language. A module may carry its own Arabic
 * label (with no shared-catalog entry); otherwise callers still translate the
 * English label through the existing localization catalog.
 */
export function getModuleLabel(
  module: Pick<ModuleDefinition, 'label' | 'labelAr'>,
  language: 'en' | 'ar',
): string {
  return language === 'ar' && module.labelAr ? module.labelAr : module.label
}

export function getNavGroup(id: NavGroupId): NavGroup {
  const group = NAV_GROUPS.find((candidate) => candidate.id === id)
  if (!group) {
    throw new Error(`Unknown navigation group "${id}".`)
  }
  return group
}
