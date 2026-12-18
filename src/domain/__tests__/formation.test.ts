import { describe, expect, it } from 'vitest'
import type { Formation, FormationSlot } from '../formation'
import { validateFormation } from '../formation'

function slot(key: string, x: number, y: number): FormationSlot {
  return { key, label: key.toUpperCase(), position: 'CM', x, y }
}

function sevenAsideFormation(slots: FormationSlot[]): Formation {
  return {
    id: 'frm_test',
    name: 'Test 2-3-1',
    format: '7-a-side',
    description: 'Test formation',
    slots,
    isBuiltIn: false,
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  }
}

const VALID_SLOTS = [
  slot('gk', 0.06, 0.5),
  slot('lb', 0.25, 0.2),
  slot('rb', 0.25, 0.8),
  slot('lm', 0.5, 0.2),
  slot('cm', 0.5, 0.5),
  slot('rm', 0.5, 0.8),
  slot('st', 0.78, 0.5),
]

describe('formation validation', () => {
  it('accepts a custom formation with the right number of valid slots', () => {
    expect(validateFormation(sevenAsideFormation(VALID_SLOTS), 7)).toEqual({ valid: true, errors: [] })
  })

  it('rejects a formation with the wrong number of slots for its format', () => {
    const result = validateFormation(sevenAsideFormation(VALID_SLOTS.slice(0, 6)), 7)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/exactly 7 slots/)
  })

  it('rejects duplicate slot keys', () => {
    const duplicate = [...VALID_SLOTS.slice(0, 6), slot('st', 0.8, 0.5), slot('st', 0.82, 0.5)]
    const result = validateFormation(sevenAsideFormation(duplicate), 7)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/Duplicate slot key "st"/)
  })

  it('rejects coordinates outside the normalised pitch', () => {
    const outOfBounds = [...VALID_SLOTS.slice(0, 6), slot('st', 1.2, -0.1)]
    const result = validateFormation(sevenAsideFormation(outOfBounds), 7)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/x must be between 0 and 1/)
    expect(result.errors.join(' ')).toMatch(/y must be between 0 and 1/)
  })

  it('rejects blank names, labels, and non-finite coordinates', () => {
    const broken = [...VALID_SLOTS.slice(0, 6), { ...slot('', 0.5, 0.5), label: ' ', x: Number.NaN }]
    const formation = { ...sevenAsideFormation(broken), name: '   ' }
    const result = validateFormation(formation, 7)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/name is required/)
    expect(result.errors.join(' ')).toMatch(/non-empty key/)
    expect(result.errors.join(' ')).toMatch(/needs a label/)
    expect(result.errors.join(' ')).toMatch(/x must be between/)
  })
})
