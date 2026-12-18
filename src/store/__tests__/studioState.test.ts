import { describe, expect, it } from 'vitest'
import { DEFAULT_CAMERA_PRESET, DEFAULT_DISPLAY_QUALITY } from '@/config/studio'
import {
  MATCH_FORMAT_IDS,
  SESSION_SCHEMA_VERSION,
  createPitchConfiguration,
  validatePitchConfiguration,
} from '@/domain'
import type { MatchFormatId, SessionWorkspace } from '@/domain'
import {
  activateFormat,
  applyCameraPreset,
  applyDisplayQuality,
  applyPitchStandard,
  createDefaultTeamSetup,
  createEmptyWorkspace,
  createInitialStudioState,
  resetActiveCamera,
  selectActiveCameraPreset,
  selectActiveFormat,
  selectActiveWorkspace,
  selectCreatedFormats,
} from '../studioState'
import type { StudioState } from '../studioState'

function makeState(): StudioState {
  return createInitialStudioState({
    sessionId: 'ses_test',
    now: '2026-12-18T10:00:00.000Z',
    initialFormat: '11-a-side',
  })
}

describe('initial studio state', () => {
  it('starts a fresh in-memory session with an official 11-a-side workspace', () => {
    const state = makeState()
    expect(state.session.schemaVersion).toBe(SESSION_SCHEMA_VERSION)
    expect(state.session.id).toBe('ses_test')
    expect(state.session.activeFormat).toBe('11-a-side')
    expect(state.cameraPresetByFormat).toEqual({ '11-a-side': DEFAULT_CAMERA_PRESET })
    expect(state.cameraResetNonce).toBe(0)
    expect(state.displayQuality).toBe(DEFAULT_DISPLAY_QUALITY)

    const workspace = selectActiveWorkspace(state)
    expect(workspace.format).toBe('11-a-side')
    expect(workspace.pitch.standard).toBe('official')
    expect(workspace.pitch.dimensions).toEqual({ length: 105, width: 68 })
    expect(workspace.home.name).toBe('Home')
    expect(workspace.away.name).toBe('Away')
    expect(workspace.home.lineup).toEqual([])
    expect(workspace.away.lineup).toEqual([])
    expect(workspace.drawings).toEqual([])
    expect(selectCreatedFormats(state)).toEqual(['11-a-side'])
  })

  it('generates a prefixed session id and timestamps when none are supplied', () => {
    const state = createInitialStudioState()
    expect(state.session.id.startsWith('ses_')).toBe(true)
    expect(Number.isFinite(Date.parse(state.session.createdAt))).toBe(true)
    expect(state.session.createdAt).toBe(state.session.updatedAt)
  })

  it('creates independent default team setups with default colours', () => {
    const home = createDefaultTeamSetup('home')
    const away = createDefaultTeamSetup('away')
    expect(home.colors).not.toBe(away.colors)
    expect(home.colors.primary).toBe('#2FBF7A')
    expect(away.colors.primary).toBe('#E8EDEA')
    expect(home.squadId).toBeNull()
    expect(away.squadId).toBeNull()
    home.colors.primary = '#000000'
    expect(away.colors.primary).toBe('#E8EDEA')
  })
})

