import { describe, expect, it } from 'vitest'
import { MATCH_FORMATS } from '../format'
import { validateFormation } from '../formation'
import {
  BUILT_IN_FORMATIONS,
  BUILT_IN_FORMATION_COUNTS,
  cloneFormationSlots,
  getBuiltInFormation,
  getBuiltInFormations,
  getDefaultFormation,
  isBuiltInFormationId,
  isFormationForFormat,
} from '../formationPresets'

describe('built-in formation presets', () => {
  it('ships 16 eleven-a-side, 5 seven-a-side and 5 futsal presets (26 total)', () => {
    expect(inventory()).toEqual({ '11-a-side': 16, '7-a-side': 5, '5-a-side': 5 })
    expect(BUILT_IN_FORMATIONS).toHaveLength(26)
    expect(new Set(BUILT_IN_FORMATIONS.map((formation) => formation.id)).size).toBe(26)
    expect(new Set(BUILT_IN_FORMATIONS.map((formation) => formation.name)).size).toBe(26)
    for (const format of Object.keys(MATCH_FORMATS) as (keyof typeof MATCH_FORMATS)[]) {
      expect(getBuiltInFormations(format)).toHaveLength(BUILT_IN_FORMATION_COUNTS[format])
    }
  })

  it('every preset passes the domain formation validator for its format', () => {
    for (const formation of BUILT_IN_FORMATIONS) {
      const playersPerTeam = MATCH_FORMATS[formation.format].playersPerTeam
      expect(formation.slots).toHaveLength(playersPerTeam)
      expect(validateFormation(formation, playersPerTeam), formation.id).toEqual({
        valid: true,
        errors: [],
      })
      expect(formation.isBuiltIn).toBe(true)
      expect(formation.name.trim()).not.toBe('')
      expect(formation.description.trim()).not.toBe('')
      expect(formation.id).toMatch(/^builtin-/)
    }
  })

  it('places exactly one goalkeeper deep on the pitch and keeps every slot inside the pitch', () => {
    for (const formation of BUILT_IN_FORMATIONS) {
      const keepers = formation.slots.filter((slot) => slot.position === 'GK')
      expect(keepers, formation.id).toHaveLength(1)
      expect(keepers[0]!.key).toBe('gk')
      expect(keepers[0]!.x).toBeLessThan(0.1)
      expect(keepers[0]!.y).toBeCloseTo(0.5, 5)
      for (const slot of formation.slots) {
        expect(slot.x, `${formation.id}.${slot.key}`).toBeGreaterThanOrEqual(0)
        expect(slot.x).toBeLessThanOrEqual(1)
        expect(slot.y).toBeGreaterThanOrEqual(0)
        expect(slot.y).toBeLessThanOrEqual(1)
        expect(slot.key).toBe(slot.key.trim().toLowerCase())
      }
    }
  })

  it('orders 11-a-side outfield lines progressively from defence to attack', () => {
    const shapeOf = (name: string): number[] => {
      const formation = BUILT_IN_FORMATIONS.find((candidate) => candidate.name === name)
      expect(formation, `missing preset ${name}`).toBeDefined()
      const xs = formation!.slots
        .filter((slot) => slot.position !== 'GK')
        .map((slot) => slot.x)
        .sort((a, b) => a - b)
      const lines: number[] = []
      let lineStart = -1
      for (const x of xs) {
        if (lineStart < 0 || x - lineStart > 0.1) {
          lines.push(1)
          lineStart = x
        } else {
          lines[lines.length - 1] = (lines[lines.length - 1] ?? 0) + 1
        }
      }
      return lines
    }
    // The shape name matches the defensive-to-attacking line counts.
    const cases: [string, number[]][] = [
      ['4-3-3', [4, 3, 3]],
      ['4-2-3-1', [4, 2, 3, 1]],
      ['4-4-2', [4, 4, 2]],
      ['4-1-4-1', [4, 1, 4, 1]],
      ['3-5-2', [3, 5, 2]],
      ['3-4-3', [3, 4, 3]],
      ['5-3-2', [5, 3, 2]],
      ['4-2-2-2', [4, 2, 2, 2]],
    ]
    for (const [name, expected] of cases) {
      expect(shapeOf(name), name).toEqual(expected)
    }
  })

  it('returns the first built-in preset of a format as default', () => {
    expect(getDefaultFormation('11-a-side').name).toBe('4-3-3')
    expect(getDefaultFormation('7-a-side').name).toBe('2-3-1')
    expect(getDefaultFormation('5-a-side').name).toBe('2-2')
    expect(getDefaultFormation('11-a-side').format).toBe('11-a-side')
  })

  it('looks presets up by id and format and flags built-ins', () => {
    const fourFourTwo = getBuiltInFormation('builtin-11-4-4-2')
    expect(fourFourTwo?.name).toBe('4-4-2')
    expect(getBuiltInFormation('frm_missing')).toBeNull()
    expect(isBuiltInFormationId('builtin-11-4-4-2')).toBe(true)
    expect(isBuiltInFormationId('frm_custom')).toBe(false)
    expect(isFormationForFormat(getDefaultFormation('7-a-side'), '7-a-side')).toBe(true)
    expect(isFormationForFormat(getDefaultFormation('7-a-side'), '11-a-side')).toBe(false)
  })

  it('hands out independent slot copies so editors never mutate the presets', () => {
    const formation = getDefaultFormation('11-a-side')
    const copy = cloneFormationSlots(formation)
    expect(copy).not.toBe(formation.slots)
    expect(copy[0]).not.toBe(formation.slots[0])
    copy[0]!.x = 0.99
    expect(getDefaultFormation('11-a-side').slots[0]!.x).toBe(0.05)
    expect(cloneFormationSlots(formation)[0]).toEqual(formation.slots[0])
  })
})

function inventory(): Record<string, number> {
  return {
    '11-a-side': getBuiltInFormations('11-a-side').length,
    '7-a-side': getBuiltInFormations('7-a-side').length,
    '5-a-side': getBuiltInFormations('5-a-side').length,
  }
}
