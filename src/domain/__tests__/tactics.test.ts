import { describe, expect, it } from 'vitest'
import { createId, nowIso } from '@/lib/id'
import {
  DRAWING_KINDS,
  DRAWING_KIND_INFO,
  DEFAULT_TEAM_TACTICS,
  GOALKEEPER_ONLY_INSTRUCTION_TAGS,
  PLAYER_INSTRUCTION_CONFLICTS,
  PLAYER_INSTRUCTION_TAGS,
  PLAYER_INSTRUCTION_TAG_GROUPS,
  PLAYER_INSTRUCTION_TAG_LABELS,
  conflictingInstructionTags,
  isGoalkeeperOnlyInstructionTag,
  isZoneDrawing,
  resolvePlayerInstructionTags,
  togglePlayerInstructionTag,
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
  it('defines 35 unique instruction tags with human-readable labels', () => {
    expect(PLAYER_INSTRUCTION_TAGS).toHaveLength(35)
    expect(new Set(PLAYER_INSTRUCTION_TAGS).size).toBe(35)
    for (const tag of PLAYER_INSTRUCTION_TAGS) {
      expect(PLAYER_INSTRUCTION_TAG_LABELS[tag].length).toBeGreaterThan(0)
    }
  })

  it('organizes all 35 instruction tags into five exclusive coach-facing categories', () => {
    expect(PLAYER_INSTRUCTION_TAG_GROUPS).toHaveLength(5)
    expect(PLAYER_INSTRUCTION_TAG_GROUPS.map((group) => group.id)).toEqual([
      'movement-positioning', 'attacking-runs', 'on-the-ball-passing', 'pressing-defending', 'goalkeeper',
    ])
    expect(PLAYER_INSTRUCTION_TAG_GROUPS.map((group) => group.label)).toEqual([
      'Movement & Positioning', 'Attacking Runs', 'On the Ball & Passing', 'Pressing & Defending', 'Goalkeeper',
    ])
    const grouped = PLAYER_INSTRUCTION_TAG_GROUPS.flatMap((group) => [...group.tags])
    expect(grouped).toHaveLength(PLAYER_INSTRUCTION_TAGS.length)
    expect(new Set(grouped).size).toBe(PLAYER_INSTRUCTION_TAGS.length)
    expect([...grouped].sort()).toEqual([...PLAYER_INSTRUCTION_TAGS].sort())
    for (const tag of PLAYER_INSTRUCTION_TAGS) {
      expect(grouped.filter((item) => item === tag), tag).toHaveLength(1)
    }
    for (const group of PLAYER_INSTRUCTION_TAG_GROUPS) expect(group.tags.length).toBeGreaterThan(0)
    // The category metadata is presentation only: canonical tag order is unchanged.
    expect(PLAYER_INSTRUCTION_TAGS).toHaveLength(35)
  })

  it('marks only goalkeeper-specific tags as goalkeeper-only', () => {
    expect([...GOALKEEPER_ONLY_INSTRUCTION_TAGS]).toEqual(['sweeper-keeper', 'fly-keeper-join-build-up'])
    for (const tag of PLAYER_INSTRUCTION_TAGS) {
      expect(isGoalkeeperOnlyInstructionTag(tag)).toBe(tag === 'sweeper-keeper' || tag === 'fly-keeper-join-build-up')
    }
  })

  it('resolves unknown, duplicate and conflicting tags deterministically in canonical order', () => {
    expect(resolvePlayerInstructionTags(['legacy-unknown-tag', 'stay-narrow', 'stay-wide', 'stay-wide', 42, null])).toEqual(['stay-wide'])
    expect(resolvePlayerInstructionTags(['direct-passing', 'shorter-passing'])).toEqual(['shorter-passing'])
    expect(resolvePlayerInstructionTags(['shorter-passing', 'direct-passing'])).toEqual(['shorter-passing'])
    expect(resolvePlayerInstructionTags(['delay-press', 'press-aggressively'])).toEqual(['press-aggressively'])
    expect(resolvePlayerInstructionTags(['shoot-more-often', 'come-short'])).toEqual(['come-short', 'shoot-more-often'])
    expect(resolvePlayerInstructionTags([])).toEqual([])
    for (const [winner, loser] of PLAYER_INSTRUCTION_CONFLICTS) {
      expect(PLAYER_INSTRUCTION_TAGS).toContain(winner)
      expect(PLAYER_INSTRUCTION_TAGS).toContain(loser)
      expect(conflictingInstructionTags(winner)).toContain(loser)
      expect(conflictingInstructionTags(loser)).toContain(winner)
      expect(resolvePlayerInstructionTags([loser, winner])).toEqual([winner])
      expect(resolvePlayerInstructionTags([winner, loser])).toEqual([winner])
    }
  })

  it('toggles tags and switches conflicting instructions off', () => {
    expect(togglePlayerInstructionTag([], 'stay-wide', true)).toEqual(['stay-wide'])
    expect(togglePlayerInstructionTag(['stay-wide'], 'stay-wide', true)).toEqual(['stay-wide'])
    expect(togglePlayerInstructionTag(['stay-wide'], 'stay-wide', false)).toEqual([])
    expect(togglePlayerInstructionTag(['stay-wide'], 'stay-narrow', true)).toEqual(['stay-narrow'])
    expect(togglePlayerInstructionTag(['stay-narrow'], 'stay-wide', true)).toEqual(['stay-wide'])
    expect(togglePlayerInstructionTag(['stay-central', 'come-short'], 'drift-wide', true)).toEqual(['come-short', 'drift-wide'])
    expect(togglePlayerInstructionTag(['stay-forward'], 'come-back-on-defence', true)).toEqual(['come-back-on-defence'])
    expect(togglePlayerInstructionTag(['cover-space'], 'press-aggressively', true)).toEqual(['cover-space', 'press-aggressively'])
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
