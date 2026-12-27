import { beforeEach, describe, expect, it } from 'vitest'
import {
  KIT_PATTERNS,
  kitAccentOf,
  kitPatternOf,
  validateSquadDraft,
} from '@/domain'
import { emptySquadDraft } from '@/features/squads/squadUi'
import { createInitialStudioState } from '../studioState'
import { useStudioStore } from '../studioStore'

describe('studio player representation and kit customization', () => {
  beforeEach(() => useStudioStore.setState(createInitialStudioState()))

  it('defaults to 3D and switches between 3D and discs without touching the saved board', () => {
    const state = useStudioStore.getState()
    expect(state.playerRepresentation).toBe('3d')
    const before = structuredClone(state.session)
    state.setPlayerRepresentation('discs')
    expect(useStudioStore.getState().playerRepresentation).toBe('discs')
    expect(useStudioStore.getState().session).toEqual(before)
    // Setting the same mode is a no-op; invalid values are rejected.
    useStudioStore.getState().setPlayerRepresentation('discs')
    expect(useStudioStore.getState().playerRepresentation).toBe('discs')
    useStudioStore.getState().setPlayerRepresentation('cones' as never)
    expect(useStudioStore.getState().playerRepresentation).toBe('discs')
  })

  it('initializes an explicit player representation option for tests and embeds', () => {
    expect(createInitialStudioState({ playerRepresentation: 'discs' }).playerRepresentation).toBe('discs')
    expect(createInitialStudioState().playerRepresentation).toBe('3d')
  })

  it('offers the eight kit patterns and defaults legacy kits to solid with the trim accent', () => {
    expect(KIT_PATTERNS).toHaveLength(8)
    expect(KIT_PATTERNS.map((pattern) => pattern.id)).toEqual([
      'solid', 'vertical-stripes', 'horizontal-hoops', 'halves',
      'diagonal-sash', 'contrast-sleeves', 'chevron', 'checkered',
    ])
    expect(kitPatternOf({})).toBe('solid')
    expect(kitPatternOf({ pattern: 'not-a-pattern' as never })).toBe('solid')
    expect(kitAccentOf({ secondary: '#0B1F16' })).toBe('#0B1F16')
    expect(kitAccentOf({ secondary: '#0B1F16', accent: '#F59E0B' })).toBe('#F59E0B')
    expect(kitAccentOf({ secondary: '#0B1F16', accent: 'oops' })).toBe('#0B1F16')
  })

  it('serializes arbitrary custom colours and the chosen pattern through squad creation', () => {
    const draft = {
      ...emptySquadDraft(),
      name: 'Pattern FC',
      shortName: 'PAT',
      colors: {
        primary: '#123ABC',
        secondary: '#010203',
        goalkeeper: '#FEDCBA',
        accent: '#FF00AA',
        pattern: 'diagonal-sash' as const,
      },
    }
    expect(validateSquadDraft(draft, []).valid).toBe(true)
    expect(validateSquadDraft({ ...draft, colors: { ...draft.colors, accent: 'blue' } }, []).valid).toBe(false)
    const id = useStudioStore.getState().createSquad(draft)
    expect(id).toBeTruthy()
    const saved = useStudioStore.getState().squads.find((squad) => squad.id === id)
    expect(saved?.colors).toEqual(draft.colors)
    expect(saved?.colors.pattern).toBe('diagonal-sash')
    expect(saved?.colors.accent).toBe('#FF00AA')
  })
})
