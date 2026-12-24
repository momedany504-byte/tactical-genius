import { describe, expect, it } from 'vitest'
import { createInitialStudioState, activateFormat } from '@/store/studioState'
import { migrateProject, parseProjectJson, sanitizeLegacyScenarioInstructionTags, validateProject } from '../validation'
import type { ProjectEnvelope } from '../project'
import { IndexedDbAdapter } from '../indexedDb'
import { storageErrorMessage } from '../project'
import { createPitchConfiguration } from '@/domain'
import type { TrainingEquipmentItem } from '@/domain'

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
  it('round-trips optional training equipment and rejects invalid placed items', () => {
    const project = fixture()
    const target = project.data.sessions[0]!.workspaces['11-a-side']!
    expect(target).not.toHaveProperty('equipment')
    const items: TrainingEquipmentItem[] = [
      { id: 'eq_cone', type: 'cone', label: 'Cones', x: 0.5, y: 0.4, rotation: 45, color: '#F59E0B' },
      { id: 'eq_zone', type: 'shaded-zone', label: 'Shaded Drill Zones', x: 0.7, y: 0.6, rotation: 0, color: '#38BDF8' },
    ]
    target.equipment = items
    const loaded = validateProject(JSON.parse(JSON.stringify(project)))
    expect(loaded.data.sessions[0]!.workspaces['11-a-side']!.equipment).toEqual(items)
    expect(loaded.data.sessions[0]!.workspaces['7-a-side']).not.toHaveProperty('equipment')

    const badType = JSON.parse(JSON.stringify(project))
    badType.data.sessions[0].workspaces['11-a-side'].equipment[0].type = 'trampoline'
    expect(() => validateProject(badType)).toThrow()

    const badPosition = JSON.parse(JSON.stringify(project))
    badPosition.data.sessions[0].workspaces['11-a-side'].equipment[0].x = 1.2
    expect(() => validateProject(badPosition)).toThrow()

    const duplicate = JSON.parse(JSON.stringify(project))
    duplicate.data.sessions[0].workspaces['11-a-side'].equipment[1].id = 'eq_cone'
    expect(() => validateProject(duplicate)).toThrow(/equipment/)

    const tooMany = JSON.parse(JSON.stringify(project))
    tooMany.data.sessions[0].workspaces['11-a-side'].equipment = Array.from({ length: 121 }, (_, index) => ({
      id: `eq_${index}`, type: 'cone', label: 'Cones', x: 0.5, y: 0.5, rotation: 0, color: '#F59E0B',
    }))
    expect(() => validateProject(tooMany)).toThrow()
  })
  it('sanitizes legacy, unknown and conflicting instruction tags when loading a project', () => {
    const project = fixture()
    const workspace = project.data.sessions[0]!.workspaces['11-a-side']!
    workspace.home.lineup = Array.from({ length: 11 }, (_, index) => ({
      id: `slot_${index}`, key: `gk_${index}`, label: index === 0 ? 'GK' : 'CM', position: index === 0 ? 'GK' : 'CM', x: 0.05, y: 0.5, playerId: null,
      instruction: index === 0
        ? { duty: 'defend', tags: ['removed-legacy-tag', 'stay-narrow', 'stay-wide', 'stay-wide', 'come-short'] as never, note: 'Keep shape' }
        : { duty: 'support', tags: [], note: '' },
    }))
    expect(() => validateProject(structuredClone(project))).toThrow()
    const loaded = migrateProject(structuredClone(project))
    const slot = loaded.data.sessions[0]!.workspaces['11-a-side']!.home.lineup[0]!
    expect(slot.instruction.tags).toEqual(['stay-wide', 'come-short'])
    expect(slot.instruction.duty).toBe('defend')
    expect(slot.instruction.note).toBe('Keep shape')
    // The raw input passed by the caller is never mutated.
    expect(workspace.home.lineup[0]!.instruction.tags).toContain('removed-legacy-tag')
  })

  it('sanitizes legacy, unknown and conflicting instruction tags in saved scenarios', () => {
    const raw = {
      workspace: {
        home: { lineup: [{ instruction: { duty: 'support', tags: ['legacy-tag', 'press-aggressively', 'delay-press'], note: '' } }] },
        away: { lineup: [{ instruction: { duty: 'attack', tags: ['come-short', 'shoot-more-often', 'shoot-more-often'], note: '' } }] },
      },
      participants: [{ instruction: { duty: 'support', tags: ['legacy-tag', 'delay-press', 'press-aggressively'], note: '' } }],
    }
    const sanitized = sanitizeLegacyScenarioInstructionTags(raw)
    expect(sanitized.workspace.home.lineup[0]!.instruction.tags).toEqual(['press-aggressively'])
    expect(sanitized.workspace.away.lineup[0]!.instruction.tags).toEqual(['come-short', 'shoot-more-often'])
    expect(sanitized.participants[0]!.instruction.tags).toEqual(['press-aggressively'])
    expect(raw.workspace.home.lineup[0]!.instruction.tags).toEqual(['legacy-tag', 'press-aggressively', 'delay-press'])
  })

  it('fails clearly without IndexedDB and explains quota errors', async () => {
    await expect(new IndexedDbAdapter('tactical-genius-projects:test').load()).rejects.toThrow(/IndexedDB is unavailable/)
    expect(storageErrorMessage(new DOMException('Full', 'QuotaExceededError'))).toMatch(/storage is full/i)
    expect(storageErrorMessage('unexpected')).toMatch(/could not be saved on this device/i)
  })
})
