import { describe, expect, it } from 'vitest'
import { createInitialStudioState } from '@/store/studioState'
import { createTeamSetupForSquad } from '@/store/studioTeamSetup'
import { DEFAULT_HOME_COLORS } from '@/domain'
import type { Squad } from '@/domain'
import { reconcileSessions } from '../reconcile'
import { validateProject } from '../validation'
import type { ProjectData } from '../project'

const date = '2026-12-18T00:00:00.000Z'
function fixture(): ProjectData {
  const squad: Squad = { id: 'sqd_shared', name: 'Shared FC', shortName: 'SFC', formatScope: 'all', colors: DEFAULT_HOME_COLORS, notes: '', createdAt: date, updatedAt: date,
    players: [{ id: 'ply_keeper', teamId: 'sqd_shared', fullName: 'Keeper', shirtNumber: 1, mainPosition: 'GK', secondaryPosition: null, tacticalRole: '', attributes: {}, photoUrl: null }] }
  const session = createInitialStudioState({ sessionId: 'ses_one', now: date }).session
  session.workspaces['11-a-side']!.home = createTeamSetupForSquad('11-a-side', squad)
  const second = { ...structuredClone(session), id: 'ses_two' }
  return { activeSessionId: session.id, sessions: [session, second], squads: [squad], formations: [] }
}
describe('shared library reconciliation', () => {
  it('rejects a saved team that silently omits a squad player', () => {
    const project = fixture()
    const team = project.sessions[0]!.workspaces['11-a-side']!.home
    team.lineup = team.lineup.map((slot) => ({ ...slot, playerId: null }))
    team.benchPlayerIds = []
    team.captainId = null
    expect(() => validateProject({ schemaVersion: 1, savedAt: date, data: project })).toThrow(/every squad player/)
  })
  it('detaches deleted squads in all saved sessions without mutating the originals', () => {
    const project = fixture()
    const originals = project.sessions
    project.squads = []
    project.sessions = reconcileSessions(project)
    expect(project.sessions.every((s) => s.workspaces['11-a-side']!.home.squadId === null)).toBe(true)
    expect(originals[1]!.workspaces['11-a-side']!.home.squadId).toBe('sqd_shared')
    expect(() => validateProject({ schemaVersion: 1, savedAt: date, data: project })).not.toThrow()
  })
  it('keeps positions and instructions while removing a deleted player and captain', () => {
    const project = fixture()
    const team = project.sessions[1]!.workspaces['11-a-side']!.home
    team.captainId = 'ply_keeper'
    team.lineup[0]!.x = 0.21
    team.lineup[0]!.instruction.note = 'Cover depth'
    project.squads[0]!.players = []
    project.sessions = reconcileSessions(project)
    const restored = project.sessions[1]!.workspaces['11-a-side']!.home
    expect(restored.captainId).toBeNull()
    expect(restored.lineup[0]!.x).toBe(0.21)
    expect(restored.lineup[0]!.instruction.note).toBe('Cover depth')
    expect(restored.lineup.every((s) => s.playerId === null)).toBe(true)
    expect(() => validateProject({ schemaVersion: 1, savedAt: date, data: project })).not.toThrow()
  })
  it('updates identity and kit colours across sessions', () => {
    const project = fixture()
    project.squads[0] = { ...project.squads[0]!, name: 'Renamed FC', colors: { ...DEFAULT_HOME_COLORS, primary: '#123456' } }
    const sessions = reconcileSessions(project)
    expect(sessions.every((s) => s.workspaces['11-a-side']!.home.name === 'Renamed FC')).toBe(true)
    expect(sessions[1]!.workspaces['11-a-side']!.home.colors.primary).toBe('#123456')
  })
})
