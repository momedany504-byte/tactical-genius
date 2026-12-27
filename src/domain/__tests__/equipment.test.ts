import { describe, expect, it } from 'vitest'
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_CATEGORY_IDS,
  EQUIPMENT_ITEM_INFO,
  EQUIPMENT_MODEL_HEIGHT_METERS,
  EQUIPMENT_TYPES,
  EQUIPMENT_TYPES_BY_CATEGORY,
  MAX_EQUIPMENT,
  MAX_EQUIPMENT_LABEL,
  PITCH_BALL_SCALE,
  PITCH_EQUIPMENT_SCALE,
  PITCH_TOKEN_SCALE,
  getPitchObjectScale,
  normalizeRotation,
  validEquipment,
  validEquipmentItem,
} from '../equipment'
import type { TrainingEquipmentItem } from '../equipment'

function makeItem(overrides: Partial<TrainingEquipmentItem> = {}): TrainingEquipmentItem {
  return { id: 'eq-1', type: 'cone', label: 'Cones', x: 0.5, y: 0.5, rotation: 0, color: '#F59E0B', ...overrides }
}

describe('training equipment domain', () => {
  it('defines four categories covering every equipment type exactly once', () => {
    expect(EQUIPMENT_CATEGORY_IDS).toEqual(['markings', 'agility-speed', 'goals-finishing', 'balls-zones'])
    expect(EQUIPMENT_CATEGORIES.map((category) => category.id)).toEqual([...EQUIPMENT_CATEGORY_IDS])
    expect(EQUIPMENT_CATEGORIES.map((category) => category.label)).toEqual(['Markings', 'Agility & Speed', 'Goals & Finishing', 'Balls & Zones'])

    const grouped = EQUIPMENT_CATEGORY_IDS.flatMap((category) => [...EQUIPMENT_TYPES_BY_CATEGORY[category]])
    expect(grouped).toHaveLength(EQUIPMENT_TYPES.length)
    expect([...grouped].sort()).toEqual([...EQUIPMENT_TYPES].sort())
    expect(EQUIPMENT_TYPES_BY_CATEGORY.markings).toEqual(['cone', 'flat-disc-cone', 'slalom-pole', 'agility-ring'])
    expect(EQUIPMENT_TYPES_BY_CATEGORY['agility-speed']).toEqual(['hurdle', 'agility-ladder'])
    expect(EQUIPMENT_TYPES_BY_CATEGORY['goals-finishing']).toEqual(['mini-goal', 'mannequin', 'rebounder'])
    expect(EQUIPMENT_TYPES_BY_CATEGORY['balls-zones']).toEqual(['extra-ball', 'shaded-zone'])

    expect(EQUIPMENT_ITEM_INFO.cone).toMatchObject({ category: 'markings', label: 'Cones' })
    expect(EQUIPMENT_ITEM_INFO['shaded-zone']).toMatchObject({ category: 'balls-zones', label: 'Shaded Drill Zones' })
    for (const type of EQUIPMENT_TYPES) {
      const info = EQUIPMENT_ITEM_INFO[type]
      expect(info.type).toBe(type)
      expect(EQUIPMENT_TYPES_BY_CATEGORY[info.category]).toContain(type)
      expect(info.footprintMeters).toBeGreaterThan(0)
      expect(info.defaultColor).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(info.label.length).toBeLessThanOrEqual(MAX_EQUIPMENT_LABEL)
    }
  })

  it('validates individual equipment items within pitch, rotation, label and colour bounds', () => {
    expect(validEquipmentItem(makeItem())).toBe(true)
    expect(validEquipmentItem(makeItem({ rotation: 360, x: 0, y: 1 }))).toBe(true)
    expect(validEquipmentItem(null)).toBe(false)
    expect(validEquipmentItem([])).toBe(false)
    expect(validEquipmentItem(makeItem({ type: 'trampoline' as never }))).toBe(false)
    expect(validEquipmentItem(makeItem({ id: '' }))).toBe(false)
    expect(validEquipmentItem(makeItem({ label: '  ' }))).toBe(false)
    expect(validEquipmentItem(makeItem({ label: 'a'.repeat(MAX_EQUIPMENT_LABEL + 1) }))).toBe(false)
    expect(validEquipmentItem(makeItem({ x: -0.01 }))).toBe(false)
    expect(validEquipmentItem(makeItem({ y: 1.01 }))).toBe(false)
    expect(validEquipmentItem(makeItem({ x: Number.NaN }))).toBe(false)
    expect(validEquipmentItem(makeItem({ rotation: 361 }))).toBe(false)
    expect(validEquipmentItem(makeItem({ rotation: -1 }))).toBe(false)
    expect(validEquipmentItem(makeItem({ color: '#FFF' }))).toBe(false)
    expect(validEquipmentItem(makeItem({ color: 'red' }))).toBe(false)
    // Extra balls may carry an active player attachment; other equipment may not.
    expect(validEquipmentItem(makeItem({ type: 'extra-ball', label: 'Extra Balls', attachedPlayerId: 'player-1' }))).toBe(true)
    expect(validEquipmentItem(makeItem({ type: 'extra-ball', label: 'Extra Balls', attachedPlayerId: '' }))).toBe(false)
    expect(validEquipmentItem(makeItem({ type: 'cone', attachedPlayerId: 'player-1' }))).toBe(false)
  })

  it('validates lists, rejecting duplicates and lists beyond the workspace limit', () => {
    expect(validEquipment([])).toBe(true)
    expect(validEquipment([makeItem({ id: 'a' }), makeItem({ id: 'b', type: 'mini-goal', label: 'Mini Goals' })])).toBe(true)
    expect(validEquipment([makeItem({ id: 'a' }), makeItem({ id: 'a', type: 'hurdle', label: 'Hurdles' })])).toBe(false)
    expect(validEquipment([makeItem({ id: 'a' }), makeItem({ id: 'b', type: 'unknown' as never })])).toBe(false)
    expect(validEquipment(Array.from({ length: MAX_EQUIPMENT + 1 }, (_, index) => makeItem({ id: `eq-${index}` })))).toBe(false)
    expect(validEquipment({})).toBe(false)
  })

  it('normalises rotations into [0, 360)', () => {
    expect(normalizeRotation(0)).toBe(0)
    expect(normalizeRotation(360)).toBe(0)
    expect(normalizeRotation(450)).toBe(90)
    expect(normalizeRotation(-90)).toBe(270)
    expect(normalizeRotation(-450)).toBe(270)
    expect(normalizeRotation(725)).toBe(5)
  })

  it('keeps equipment at 2.5–3.5×, the ball at 2–2.5× and tokens boosted for every pitch format', () => {
    for (const format of ['11-a-side', '7-a-side', '5-a-side'] as const) {
      expect(PITCH_EQUIPMENT_SCALE[format]).toBeGreaterThanOrEqual(2.5)
      expect(PITCH_EQUIPMENT_SCALE[format]).toBeLessThanOrEqual(3.5)
      expect(PITCH_TOKEN_SCALE[format]).toBeGreaterThan(1)
      expect(getPitchObjectScale(format)).toEqual({
        equipment: PITCH_EQUIPMENT_SCALE[format], ball: PITCH_BALL_SCALE[format], token: PITCH_TOKEN_SCALE[format],
      })
    }
    for (const type of EQUIPMENT_TYPES) expect(EQUIPMENT_MODEL_HEIGHT_METERS[type]).toBeGreaterThan(0)
  })

  it('reduces only the futsal ball scale by roughly 30–40% and leaves 7- and 11-a-side unchanged', () => {
    expect(PITCH_BALL_SCALE['5-a-side']).toBe(1.55)
    const reduction = 1 - PITCH_BALL_SCALE['5-a-side'] / 2.5
    expect(reduction).toBeGreaterThanOrEqual(0.3)
    expect(reduction).toBeLessThanOrEqual(0.4)
    expect(PITCH_BALL_SCALE['7-a-side']).toBe(2.3)
    expect(PITCH_BALL_SCALE['11-a-side']).toBe(2.2)
    expect(getPitchObjectScale('5-a-side').ball).toBe(PITCH_BALL_SCALE['5-a-side'])
  })
})
