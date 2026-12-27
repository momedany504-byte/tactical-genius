import { describe, expect, it } from 'vitest'
import { captureSimulationFrame, getDefaultFormation } from '@/domain'
import type { ClubBrandKit } from '@/domain'
import { FIXTURE_DATE, makeProject } from '@/test/fixtures'
import { createEmptyWorkspace } from '@/store/studioState'
import type { ProjectEnvelope } from '@/services/persistence/project'
import { validateWorkspaceSnapshot } from '@/services/persistence/validation'
import {
  MAX_PROJECT_FILE_BYTES, PROJECT_FILE_ACCEPT, ProjectFileError, buildProjectFile,
  importProjectFile, parseProjectFile, projectFileErrorMessage, projectForSession, serializeProjectFile,
} from '../projectFile'

function richProject(): ProjectEnvelope {
  const project = makeProject('Rich board', 'ses_rich')
  const session = project.data.sessions[0]!
  const workspace = session.workspaces['11-a-side']!
  workspace.home.colors = { ...workspace.home.colors, pattern: 'vertical-stripes', accent: '#FFCC00' }
  workspace.away.colors = { ...workspace.away.colors, pattern: 'diagonal-sash' }
  workspace.equipment = [{ id: 'eq-rich', type: 'cone', label: 'Cones', x: 0.3, y: 0.4, rotation: 30, color: '#F59E0B' }]
  workspace.tacticalLayers = [
    {
      id: 'layer-press', kind: 'press_zone',
      points: [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.6 }, { x: 0.4, y: 0.6 }],
      style: { color: '#F17878', opacity: 0.28 }, label: 'Press here', createdAt: FIXTURE_DATE,
    },
    {
      id: 'layer-shadow', kind: 'cover_shadow', points: [{ x: 0.5, y: 0.5 }], anchor: { x: 0.5, y: 0.5 },
      directionDeg: 50, angleDeg: 60, rangeMeters: 18, style: { color: '#75BDEB', opacity: 0.26 }, createdAt: FIXTURE_DATE,
    },
  ]
  workspace.simulation = { frames: [captureSimulationFrame(workspace, { id: 'kf-rich', duration: 1.5 })] }
  session.workspaces['7-a-side'] = createEmptyWorkspace('7-a-side')
  session.workspaces['5-a-side'] = createEmptyWorkspace('5-a-side')
  session.boardCategory = 'set_piece'
  session.setPieceType = 'corner_attack'

  const customFormation = {
    ...getDefaultFormation('11-a-side'), id: 'custom-rich-formation', name: 'Rich Custom Shape',
    isBuiltIn: false as const, createdAt: FIXTURE_DATE, updatedAt: FIXTURE_DATE,
  }
  project.data.formations = [customFormation]
  workspace.home.formationId = customFormation.id
  workspace.home.formationName = customFormation.name
  project.data.squads[0]!.colors = { ...project.data.squads[0]!.colors, pattern: 'horizontal-hoops' }
  const brandKit: ClubBrandKit = {
    teamName: 'Rich Club', primaryColor: '#2FBF7A', secondaryColor: '#0B1F16', coachName: 'Coach Rich',
    logoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    updatedAt: FIXTURE_DATE,
  }
  project.data.brandKit = brandKit
  return project
}

