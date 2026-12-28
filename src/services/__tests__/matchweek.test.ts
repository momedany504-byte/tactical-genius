import { describe, expect, it } from 'vitest'
import {
  briefFocusLines,
  createMatchweek,
  matchweekToPlayerBrief,
  withMatchweekLink,
} from '@/domain'
import type { Matchweek } from '@/domain'
import { deserializeMatchweek, serializeMatchweek } from '@/services/matchweek/serialization'
import { makeProject } from '@/test/fixtures'
import { validateMatchweek, validateProject } from '@/services/persistence/validation'

const now = '2026-12-28T00:00:00.000Z'

function sample(): Matchweek {
  let week = createMatchweek(
    { opponent: 'North FC', matchDate: '2027-01-09', format: '7-a-side', status: 'planning' },
    { id: 'mwk_test', now },
  )
  week = withMatchweekLink(week, 'matchday', {
    id: 'lnk_board', kind: 'board', label: 'Derby plan', referenceId: 'ses_plan:7-a-side',
    sessionId: 'ses_plan', format: '7-a-side',
  })
  week = withMatchweekLink(week, 'matchday', {
    id: 'lnk_board', kind: 'board', label: 'Duplicate should collapse', referenceId: 'ses_plan:7-a-side',
    sessionId: 'ses_plan', format: '7-a-side',
  })
  week = {
    ...week,
    focus: { attack: '- Play through the left half-space\n- Third-man run', defense: 'Protect the middle', setPieces: '' },
    playerNotes: [{ id: 'nte_1', playerName: 'Alex Keeper', position: 'GK', task: 'Start build-up quickly', starter: true }],
  }
  week.checklist[0]!.checked = true
  return week
}

describe('Matchweek serialization and Player Brief content', () => {
  it('round-trips every persisted field and collapses duplicate timeline references', () => {
    const week = sample()
    expect(week.links.matchday).toHaveLength(1)
    expect(deserializeMatchweek(serializeMatchweek(week))).toEqual(week)
    expect(validateMatchweek(JSON.parse(JSON.stringify(week)))).toEqual(week)
  })

  it('rejects malformed dates, unknown statuses and duplicate link ids', () => {
    const week = sample()
    expect(() => validateMatchweek({ ...week, matchDate: '09/01/2027' })).toThrow()
    expect(() => validateMatchweek({ ...week, status: 'unknown' })).toThrow()
    expect(() => validateMatchweek({
      ...week,
      links: { ...week.links, matchday: [...week.links.matchday, { ...week.links.matchday[0]!, label: 'Second' }] },
    })).toThrow(/duplicate identifiers/)
  })

  it('adds Matchweeks to the existing project boundary without requiring older projects to have them', () => {
    const project = makeProject()
    expect(validateProject(project).data.matchweeks).toBeUndefined()
    project.data.matchweeks = [sample()]
    const valid = validateProject(JSON.parse(JSON.stringify(project)))
    expect(valid.data.matchweeks).toHaveLength(1)
    expect(valid.data.sessions).toHaveLength(1)
    expect(valid.data.matchweeks?.[0]?.links.matchday[0]?.referenceId).toBe('ses_plan:7-a-side')
  })

  it('builds immutable Player Brief focus bullets and a real starter summary', () => {
    const brief = matchweekToPlayerBrief(sample())
    expect(brief.focus.attack).toEqual(['Play through the left half-space', 'Third-man run'])
    expect(brief.focus.defense).toEqual(['Protect the middle'])
    expect(brief.focus.setPieces).toEqual([])
    expect(brief.players).toHaveLength(1)
    expect(brief.players[0]).toMatchObject({ playerName: 'Alex Keeper', starter: true })
    expect(briefFocusLines('• One\n\n- Two\nThree\nFour')).toEqual(['One', 'Two', 'Three'])
  })
})
