import { describe, expect, it } from 'vitest'
import {
  createDefaultPlayerInstruction,
} from '@/domain'
import type { LineupSlot, Player, PlayerPosition, Squad, TacticalDrawing } from '@/domain'
import { createEmptyWorkspace } from '@/store/studioState'
import { FORMATION_LINE_LABELS, FORMATION_LINE_ORDER, computeLocalGeometricMetrics } from '../metrics'

function makePlayer(id: string, teamId: string, fullName: string, shirtNumber: number, mainPosition: PlayerPosition): Player {
  return {
    id, teamId, fullName, shirtNumber, mainPosition, secondaryPosition: null,
    tacticalRole: '', photoUrl: null, attributes: {},
  }
}

function makeSquad(id: string, players: Player[]): Squad {
  return {
    id, name: `${id} name`, shortName: 'TST',
    colors: { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' },
    formatScope: 'all', players, notes: '', createdAt: '2026-12-23T00:00:00.000Z', updatedAt: '2026-12-23T00:00:00.000Z',
  }
}

function makeSlot(key: string, position: PlayerPosition, x: number, y: number, playerId: string | null): LineupSlot {
  return {
    id: `slot-${key}`, key, label: key.toUpperCase(), position, x, y, playerId,
    instruction: createDefaultPlayerInstruction(),
  }
}

const drawing: TacticalDrawing = {
  id: 'drawing-1', kind: 'pass', points: [{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.4 }],
  style: { color: '#FACC15', lineWidthMeters: 0.3, dashed: false, opacity: 0.9 },
  label: null, team: null, createdAt: '2026-12-23T00:00:00.000Z',
}

describe('instant local geometric metrics', () => {
  it('measures formation lines, width, depth, line spacing and centroid gap in metres', () => {
    const workspace = createEmptyWorkspace('11-a-side')
    const homePlayers = [
      makePlayer('h-gk', 'squad-home', 'Home Keeper', 1, 'GK'),
      makePlayer('h-lcb', 'squad-home', 'Left Back', 4, 'LCB'),
      makePlayer('h-rcb', 'squad-home', 'Right Back', 5, 'RCB'),
      makePlayer('h-cm', 'squad-home', 'Midfielder', 8, 'CM'),
      makePlayer('h-st', 'squad-home', 'Striker', 9, 'ST'),
    ]
    const awayPlayers = [makePlayer('a-cb', 'squad-away', 'Away Back', 3, 'CB')]
    workspace.home.squadId = 'squad-home'
    workspace.away.squadId = 'squad-away'
    workspace.home.lineup = [
      makeSlot('gk', 'GK', 0.1, 0.5, 'h-gk'),
      makeSlot('lcb', 'LCB', 0.3, 0.2, 'h-lcb'),
      makeSlot('rcb', 'RCB', 0.3, 0.8, 'h-rcb'),
      makeSlot('cm', 'CM', 0.5, 0.5, 'h-cm'),
      makeSlot('st', 'ST', 0.7, 0.5, 'h-st'),
      makeSlot('empty', 'CM', 0.45, 0.4, null),
      makeSlot('ghost', 'CM', 0.45, 0.6, 'not-in-squad'),
    ]
    // Away slots are team-relative: attack left → right mirrored into global space.
    workspace.away.lineup = [makeSlot('cb', 'CB', 0.2, 0.25, 'a-cb')]
    workspace.drawings = [drawing]
    workspace.equipment = [
      { id: 'eq-1', type: 'cone', label: 'Cones', x: 0.5, y: 0.5, rotation: 0, color: '#F59E0B' },
      { id: 'eq-2', type: 'mini-goal', label: 'Mini Goals', x: 0.9, y: 0.5, rotation: 90, color: '#F8FAFC' },
    ]
    const squads = [makeSquad('squad-home', homePlayers), makeSquad('squad-away', awayPlayers)]
    const metrics = computeLocalGeometricMetrics(workspace, squads)

    expect(metrics.pitch).toEqual({ lengthMeters: 105, widthMeters: 68 })
    expect(metrics.drawings).toBe(1)
    expect(metrics.equipment).toBe(2)

    expect(metrics.home.assigned).toBe(5)
    expect(metrics.home.widthMeters).toBeCloseTo(40.8, 5)
    expect(metrics.home.depthMeters).toBeCloseTo(63, 5)
    expect(metrics.home.averageDepthMeters).toBeCloseTo(39.9, 5)
    expect(metrics.home.centroid).toEqual({ x: 0.38, y: 0.5 })
    expect(metrics.home.lineSpacingMeters).toBeCloseTo(21, 5)
    expect(metrics.home.lineGapsMeters).toHaveLength(2)
    expect(metrics.home.lineGapsMeters[0]).toBeCloseTo(21, 5)
    expect(metrics.home.lineGapsMeters[1]).toBeCloseTo(21, 5)
    expect(metrics.home.lines.map((line) => line.key)).toEqual([...FORMATION_LINE_ORDER])
    expect(metrics.home.lines.map((line) => line.label)).toEqual(FORMATION_LINE_ORDER.map((key) => FORMATION_LINE_LABELS[key]))
    expect(metrics.home.lines.map((line) => line.count)).toEqual([1, 2, 1, 1])
    const [gk, defence, midfield, attack] = metrics.home.lines
    expect(gk?.averageDepthMeters).toBeCloseTo(10.5, 5)
    expect(gk?.widthMeters).toBe(0)
    expect(defence?.averageDepthMeters).toBeCloseTo(31.5, 5)
    expect(defence?.minDepthMeters).toBeCloseTo(31.5, 5)
    expect(defence?.maxDepthMeters).toBeCloseTo(31.5, 5)
    expect(defence?.widthMeters).toBeCloseTo(40.8, 5)
    expect(midfield?.averageDepthMeters).toBeCloseTo(52.5, 5)
    expect(midfield?.widthMeters).toBe(0)
    expect(attack?.averageDepthMeters).toBeCloseTo(73.5, 5)

    expect(metrics.away.assigned).toBe(1)
    expect(metrics.away.widthMeters).toBe(0)
    expect(metrics.away.depthMeters).toBe(0)
    expect(metrics.away.averageDepthMeters).toBeCloseTo(21, 5)
    expect(metrics.away.centroid).toEqual({ x: 0.8, y: 0.75 })
    expect(metrics.away.lineSpacingMeters).toBeNull()
    expect(metrics.away.lineGapsMeters).toEqual([])
    expect(metrics.away.lines.find((line) => line.key === 'def')?.count).toBe(1)
    expect(metrics.away.lines.find((line) => line.key === 'def')?.averageDepthMeters).toBeCloseTo(21, 5)

    expect(metrics.teamCentroidGapMeters).toBeCloseTo(44.1, 5)
  })

  it('returns zeroed metrics and null spacing for an empty setup', () => {
    const workspace = createEmptyWorkspace('11-a-side')
    const metrics = computeLocalGeometricMetrics(workspace, [])
    for (const team of [metrics.home, metrics.away]) {
      expect(team.assigned).toBe(0)
      expect(team.widthMeters).toBe(0)
      expect(team.depthMeters).toBe(0)
      expect(team.averageDepthMeters).toBe(0)
      expect(team.lineSpacingMeters).toBeNull()
      expect(team.lineGapsMeters).toEqual([])
      expect(team.centroid).toBeNull()
      expect(team.lines.map((line) => line.key)).toEqual([...FORMATION_LINE_ORDER])
      expect(team.lines.every((line) => line.count === 0 && line.widthMeters === 0 && line.averageDepthMeters === 0)).toBe(true)
    }
    expect(metrics.teamCentroidGapMeters).toBeNull()
    expect(metrics.drawings).toBe(0)
    expect(metrics.equipment).toBe(0)
    expect(metrics.pitch).toEqual({ lengthMeters: 105, widthMeters: 68 })
  })

  it('computes spacing across populated outfield lines only and ignores empty lines between them', () => {
    const workspace = createEmptyWorkspace('11-a-side')
    workspace.home.squadId = 'squad-home'
    const players = [
      makePlayer('h-def', 'squad-home', 'Defender', 4, 'CB'),
      makePlayer('h-att', 'squad-home', 'Forward', 9, 'ST'),
    ]
    workspace.home.lineup = [
      makeSlot('def', 'CB', 0.2, 0.5, 'h-def'),
      makeSlot('att', 'ST', 0.8, 0.5, 'h-att'),
    ]
    const squads = [makeSquad('squad-home', players)]
    const metrics = computeLocalGeometricMetrics(workspace, squads)
    // Midfield and GK lines are empty, so defence → attack is the only line gap: 0.6 × 105 m.
    expect(metrics.home.lineGapsMeters).toHaveLength(1)
    expect(metrics.home.lineGapsMeters[0]).toBeCloseTo(63, 5)
    expect(metrics.home.lineSpacingMeters).toBeCloseTo(63, 5)

    workspace.home.lineup = [makeSlot('def', 'CB', 0.2, 0.5, 'h-def')]
    expect(computeLocalGeometricMetrics(workspace, squads).home.lineSpacingMeters).toBeNull()
  })

  it('measures depth from each team’s own goal line and mirrors away coordinates', () => {
    const workspace = createEmptyWorkspace('7-a-side')
    const players = [makePlayer('a-player', 'squad-away', 'Away Winger', 7, 'RW')]
    workspace.away.squadId = 'squad-away'
    workspace.away.lineup = [makeSlot('rw', 'RW', 0.75, 0.1, 'a-player')]
    const metrics = computeLocalGeometricMetrics(workspace, [makeSquad('squad-away', players)])
    const length = workspace.pitch.dimensions.length
    const width = workspace.pitch.dimensions.width
    expect(metrics.away.centroid).toEqual({ x: 0.25, y: 0.9 })
    expect(metrics.away.averageDepthMeters).toBeCloseTo(0.75 * length, 0)
    expect(metrics.home.assigned).toBe(0)
    expect(metrics.away.widthMeters).toBe(0)
    expect(metrics.away.lines.find((line) => line.key === 'att')?.count).toBe(1)
    expect(metrics.away.lines.find((line) => line.key === 'att')?.widthMeters).toBe(0)
    expect(metrics.away.lines.find((line) => line.key === 'att')?.averageDepthMeters).toBeCloseTo(0.75 * length, 0)
    expect(width).toBeGreaterThan(0)
  })
})