describe('lossless .json project files', () => {
  it('round-trips every Batch 1 payload field (11/7/5, kits, equipment, drawings, layers, keyframes, metadata, squads, Brand Kit)', () => {
    const project = richProject()
    const file = buildProjectFile(project)
    const text = serializeProjectFile(project)
    const parsed = parseProjectFile(text)

    expect(parsed.project).toEqual(project)
    expect(parsed.brandKit).toEqual(project.data.brandKit)
    expect(file.schemaVersion).toBe(1)
    expect(file.kind).toBe('tactical-genius-project')

    const session = parsed.project.data.sessions[0]!
    expect(Object.keys(session.workspaces).sort()).toEqual(['11-a-side', '5-a-side', '7-a-side'])
    expect(session.boardCategory).toBe('set_piece')
    expect(session.setPieceType).toBe('corner_attack')
    expect(session.workspaces['11-a-side']!.home.colors.pattern).toBe('vertical-stripes')
    expect(session.workspaces['11-a-side']!.away.colors.pattern).toBe('diagonal-sash')
    expect(parsed.project.data.squads[0]!.colors.pattern).toBe('horizontal-hoops')
    expect(parsed.project.data.formations[0]!.id).toBe('custom-rich-formation')
    expect(session.workspaces['11-a-side']!.equipment).toEqual([
      { id: 'eq-rich', type: 'cone', label: 'Cones', x: 0.3, y: 0.4, rotation: 30, color: '#F59E0B' },
    ])
    expect(session.workspaces['11-a-side']!.drawings).toHaveLength(1)
    const layers = session.workspaces['11-a-side']!.tacticalLayers!
    expect(layers.map((layer) => layer.kind)).toEqual(['press_zone', 'cover_shadow'])
    expect(layers[0]!.label).toBe('Press here')
    expect(layers[1]).toMatchObject({ directionDeg: 50, angleDeg: 60, rangeMeters: 18 })
    expect(session.workspaces['11-a-side']!.simulation?.frames).toHaveLength(1)
    expect(session.workspaces['11-a-side']!.simulation?.frames[0]!.id).toBe('kf-rich')
    expect(parsed.project.data.brandKit).toMatchObject({ teamName: 'Rich Club', coachName: 'Coach Rich' })
    expect(parsed.project.data.brandKit!.logoDataUrl).toMatch(/^data:image\/png;base64,/)
    // The layout locations remain serialisable without touching player positions.
    expect(() => validateWorkspaceSnapshot(session.workspaces['11-a-side']!)).not.toThrow()
  })

  it('exports a single board with only the squads/formations it references and retains the Brand Kit', () => {
    const project = richProject()
    const single = projectForSession(project, 'ses_rich')
    expect(single.data.sessions).toHaveLength(1)
    expect(single.data.sessions[0]!.id).toBe('ses_rich')
    expect(single.data.squads).toHaveLength(2)
    expect(single.data.formations).toHaveLength(1)
    expect(single.data.brandKit?.teamName).toBe('Rich Club')
    expect(parseProjectFile(serializeProjectFile(single)).project).toEqual(single)
  })

  it('uses the mobile-friendly input accept list', () => {
    expect(PROJECT_FILE_ACCEPT).toBe('.json,application/json,text/plain')
  })

  it('rejects malformed JSON, oversized files, unsupported versions, incomplete data and invalid types', () => {
    const project = richProject()
    const base = JSON.parse(serializeProjectFile(project)) as Record<string, unknown>

    expect(() => parseProjectFile('{not json')).toThrowError(ProjectFileError)
    try { parseProjectFile('{not json') } catch (error) { expect((error as ProjectFileError).code).toBe('invalid-json') }

    try { parseProjectFile(JSON.stringify(base), { byteLength: MAX_PROJECT_FILE_BYTES + 1 }) } catch (error) {
      expect((error as ProjectFileError).code).toBe('too-large')
    }
    expect(() => parseProjectFile(JSON.stringify({ ...base, schemaVersion: 2 }))).toThrowError(/unsupported|unsupported version/i)
    try { parseProjectFile(JSON.stringify({ ...base, schemaVersion: 2 })) } catch (error) { expect((error as ProjectFileError).code).toBe('unsupported-version') }

    try { parseProjectFile(JSON.stringify({ ...base, project: { schemaVersion: 1, data: {} } })) } catch (error) {
      expect((error as ProjectFileError).code).toBe('incomplete')
    }
    const badType = structuredClone(base) as { project: ProjectEnvelope }
    // Structural type tampering must be rejected by the explicit allowlist validator.
    ;(badType.project.data.sessions[0] as unknown as Record<string, unknown>).name = 42
    try { parseProjectFile(JSON.stringify(badType)) } catch (error) { expect((error as ProjectFileError).code).toBe('invalid-structure') }

    const svgBrandKit = { ...structuredClone(base), brandKit: { ...(base.brandKit as ClubBrandKit), logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' } }
    try { parseProjectFile(JSON.stringify(svgBrandKit)) } catch (error) { expect((error as ProjectFileError).code).toBe('invalid-structure') }

    const extraField = { ...structuredClone(base), unexpected: true }
    try { parseProjectFile(JSON.stringify(extraField)) } catch (error) { expect((error as ProjectFileError).code).toBe('invalid-structure') }

    expect(projectFileErrorMessage('invalid-json', 'en')).toContain('not valid JSON')
    expect(projectFileErrorMessage('invalid-json', 'ar')).toMatch(/JSON/)
    expect(projectFileErrorMessage('too-large', 'en')).toContain('5 MB')
    expect(projectFileErrorMessage('unsupported-version', 'ar')).toMatch(/إصدار/)
  })

  it('appends a conflicting board with a fresh ID and localized (Imported)/(مستورد) title instead of overwriting', () => {
    const incomingText = serializeProjectFile(richProject())
    const existing = makeProject('Existing local board', 'ses_rich')
    const before = structuredClone(existing)

    const english = importProjectFile(incomingText, existing, { language: 'en' })
    expect(english.project.data.sessions).toHaveLength(2)
    expect(english.project.data.sessions.find((session) => session.id === 'ses_rich')?.name).toBe('Existing local board')
    const importedEn = english.project.data.sessions.find((session) => session.id !== 'ses_rich')!
    expect(importedEn.name).toBe('Rich board (Imported)')
    expect(importedEn.id).not.toBe('ses_rich')

    const arabic = importProjectFile(incomingText, existing, { language: 'ar' })
    expect(arabic.project.data.sessions.find((session) => session.id !== 'ses_rich')?.name).toBe('Rich board (مستورد)')
    // Import never mutates or wipes existing data.
    expect(existing).toEqual(before)
    expect(arabic.project.data.sessions.find((session) => session.id === 'ses_rich')).toEqual(before.data.sessions[0])

    // Without an ID conflict the imported board keeps its original ID.
    const noConflict = importProjectFile(incomingText, makeProject('Another board', 'ses_other'), { language: 'en' })
    expect(noConflict.project.data.sessions.find((session) => session.id === 'ses_rich')?.name).toBe('Rich board')
    expect(noConflict.project.data.sessions.some((session) => session.name.endsWith('(Imported)'))).toBe(false)
  })

  it('remaps conflicting squads, players and formations without dangling lineup references', () => {
    const incomingText = serializeProjectFile(richProject())
    // Same IDs as the imported squads/players, but different squad content.
    const existing = makeProject('Existing local board', 'ses_other')
    existing.data.squads[0]!.name = 'Different local squad'
    existing.data.formations = [{
      ...getDefaultFormation('11-a-side'), id: 'custom-rich-formation', name: 'Existing custom shape',
      isBuiltIn: false as const, createdAt: FIXTURE_DATE, updatedAt: FIXTURE_DATE,
    }]
    const result = importProjectFile(incomingText, existing, { language: 'en' })
    const imported = result.project.data.sessions.find((session) => session.id === 'ses_rich')!
    const importedSquad = result.project.data.squads.find((squad) => squad.name === 'home test squad')
    expect(importedSquad).toBeDefined()
    expect(existing.data.squads.find((squad) => squad.id === 'squad-home')?.name).toBe('Different local squad')
    const homeTeam = imported.workspaces['11-a-side']!.home
    expect(homeTeam.squadId).toBe(importedSquad!.id)
    expect(homeTeam.lineup.every((slot) => slot.playerId === null || importedSquad!.players.some((player) => player.id === slot.playerId))).toBe(true)
    expect(imported.workspaces['11-a-side']!.home.formationId).not.toBe('custom-rich-formation')
    expect(result.project.data.formations.some((formation) => formation.id === imported.workspaces['11-a-side']!.home.formationId)).toBe(true)
  })

  it('rejects an invalid import without changing the existing project', () => {
    const existing = makeProject('Existing local board', 'ses_rich')
    const before = structuredClone(existing)
    expect(() => importProjectFile('{broken', existing, { language: 'en' })).toThrowError(ProjectFileError)
    expect(existing).toEqual(before)
  })
})
