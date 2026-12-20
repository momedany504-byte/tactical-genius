import { describe, expect, it } from 'vitest'
import { createInitialStudioState, activateFormat } from '@/store/studioState'
import { migrateProject, parseProjectJson, validateProject } from '../validation'
import type { ProjectEnvelope } from '../project'
import { IndexedDbAdapter } from '../indexedDb'
import { storageErrorMessage } from '../project'
import { createPitchConfiguration } from '@/domain'

function fixture(): ProjectEnvelope {
  let state = createInitialStudioState({ sessionId: 'ses_test', now: '2026-12-18T00:00:00.000Z' })
  state = activateFormat(state, '7-a-side')
  state = activateFormat(state, '5-a-side')
  return { schemaVersion: 1, savedAt: '2026-12-18T00:00:00.000Z', data: { activeSessionId: state.session.id, sessions: [state.session], squads: [], formations: [] } }
}
describe('project persistence boundary', () => {
  it('round-trips all three formats with their original marking families', () => {
    const project = fixture()
    expect(parseProjectJson(JSON.stringify(project))).toEqual(project)
    expect(migrateProject(project)).toEqual(project)
  })
  it('persists optional squad team principles while accepting older squads without them', () => {
    const withPrinciples = fixture()
    withPrinciples.data.squads.push({
      id: 'sqd_principles', name: 'First Team', shortName: 'FST',
      colors: { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' },
      formatScope: 'all', players: [], notes: '', teamPrinciples: 'Protect the centre',
      createdAt: withPrinciples.savedAt, updatedAt: withPrinciples.savedAt,
    })
    expect(validateProject(JSON.parse(JSON.stringify(withPrinciples))).data.squads[0]?.teamPrinciples).toBe('Protect the centre')

    const legacySquad = { ...withPrinciples.data.squads[0]! }
    delete legacySquad.teamPrinciples
    const withoutPrinciples = fixture()
    withoutPrinciples.data.squads.push(legacySquad)
    expect(validateProject(JSON.parse(JSON.stringify(withoutPrinciples))).data.squads[0]).not.toHaveProperty('teamPrinciples')
  })
  it('round-trips a compressed squad image with the workspace and enforces its encoded limit', () => {
    const project = fixture()
    const image = 'data:image/jpeg;base64,AAAA'
    project.data.squads.push({
      id: 'sqd_photo', name: 'First Team', shortName: 'FST',
      colors: { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' },
      formatScope: 'all', players: [], notes: '', photoUrl: image,
      createdAt: project.savedAt, updatedAt: project.savedAt,
    })
    expect(validateProject(JSON.parse(JSON.stringify(project))).data.squads[0]?.photoUrl).toBe(image)
    project.data.squads[0]!.photoUrl = `data:image/jpeg;base64,${'A'.repeat(2_800_001)}`
    expect(() => validateProject(project)).toThrow(/compressed JPEG image no larger than 2 MB/)
  })
  it('rejects missing nested structures and preserves the raw input', () => {
    const raw = { ...fixture(), data: { sessions: [null] } }
    const before = JSON.stringify(raw)
    expect(() => validateProject(raw)).toThrow()
    expect(JSON.stringify(raw)).toBe(before)
  })
  it('rejects newer versions without pretending to migrate them', () => {
    expect(() => migrateProject({ ...fixture(), schemaVersion: 2 })).toThrow(/unsupported version/)
  })
  it('rejects dangling active session and lineup references', () => {
    const project = fixture()
    project.data.activeSessionId = 'missing'
    expect(() => validateProject(project)).toThrow(/session is missing/)
    project.data.activeSessionId = 'ses_test'
    project.data.sessions[0]!.workspaces['11-a-side']!.home.squadId = 'sqd_missing'
    expect(() => validateProject(project)).toThrow(/linked squad is missing/)
  })
  it('rejects altered official pitches and mismatched format keys', () => {
    const project = fixture()
    project.data.sessions[0]!.workspaces['5-a-side']!.pitch.dimensions.length = 105
    expect(() => validateProject(project)).toThrow(/Official/)
    const other = fixture()
    other.data.sessions[0]!.workspaces['5-a-side']!.format = '11-a-side'
    expect(() => validateProject(other)).toThrow()
  })
  it('normalizes legacy official 7-a-side markings when loading a project', () => {
    const project = fixture()
    const seven = project.data.sessions[0]!.workspaces['7-a-side']!
    seven.pitch.markings.penaltyArea = { kind: 'box', depth: 11, width: 20 }
    seven.pitch.markings.goal.width = 4

    const loaded = migrateProject(project)
    expect(loaded.data.sessions[0]!.workspaces['7-a-side']!.pitch.markings).toEqual(
      createPitchConfiguration('7-a-side', { standard: 'official' }).markings,
    )
    expect(project.data.sessions[0]!.workspaces['7-a-side']!.pitch.markings.penaltyArea).toEqual({
      kind: 'box', depth: 11, width: 20,
    })
  })
  it('rejects malformed drawings and duplicate session ids', () => {
    const project = fixture()
    project.data.sessions.push(project.data.sessions[0]!)
    expect(() => validateProject(project)).toThrow(/duplicate/)
    const raw = JSON.parse(JSON.stringify(fixture()))
    raw.data.sessions[0].workspaces['11-a-side'].drawings = [{ kind: 'note', points: null }]
    expect(() => validateProject(raw)).toThrow()
  })
  it('fails clearly without IndexedDB and explains quota errors', async () => {
    await expect(new IndexedDbAdapter('tactical-genius-projects:test').load()).rejects.toThrow(/IndexedDB is unavailable/)
    expect(storageErrorMessage(new DOMException('Full', 'QuotaExceededError'))).toMatch(/storage is full/i)
    expect(storageErrorMessage('unexpected')).toMatch(/could not be saved on this device/i)
  })
})
