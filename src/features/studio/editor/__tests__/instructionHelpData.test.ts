import { describe, expect, it } from 'vitest'
import { PLAYER_DUTY_OPTIONS, PLAYER_INSTRUCTION_TAGS, PLAYER_INSTRUCTION_TAG_GROUPS, PLAYER_INSTRUCTION_TAG_LABELS } from '@/domain'
import { translate } from '@/services/localization'
import { PLAYER_INSTRUCTION_HELP } from '../instructionHelpData'

const ARABIC = /[\u0600-\u06FF]/

describe('player instruction help and localization', () => {
  it('provides bilingual help for every duty and instruction tag', () => {
    const keys = [...PLAYER_DUTY_OPTIONS.map((option) => option.value), ...PLAYER_INSTRUCTION_TAGS]
    expect(Object.keys(PLAYER_INSTRUCTION_HELP).sort()).toEqual([...keys].sort())
    for (const key of keys) {
      const copy = PLAYER_INSTRUCTION_HELP[key]
      expect(copy.label.length, key).toBeGreaterThan(0)
      expect(copy.en, key).toMatch(/[A-Za-z]/)
      expect(copy.ar, key).toMatch(ARABIC)
    }
    for (const tag of PLAYER_INSTRUCTION_TAGS) {
      expect(PLAYER_INSTRUCTION_HELP[tag].label).toBe(PLAYER_INSTRUCTION_TAG_LABELS[tag])
    }
  })

  it('localizes every instruction category header into Arabic', () => {
    for (const label of PLAYER_INSTRUCTION_TAG_GROUPS.map((group) => group.label)) {
      const value = translate(label, 'ar')
      expect(value, `missing Arabic for "${label}"`).not.toBe(label)
      expect(value, `"${label}" has no Arabic script`).toMatch(ARABIC)
      expect(translate(label, 'en')).toBe(label)
    }
  })

  it('localizes every duty label, instruction label and editor note into Arabic', () => {
    const labels = [
      ...PLAYER_DUTY_OPTIONS.map((option) => option.label),
      ...PLAYER_INSTRUCTION_TAGS.map((tag) => PLAYER_INSTRUCTION_TAG_LABELS[tag]),
    ]
    for (const label of new Set(labels)) {
      const value = translate(label, 'ar')
      expect(value, `missing Arabic for "${label}"`).not.toBe(label)
      expect(value, `"${label}" has no Arabic script`).toMatch(ARABIC)
      expect(translate(label, 'en'), `English must stay unchanged for "${label}"`).toBe(label)
    }
    for (const key of [
      'Reset',
      'Reset player instructions',
      'Conflicting instructions turn each other off automatically.',
      'Changes apply to Auto Match Simulation runs. Saved Studio keyframes are not overwritten.',
      'Bilingual, format-aware instructions: 11-a-side, 7-a-side and 5-a-side futsal.',
      'Player instruction edits affect new Auto Match Simulation runs; saved Studio keyframes are never overwritten.',
      'Player instructions updated. Run simulation to preview the new plan.',
    ]) {
      const value = translate(key, 'ar')
      expect(value, `missing Arabic for "${key}"`).not.toBe(key)
      expect(value, `"${key}" has no Arabic script`).toMatch(ARABIC)
    }
  })
})
