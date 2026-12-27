import { describe, expect, it } from 'vitest'
import {
  DRILL_CARD_HEIGHT,
  DRILL_CARD_WIDTH,
  SNAPSHOT_MIN_HEIGHT,
  SNAPSHOT_MIN_WIDTH,
  containFitRect,
  coverFitRect,
  snapshotDimensions,
} from '../framing'
import {
  buildDrillCardModel,
  countDrillInventory,
  countPlacedPlayers,
  defaultDrillCardFields,
} from '../drillCard'
import { layoutPlayerChip } from '@/services/performance/videoLabels'
import type { PlayerLabelSnapshot } from '@/services/performance/videoLabels'
import type { TrainingEquipmentItem } from '@/domain'
import { makeSquads, makeWorkspace } from '@/test/fixtures'

describe('shared export framing', () => {
  it('always produces at least Full HD snapshot dimensions while preserving source aspect', () => {
    expect(snapshotDimensions(1280, 720)).toEqual({ width: 1920, height: 1080 })
    const fourThree = snapshotDimensions(800, 600)
    expect(fourThree.width).toBeGreaterThanOrEqual(SNAPSHOT_MIN_WIDTH)
    expect(fourThree.height).toBeGreaterThanOrEqual(SNAPSHOT_MIN_HEIGHT)
    expect(fourThree.width / fourThree.height).toBeCloseTo(4 / 3, 2)
    const ultraWide = snapshotDimensions(1200, 500)
    expect(ultraWide.width).toBeGreaterThanOrEqual(SNAPSHOT_MIN_WIDTH)
    expect(ultraWide.height).toBeGreaterThanOrEqual(SNAPSHOT_MIN_HEIGHT)
    expect(ultraWide.width / ultraWide.height).toBeCloseTo(2.4, 2)
    expect(snapshotDimensions(0, 0)).toEqual(expect.objectContaining({ width: 1920, height: 1080 }))
  })

  it('covers and contains without stretching and centers the overflow', () => {
    expect(coverFitRect(1600, 900, 1920, 1080)).toEqual({ left: 0, top: 0, width: 1920, height: 1080 })
    expect(containFitRect(1600, 1200, 1200, 900)).toEqual({ left: 0, top: 0, width: 1200, height: 900 })
    const letterboxed = containFitRect(1600, 900, 1000, 1000)
    expect(letterboxed.left).toBe(0)
    expect(letterboxed.top).toBeCloseTo(218.75, 2)
    expect(letterboxed.width).toBe(1000)
  })
})

function item(overrides: Partial<TrainingEquipmentItem> & Pick<TrainingEquipmentItem, 'id' | 'type'>): TrainingEquipmentItem {
  return {
    label: overrides.type,
    x: 0.5, y: 0.5, rotation: 0, color: '#F59E0B',
    ...overrides,
  } as TrainingEquipmentItem
}

describe('Auto Drill Card inventory and player counting', () => {
  it('groups by equipment type and colour, counts extra balls and expands a linked mannequin wall', () => {
    const inventory = countDrillInventory([
      item({ id: 'wall', type: 'mannequin', label: 'Training Mannequins', color: '#38BDF8', config: { count: 3, linked: true } }),
      item({ id: 'cone-a', type: 'cone', label: 'Cones', color: '#f59e0b' }),
      item({ id: 'cone-b', type: 'cone', label: 'Cones', color: '#F59E0B' }),
      item({ id: 'cone-c', type: 'cone', label: 'Cones', color: '#38bdf8' }),
      item({ id: 'ball', type: 'extra-ball', label: 'Extra Balls', color: '#F8FAFC' }),
      item({ id: 'ladder', type: 'agility-ladder', label: 'Agility Ladder', config: { rungs: 11 } }),
    ])
    expect(inventory.find((entry) => entry.type === 'mannequin')).toMatchObject({ count: 3, color: '#38BDF8' })
    expect(inventory.find((entry) => entry.type === 'cone' && entry.color === '#F59E0B')?.count).toBe(2)
    expect(inventory.find((entry) => entry.type === 'cone' && entry.color === '#38BDF8')?.count).toBe(1)
    expect(inventory.find((entry) => entry.type === 'extra-ball')?.count).toBe(1)
    expect(inventory.find((entry) => entry.type === 'agility-ladder')?.count).toBe(1)
    expect(countDrillInventory(undefined)).toEqual([])
  })

  it('counts only filled starting slots, optionally filtered to players active in the saved frame', () => {
    const workspace = makeWorkspace(makeSquads())
    workspace.home.lineup[1]!.playerId = null
    expect(countPlacedPlayers(workspace)).toEqual({ total: 21, home: 10, away: 11 })
    const active = [`${workspace.home.lineup[0]!.playerId}`, `${workspace.away.lineup[0]!.playerId}`]
    expect(countPlacedPlayers(workspace, active)).toEqual({ total: 2, home: 1, away: 1 })
    const model = buildDrillCardModel(workspace, defaultDrillCardFields('en'))
    expect(model.players.total).toBe(21)
    expect(model.inventory).toEqual([])
  })
})

