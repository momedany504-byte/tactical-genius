import type { ProjectEnvelope } from '@/services/persistence/project'
import { normalizeOfficialPitchMarkings, validateProject } from '@/services/persistence/validation'
import { parseSavedSimulation } from '@/services/simulation/storage'
import { DEFAULT_AWAY_COLORS, DEFAULT_HOME_COLORS, DEFAULT_SCENE_DISPLAY, createDefaultTeamTactics, createPitchConfiguration } from '@/domain'

export interface WorkspaceBundle { schemaVersion: 1; project: ProjectEnvelope; simulations: unknown[] }
export function validateBundle(raw: unknown): WorkspaceBundle {
  const value = raw as WorkspaceBundle | null
  if (!value || value.schemaVersion !== 1 || !Array.isArray(value.simulations) || value.simulations.length > 100) throw new Error('Unsupported workspace backup. Your current work has been kept.')
  const project = validateProject(normalizeOfficialPitchMarkings(value.project))
  const simulations = value.simulations.map(parseSavedSimulation)
  if (new Set(simulations.map((record) => record.id)).size !== simulations.length) throw new Error('Duplicate simulation records in workspace backup.')
  return structuredClone({ schemaVersion: 1, project, simulations })
}
/**
 * Timestamps the app rewrites on every local read/save are metadata, not
 * coaching edits. Comparing them would make an already-synced cache look dirty
 * (and would make two tabs disagree about the same unchanged workspace).
 */
const LOCAL_METADATA_KEYS = new Set(['savedAt', 'updatedAt'])
/** Ignore envelope save timestamps and object key order; preserve meaningful array order. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !LOCAL_METADATA_KEYS.has(key))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonical(item)]))
  }
  return value
}
export function sameBundle(a: WorkspaceBundle, b: WorkspaceBundle): boolean {
  const normalized = (bundle: WorkspaceBundle) => canonical({ project: bundle.project.data, simulations: [...bundle.simulations].sort((left, right) => String((left as { id: string }).id).localeCompare(String((right as { id: string }).id))) })
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b))
}
/** True only for a fresh, untouched starter project; any coach-authored content counts as work. */
export function hasCoachingData(bundle: WorkspaceBundle): boolean {
  const { sessions, squads, formations, matchweeks } = bundle.project.data
  if ((matchweeks?.length ?? 0) || squads.length || formations.length || bundle.simulations.length || sessions.length !== 1) return true
  const [session] = sessions
  if (!session || session.name !== 'Studio session' || session.description !== 'Tactical workspace') return true
  return Object.values(session.workspaces).some((workspace) => {
    if (!workspace) return false
    const home = workspace.home
    const away = workspace.away
    const emptyTeam = (team: typeof home, side: 'home' | 'away') =>
      team.squadId === null && team.name === (side === 'home' ? 'Home' : 'Away') &&
      team.shortName === (side === 'home' ? 'HOM' : 'AWY') &&
      JSON.stringify(team.colors) === JSON.stringify(side === 'home' ? DEFAULT_HOME_COLORS : DEFAULT_AWAY_COLORS) &&
      team.formationId === null && team.formationName === 'Unassigned' && team.lineup.length === 0 &&
      team.benchPlayerIds.length === 0 && team.captainId === null &&
      JSON.stringify(team.tactics) === JSON.stringify(createDefaultTeamTactics())
    return workspace.drawings.length > 0 || (workspace.equipment?.length ?? 0) > 0 ||
      (workspace.simulation?.frames.length ?? 0) > 0 || !emptyTeam(home, 'home') || !emptyTeam(away, 'away') ||
      JSON.stringify(workspace.pitch) !== JSON.stringify(createPitchConfiguration(workspace.format, { standard: 'official' })) ||
      JSON.stringify(workspace.display) !== JSON.stringify(DEFAULT_SCENE_DISPLAY)
  })
}
export type SyncDecision = 'equal' | 'pull' | 'push' | 'conflict' | 'merge'
/**
 * Cloud is the account workspace source of truth; the device copy is a cache.
 * With a common base, only genuinely divergent edits conflict. Without a
 * common base, a fresh/empty device loads the cloud copy, a workspace with no
 * cloud work uploads the device copy, and unrelated work on both sides still
 * asks the coach before either side is replaced.
 */
export function decideSync(local: WorkspaceBundle, remote: WorkspaceBundle | null, base: WorkspaceBundle | null, established: boolean): SyncDecision {
  if (remote && sameBundle(local, remote)) return 'equal'
  // Never replace real cloud work with an empty starter cache (fresh device or cleared storage).
  if (remote && hasCoachingData(remote) && !hasCoachingData(local)) return 'pull'
  if (established && base) {
    const localChanged = !sameBundle(local, base)
    const cloudChanged = !remote || !sameBundle(remote, base)
    if (localChanged && cloudChanged) return 'conflict'
    return localChanged ? 'push' : remote ? 'pull' : 'conflict'
  }
  if (!remote) return 'push'
  if (!hasCoachingData(remote)) return 'push'
  return 'conflict'
}