describe('format switching and workspace preservation', () => {
  it('lazily creates a valid workspace per format and never mutates previous state', () => {
    const initial = makeState()
    const seven = activateFormat(initial, '7-a-side', '2026-12-18T10:01:00.000Z')

    expect(seven).not.toBe(initial)
    expect(initial.session.activeFormat).toBe('11-a-side')
    expect(selectCreatedFormats(initial)).toEqual(['11-a-side'])
    expect(initial.session.workspaces['7-a-side']).toBeUndefined()

    expect(seven.session.activeFormat).toBe('7-a-side')
    expect(seven.session.updatedAt).toBe('2026-12-18T10:01:00.000Z')
    expect(selectCreatedFormats(seven)).toEqual(['11-a-side', '7-a-side'])
    expect(seven.session.workspaces['11-a-side']).toBe(initial.session.workspaces['11-a-side'])

    const futsal = activateFormat(seven, '5-a-side')
    expect(selectCreatedFormats(futsal)).toEqual(MATCH_FORMAT_IDS)
    for (const format of MATCH_FORMAT_IDS) {
      const workspace = futsal.session.workspaces[format]
      expect(workspace?.format).toBe(format)
      expect(workspace).toBeDefined()
      if (!workspace) continue
      expect(validatePitchConfiguration(format, workspace.pitch)).toEqual({ valid: true, errors: [] })
    }
    // Each format gets its own markings family and footprint.
    expect(futsal.session.workspaces['5-a-side']?.pitch.dimensions).toEqual({ length: 40, width: 20 })
    expect(futsal.session.workspaces['7-a-side']?.pitch.dimensions).toEqual({ length: 54.86, width: 36.58 })
    expect(futsal.session.workspaces['5-a-side']?.pitch.markings.penaltyArea.kind).toBe('arcs')
    expect(futsal.session.workspaces['7-a-side']?.pitch.markings.penaltyArea.kind).toBe('box')
    expect(futsal.session.workspaces['11-a-side']?.pitch.markings.goalArea).not.toBeNull()
    expect(futsal.session.workspaces['7-a-side']?.pitch.markings.goalArea).toBeNull()
  })

  it('returns to a previously created workspace with its exact data when switching back', () => {
    const base = makeState()
    const original = base.session.workspaces['11-a-side']
    if (!original) throw new Error('missing initial workspace')
    // Simulate edits made by later phases (team rename, a drawing, a lineup slot).
    const edited: SessionWorkspace = {
      ...original,
      home: { ...original.home, name: 'Reds', squadId: 'sqd_home' },
      away: { ...original.away, name: 'Blues' },
      drawings: [
        {
          id: 'drw_pass',
          kind: 'pass',
          style: { color: '#ffffff', lineWidthMeters: 0.2, dashed: false, opacity: 1 },
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.6, y: 0.3 },
          ],
          label: 'Switch',
          team: 'home',
          createdAt: '2026-12-18T10:02:00.000Z',
        },
      ],
    }
    const editedState: StudioState = {
      ...base,
      session: { ...base.session, workspaces: { ...base.session.workspaces, '11-a-side': edited } },
    }

    const seven = activateFormat(editedState, '7-a-side')
    const futsal = activateFormat(seven, '5-a-side')
    const backToSeven = activateFormat(futsal, '7-a-side')
    const backToEleven = activateFormat(backToSeven, '11-a-side')

    expect(backToEleven.session.workspaces['11-a-side']).toBe(edited)
    expect(backToEleven.session.workspaces['11-a-side']?.home.name).toBe('Reds')
    expect(backToEleven.session.workspaces['11-a-side']?.home.squadId).toBe('sqd_home')
    expect(backToEleven.session.workspaces['11-a-side']?.drawings).toHaveLength(1)
    expect(backToSeven.session.workspaces['7-a-side']).toBe(seven.session.workspaces['7-a-side'])
    // The other format workspaces were never rewritten.
    expect(backToEleven.session.workspaces['7-a-side']?.home.name).toBe('Home')
    expect(backToEleven.session.workspaces['5-a-side']?.format).toBe('5-a-side')
  })

  it('does not touch squad links or player data in any workspace during format switching', () => {
    const base = makeState()
    const original = base.session.workspaces['11-a-side']
    if (!original) throw new Error('missing initial workspace')
    const withSquadLinks: StudioState = {
      ...base,
      session: {
        ...base.session,
        workspaces: {
          '11-a-side': {
            ...original,
            home: { ...original.home, squadId: 'sqd_a', benchPlayerIds: ['ply_1', 'ply_2'], captainId: 'ply_1' },
            away: { ...original.away, squadId: 'sqd_b' },
          },
        },
      },
    }
    const homeBefore = withSquadLinks.session.workspaces['11-a-side']?.home
    const awayBefore = withSquadLinks.session.workspaces['11-a-side']?.away

    const after = activateFormat(activateFormat(withSquadLinks, '5-a-side'), '7-a-side')
    expect(after.session.workspaces['11-a-side']?.home).toBe(homeBefore)
    expect(after.session.workspaces['11-a-side']?.away).toBe(awayBefore)
    expect(after.session.workspaces['11-a-side']?.home.squadId).toBe('sqd_a')
    expect(after.session.workspaces['11-a-side']?.away.squadId).toBe('sqd_b')
    expect(after.session.workspaces['11-a-side']?.home.benchPlayerIds).toEqual(['ply_1', 'ply_2'])
    // Newly created workspaces start unlinked and never borrow players from another format.
    expect(after.session.workspaces['5-a-side']?.home.squadId).toBeNull()
    expect(after.session.workspaces['7-a-side']?.away.lineup).toEqual([])
  })

  it('is a no-op when activating the already active format', () => {
    const state = makeState()
    expect(activateFormat(state, '11-a-side')).toBe(state)
  })

  it('keeps workspace factories fresh so callers cannot share nested objects', () => {
    const a = createEmptyWorkspace('5-a-side')
    const b = createEmptyWorkspace('5-a-side')
    expect(a).not.toBe(b)
    expect(a.pitch).not.toBe(b.pitch)
    expect(a.home.tactics).not.toBe(b.home.tactics)
    expect(a.display).not.toBe(b.display)
    a.pitch.dimensions.length = 1
    expect(b.pitch.dimensions.length).toBe(40)
  })
})

