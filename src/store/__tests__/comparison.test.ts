import { describe, expect, it } from 'vitest'
import {
  copyPlanAToPlanB,
  createInitialStudioState,
  enableComparison,
  replaceEditingWorkspace,
  selectEditingWorkspace,
  setComparisonLabel,
  swapComparisonPlans,
} from '../studioState'

const now = '2026-12-28T00:00:00.000Z'

describe('Tactical Studio Plan A/B comparison', () => {
  it('clones Plan A into an independent Plan B and edits only the active side', () => {
    let state = enableComparison(createInitialStudioState({ initialFormat: '7-a-side', sessionId: 'compare-test', now }))
    const format = '7-a-side'
    const originalA = state.session.workspaces[format]!
    const originalB = state.session.comparisons![format]!.planB
    expect(originalB).toEqual(originalA)
    expect(originalB).not.toBe(originalA)
    expect(originalB).not.toBe(state.session.workspaces[format])

    const editedB = {
      ...selectEditingWorkspace({ ...state, compareSide: 'b' }),
      home: {
        ...selectEditingWorkspace({ ...state, compareSide: 'b' }).home,
        tactics: { ...selectEditingWorkspace({ ...state, compareSide: 'b' }).home.tactics, notes: 'Against high press' },
      },
    }
    state = replaceEditingWorkspace({ ...state, compareSide: 'b' }, editedB, now)
    expect(state.session.workspaces[format]!.home.tactics.notes).toBe(originalA.home.tactics.notes)
    expect(state.session.comparisons![format]!.planB.home.tactics.notes).toBe('Against high press')
    expect(selectEditingWorkspace({ ...state, compareSide: 'a' })).toBe(state.session.workspaces[format])
  })

  it('copies the latest Plan A over Plan B without aliasing and swaps both content and labels', () => {
    let state = enableComparison(createInitialStudioState({ initialFormat: '5-a-side', sessionId: 'copy-test', now }))
    const format = '5-a-side'
    state = setComparisonLabel(state, 'a', 'Build-up vs 4-4-2', now)
    state = setComparisonLabel(state, 'b', 'Against High Press', now)
    state = {
      ...state,
      session: {
        ...state.session,
        workspaces: {
          ...state.session.workspaces,
          [format]: {
            ...state.session.workspaces[format]!,
            home: { ...state.session.workspaces[format]!.home, name: 'Changed A' },
          },
        },
      },
    }
    state = copyPlanAToPlanB(state, now)
    expect(state.session.comparisons![format]!.planB.home.name).toBe('Changed A')
    expect(state.session.comparisons![format]!.planB).not.toBe(state.session.workspaces[format])
    expect(state.session.comparisons![format]!.aLabel).toBe('Build-up vs 4-4-2')
    expect(state.session.comparisons![format]!.bLabel).toBe('Against High Press')

    const beforeAB = structuredClone(state.session.workspaces[format]!)
    const beforeB = structuredClone(state.session.comparisons![format]!.planB)
    state = swapComparisonPlans(state, now)
    expect(state.session.workspaces[format]).toEqual(beforeB)
    expect(state.session.comparisons![format]!.planB).toEqual(beforeAB)
    expect(state.session.comparisons![format]!.aLabel).toBe('Against High Press')
    expect(state.session.comparisons![format]!.bLabel).toBe('Build-up vs 4-4-2')
  })
})
