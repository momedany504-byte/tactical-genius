import { describe, expect, it } from 'vitest'
import { createId, nowIso } from '@/lib/id'
import {
  DRAWING_KINDS,
  DRAWING_KIND_INFO,
  DEFAULT_TEAM_TACTICS,
  PLAYER_INSTRUCTION_TAGS,
  PLAYER_INSTRUCTION_TAG_LABELS,
  isZoneDrawing,
} from '../tactics'
import { PLAYER_LABEL_MODES, isValidShirtNumber } from '../player'

describe('tactical drawing catalogue', () => {
  it('covers every required drawing tool', () => {
    expect(DRAWING_KINDS).toEqual([
      'pass',
      'movement',
      'run',
      'defensive-line',
      'pressing-zone',
      'tactical-area',
      'freehand',
      'note',
    ])
  })

  it('defines valid anchor-point minimums and geometry shapes', () => {
    for (const kind of DRAWING_KINDS) {
      const info = DRAWING_KIND_INFO[kind]
      expect(info.label.length).toBeGreaterThan(0)
      expect(info.minPoints).toBeGreaterThanOrEqual(1)
      expect(['path', 'zone', 'note']).toContain(info.shape)
    }
    expect(DRAWING_KIND_INFO.pass.minPoints).toBe(2)
    expect(DRAWING_KIND_INFO['pressing-zone'].minPoints).toBe(3)
    expect(DRAWING_KIND_INFO['tactical-area'].minPoints).toBe(3)
    expect(DRAWING_KIND_INFO.note.minPoints).toBe(1)
  })

  it('identifies zone drawings', () => {
    const zones = DRAWING_KINDS.filter(isZoneDrawing)
    expect(zones).toEqual(['pressing-zone', 'tactical-area'])
  })
})

describe('instructions and player enums', () => {
  it('has a human-readable label for every instruction tag', () => {
    for (const tag of PLAYER_INSTRUCTION_TAGS) {
      expect(PLAYER_INSTRUCTION_TAG_LABELS[tag].length).toBeGreaterThan(0)
    }
  })

  it('defaults team tactics to a balanced setup', () => {
    expect(DEFAULT_TEAM_TACTICS).toMatchObject({
      mentality: 'balanced',
      pressing: 'mid',
      width: 'normal',
      defensiveLine: 'mid',
    })
  })

  it('exposes all three player label display modes', () => {
    expect(PLAYER_LABEL_MODES).toEqual(['number', 'name', 'name-and-number'])
  })

  it('validates shirt numbers', () => {
    expect(isValidShirtNumber(1)).toBe(true)
    expect(isValidShirtNumber(99)).toBe(true)
    expect(isValidShirtNumber(0)).toBe(false)
    expect(isValidShirtNumber(100)).toBe(false)
    expect(isValidShirtNumber(7.5)).toBe(false)
  })
})

describe('entity ids', () => {
  it('creates prefixed, unique ids', () => {
    const first = createId('player')
    const second = createId('player')
    expect(first).toMatch(/^ply_/)
    expect(second).toMatch(/^ply_/)
    expect(first).not.toBe(second)
    expect(createId('formation')).toMatch(/^frm_/)
  })

  it('produces ISO-8601 timestamps', () => {
    expect(Number.isNaN(Date.parse(nowIso()))).toBe(false)
  })
})