describe('pitch standard switching', () => {
  it('rebuilds only the active pitch as a valid training configuration', () => {
    const state = activateFormat(makeState(), '7-a-side')
    const workspaceBefore = selectActiveWorkspace(state)
    const elevenBefore = state.session.workspaces['11-a-side']

    const training = applyPitchStandard(state, 'training', '2026-12-18T10:05:00.000Z')
    const workspaceAfter = selectActiveWorkspace(training)

    expect(workspaceAfter).not.toBe(workspaceBefore)
    expect(workspaceAfter.pitch.standard).toBe('training')
    expect(validatePitchConfiguration('7-a-side', workspaceAfter.pitch)).toEqual({ valid: true, errors: [] })
    expect(workspaceAfter.pitch.dimensions).toEqual({ length: 54.86, width: 36.58 })
    expect(workspaceAfter.pitch.markings.penaltyArea.kind).toBe('box')
    // Teams and other workspaces untouched.
    expect(workspaceAfter.home).toBe(workspaceBefore.home)
    expect(workspaceAfter.away).toBe(workspaceBefore.away)
    expect(training.session.workspaces['11-a-side']).toBe(elevenBefore)
    expect(training.session.updatedAt).toBe('2026-12-18T10:05:00.000Z')
    expect(state.session.workspaces['7-a-side']?.pitch.standard).toBe('official')

    const officialAgain = applyPitchStandard(training, 'official')
    expect(selectActiveWorkspace(officialAgain).pitch.standard).toBe('official')
    expect(validatePitchConfiguration('7-a-side', selectActiveWorkspace(officialAgain).pitch).valid).toBe(true)
  })

  it('supports training pitches for futsal and 11-a-side without changing marking family', () => {
    const futsal = activateFormat(makeState(), '5-a-side')
    const futsalTraining = selectActiveWorkspace(applyPitchStandard(futsal, 'training'))
    expect(futsalTraining.pitch.standard).toBe('training')
    expect(futsalTraining.pitch.markings.penaltyArea).toEqual({ kind: 'arcs', radius: 6, joinWidth: 3.16 })
    expect(futsalTraining.pitch.markings.substitutionZone).not.toBeNull()
    expect(validatePitchConfiguration('5-a-side', futsalTraining.pitch).valid).toBe(true)

    const elevenTraining = selectActiveWorkspace(applyPitchStandard(makeState(), 'training'))
    expect(elevenTraining.pitch.markings.goalArea).not.toBeNull()
    expect(elevenTraining.pitch.markings.penaltyArcRadius).toBe(9.15)
    expect(validatePitchConfiguration('11-a-side', elevenTraining.pitch).valid).toBe(true)
  })

  it('is a no-op when the requested standard is already active', () => {
    const state = makeState()
    expect(applyPitchStandard(state, 'official')).toBe(state)
    const training = applyPitchStandard(state, 'training')
    expect(applyPitchStandard(training, 'training')).toBe(training)
  })

  it('keeps the canonical spec immutable when training mode is selected', () => {
    const state = applyPitchStandard(makeState(), 'training')
    const pitch = selectActiveWorkspace(state).pitch
    pitch.dimensions.length = 12
    pitch.markings.goal.width = 99
    const fresh = createPitchConfiguration('11-a-side')
    expect(fresh.dimensions.length).toBe(105)
    expect(fresh.markings.goal.width).toBe(7.32)
  })
})

