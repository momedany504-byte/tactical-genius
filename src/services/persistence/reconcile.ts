import type { ProjectData } from './project'
import type { TacticalSession, TeamSetup } from '@/domain'
import { BUILT_IN_FORMATIONS } from '@/domain/formationPresets'
import { createDefaultTeamSetup } from '@/store/studioTeamSetup'

/** Library changes update references in every session while preserving each session's tactical placement. */
export function reconcileSessions(project: ProjectData): TacticalSession[] {
  const formationIds = new Set([...BUILT_IN_FORMATIONS, ...project.formations].map((f) => f.id))
  return project.sessions.map((session) => {
    let changed = false
    const workspaces = { ...session.workspaces }
    for (const workspace of Object.values(workspaces)) {
      const next = { ...workspace }
      for (const side of ['home', 'away'] as const) {
        const team = workspace[side]
        if (!team.squadId) continue
        const squad = project.squads.find((s) => s.id === team.squadId)
        let updated: TeamSetup
        if (!squad || (squad.formatScope !== 'all' && squad.formatScope !== workspace.format)) {
          updated = createDefaultTeamSetup(side)
        } else {
          const players = new Set(squad.players.map((p) => p.id))
          const lineup = team.lineup.map((slot) => slot.playerId && !players.has(slot.playerId) ? { ...slot, playerId: null } : slot)
          const starters = new Set(lineup.flatMap((s) => s.playerId ? [s.playerId] : []))
          const benchPlayerIds = squad.players.filter((p) => !starters.has(p.id)).sort((a, b) => a.shirtNumber - b.shirtNumber).map((p) => p.id)
          updated = { ...team, name: squad.name, shortName: squad.shortName, colors: squad.colors, lineup, benchPlayerIds,
            captainId: team.captainId && starters.has(team.captainId) ? team.captainId : null,
            formationId: team.formationId && formationIds.has(team.formationId) ? team.formationId : null }
        }
        if (JSON.stringify(updated) !== JSON.stringify(team)) { next[side] = updated; changed = true }
      }
      workspaces[workspace.format] = next
    }
    return changed ? { ...session, workspaces, updatedAt: new Date().toISOString() } : session
  })
}