function fakeMeasureContext(): CanvasRenderingContext2D {
  return {
    font: '',
    direction: 'ltr',
    textAlign: 'left',
    measureText(text: string) { return { width: text.length * 7 } },
  } as unknown as CanvasRenderingContext2D
}

function snapshot(overrides: Partial<PlayerLabelSnapshot> = {}): PlayerLabelSnapshot {
  return {
    left: 12, top: 20, width: 150, height: 46,
    text: '#10 عبد الرحمن المهاجم', name: 'عبد الرحمن المهاجم', number: '#10',
    mode: 'name-and-number', layoutDirection: 'rtl',
    fontFamily: 'sans-serif', fontSize: 14,
    numberColor: '#08130f', numberBackground: '#e8c468',
    selected: false, hovered: false, captain: true, kind: 'player',
    ...overrides,
  }
}

describe('BiDi-safe badge wrapping', () => {
  it('wraps a long mixed Arabic/captain/number pill inside all edges with no text overflow', () => {
    const ctx = fakeMeasureContext()
    const label = snapshot()
    const layout = layoutPlayerChip(ctx, label)
    expect(layout).not.toBeNull()
    expect(layout!.texts.some((entry) => entry.text === '#10')).toBe(true)
    expect(layout!.texts.some((entry) => entry.text === 'C')).toBe(true)
    expect(layout!.texts.some((entry) => entry.direction === 'rtl')).toBe(true)
    expect(layout!.pills.length).toBeGreaterThanOrEqual(2)
    for (const pill of layout!.pills) {
      expect(pill.left).toBeGreaterThanOrEqual(label.left - 0.001)
      expect(pill.top).toBeGreaterThanOrEqual(label.top - 0.001)
      expect(pill.left + pill.width).toBeLessThanOrEqual(label.left + label.width + 0.001)
      expect(pill.top + pill.height).toBeLessThanOrEqual(label.top + label.height + 0.001)
    }
    for (const text of layout!.texts) {
      ctx.font = text.font
      expect(ctx.measureText(text.text).width).toBeLessThanOrEqual(text.maxWidth + 0.001)
      expect(text.y - text.fontSize / 2).toBeGreaterThanOrEqual(label.top - 0.001)
      expect(text.y + text.fontSize / 2).toBeLessThanOrEqual(label.top + label.height + 0.001)
    }
    expect(layout!.texts.filter((entry) => entry.direction === 'rtl').length).toBeGreaterThanOrEqual(1)
  })

  it('keeps number/captain isolated LTR and preserves the card formats', () => {
    const ctx = fakeMeasureContext()
    const layout = layoutPlayerChip(ctx, snapshot({ name: 'Ali Hassan', layoutDirection: 'ltr' }))
    expect(layout!.texts.find((entry) => entry.text === '#10')?.direction).toBe('ltr')
    expect(layout!.texts.find((entry) => entry.text === 'C')?.direction).toBe('ltr')
    expect(layout!.texts.some((entry) => entry.direction === 'ltr' && entry.text.startsWith('Ali'))).toBe(true)
    expect(DRILL_CARD_WIDTH).toBeGreaterThanOrEqual(2400)
    expect(DRILL_CARD_HEIGHT).toBeGreaterThanOrEqual(3500)
  })
})