describe('camera and display state', () => {
  it('remembers a camera preset per format and restores it on return', () => {
    let state = makeState()
    expect(selectActiveCameraPreset(state)).toBe('broadcast')

    state = applyCameraPreset(state, 'tactical')
    expect(selectActiveCameraPreset(state)).toBe('tactical')
    expect(state.cameraResetNonce).toBe(1)

    state = activateFormat(state, '7-a-side')
    expect(selectActiveCameraPreset(state)).toBe('broadcast')

    state = applyCameraPreset(state, 'end-to-end')
    expect(state.cameraResetNonce).toBe(2)
    state = activateFormat(state, '5-a-side')
    expect(selectActiveCameraPreset(state)).toBe('broadcast')
    state = applyCameraPreset(state, 'touchline')

    state = activateFormat(state, '11-a-side')
    expect(selectActiveCameraPreset(state)).toBe('tactical')
    state = activateFormat(state, '7-a-side')
    expect(selectActiveCameraPreset(state)).toBe('end-to-end')
    state = activateFormat(state, '5-a-side')
    expect(selectActiveCameraPreset(state)).toBe('touchline')
  })

  it('requests a refit on every preset click and explicit reset', () => {
    const state = makeState()
    const first = applyCameraPreset(state, 'broadcast')
    const second = applyCameraPreset(first, 'broadcast')
    expect(first.cameraResetNonce).toBe(1)
    expect(second.cameraResetNonce).toBe(2)
    const reset = resetActiveCamera(second)
    expect(reset.cameraResetNonce).toBe(3)
    expect(selectActiveCameraPreset(reset)).toBe('broadcast')
  })

  it('updates display quality and returns the same state for no-op changes', () => {
    const state = makeState()
    expect(applyDisplayQuality(state, 'high')).toBe(state)
    const performance = applyDisplayQuality(state, 'performance')
    expect(performance.displayQuality).toBe('performance')
    expect(performance.session).toBe(state.session)
    expect(applyDisplayQuality(performance, 'performance')).toBe(performance)
  })

  it('exposes selectors matching the active workspace and format', () => {
    const state = activateFormat(makeState(), '5-a-side')
    expect(selectActiveFormat(state)).toBe('5-a-side')
    expect(selectActiveWorkspace(state)).toBe(state.session.workspaces['5-a-side'])
    expect(selectCreatedFormats(state)).toEqual(['11-a-side', '5-a-side'])
    const formats: MatchFormatId[] = selectCreatedFormats(state)
    expect(formats).toHaveLength(2)
  })
})
