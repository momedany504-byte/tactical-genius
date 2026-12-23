import { formationPointToGlobal } from '@/domain'
import type { PlayerPosition, SessionWorkspace, Squad, TeamSide } from '@/domain'

export type FormationLineKey = 'gk' | 'def' | 'mid' | 'att'

/** Localized label keys for the four formation lines, ordered from own goal to opponent goal. */
export const FORMATION_LINE_ORDER: readonly FormationLineKey[] = ['gk', 'def', 'mid', 'att']

export const FORMATION_LINE_LABELS: Record<FormationLineKey, string> = {
  gk: 'Goalkeeper',
  def: 'Defence',
  mid: 'Midfield',
  att: 'Attack',
}

const POSITION_LINES: Record<PlayerPosition, FormationLineKey> = {
  GK: 'gk',
  LB: 'def', LCB: 'def', CB: 'def', RCB: 'def', RB: 'def', LWB: 'def', RWB: 'def',
  CDM: 'mid', CM: 'mid', CAM: 'mid', LM: 'mid', RM: 'mid',
  LW: 'att', RW: 'att', CF: 'att', ST: 'att',
}

export interface FormationLineMetric {
  key: FormationLineKey
  /** English label key, localised by the UI. */
  label: string
  count: number
  /** Average distance in metres from this team's own goal line. */
  averageDepthMeters: number
  /** Lateral span of the line in metres. */
  widthMeters: number
  minDepthMeters: number
  maxDepthMeters: number
}

export interface TeamGeometricMetrics {
  side: TeamSide
  assigned: number
  /** Lateral span across all assigned players, in metres. */
  widthMeters: number
  /** Depth from deepest to highest assigned player, in metres. */
  depthMeters: number
  /** Average vertical gap between consecutive outfield lines (defence–midfield, midfield–attack). */
  lineSpacingMeters: number | null
  /** Individual outfield line gaps in metres, ordered defence → midfield → attack. */
  lineGapsMeters: number[]
  /** Average distance in metres from this team's own goal line. */
  averageDepthMeters: number
  /** Global normalised centroid of the assigned players. */
  centroid: { x: number; y: number } | null
  lines: FormationLineMetric[]
}

export interface LocalGeometricMetrics {
  home: TeamGeometricMetrics
  away: TeamGeometricMetrics
  /** Separation between the two teams' global centroids along the pitch length, in metres. */
  teamCentroidGapMeters: number | null
  drawings: number
  equipment: number
  pitch: { lengthMeters: number; widthMeters: number }
}

interface MetricPlayer {
  side: TeamSide
  line: FormationLineKey
  globalPoint: { x: number; y: number }
  depthMeters: number
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function assignedPlayers(workspace: SessionWorkspace, side: TeamSide, squads: readonly Squad[]): MetricPlayer[] {
  const team = workspace[side]
  const squad = squads.find((item) => item.id === team.squadId)
  const { length } = workspace.pitch.dimensions
  return team.lineup.flatMap((slot) => {
    if (!slot.playerId || !squad?.players.some((player) => player.id === slot.playerId)) return []
    const globalPoint = formationPointToGlobal(slot, side)
    // Home attacks left → right, away right → left; depth is measured from the own goal line.
    const teamDepth = side === 'home' ? globalPoint.x : 1 - globalPoint.x
    return [{ side, line: POSITION_LINES[slot.position], globalPoint, depthMeters: teamDepth * length }]
  })
}

function average(values: readonly number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

function teamMetrics(side: TeamSide, players: readonly MetricPlayer[], dimensions: { length: number; width: number }): TeamGeometricMetrics {
  if (!players.length) {
    return {
      side, assigned: 0, widthMeters: 0, depthMeters: 0, lineSpacingMeters: null, lineGapsMeters: [],
      averageDepthMeters: 0, centroid: null,
      lines: FORMATION_LINE_ORDER.map((key) => ({
        key, label: FORMATION_LINE_LABELS[key], count: 0, averageDepthMeters: 0, widthMeters: 0, minDepthMeters: 0, maxDepthMeters: 0,
      })),
    }
  }
  const ys = players.map((player) => player.globalPoint.y)
  const xs = players.map((player) => player.globalPoint.x)
  const widthMeters = (Math.max(...ys) - Math.min(...ys)) * dimensions.width
  const depthMeters = (Math.max(...xs) - Math.min(...xs)) * dimensions.length
  const lines = FORMATION_LINE_ORDER.map((key) => {
    const linePlayers = players.filter((player) => player.line === key)
    const depths = linePlayers.map((player) => player.depthMeters)
    const lineYs = linePlayers.map((player) => player.globalPoint.y)
    return {
      key,
      label: FORMATION_LINE_LABELS[key],
      count: linePlayers.length,
      averageDepthMeters: round(average(depths)),
      widthMeters: linePlayers.length ? round((Math.max(...lineYs) - Math.min(...lineYs)) * dimensions.width) : 0,
      minDepthMeters: linePlayers.length ? round(Math.min(...depths)) : 0,
      maxDepthMeters: linePlayers.length ? round(Math.max(...depths)) : 0,
    }
  })
  const outfieldLines = lines.filter((line) => line.key !== 'gk' && line.count > 0)
  const lineGapsMeters = outfieldLines.slice(1).map((line, index) => round(line.averageDepthMeters - outfieldLines[index]!.averageDepthMeters))
  const lineSpacingMeters = lineGapsMeters.length ? round(average(lineGapsMeters)) : null
  return {
    side,
    assigned: players.length,
    widthMeters: round(widthMeters),
    depthMeters: round(depthMeters),
    lineSpacingMeters,
    lineGapsMeters,
    averageDepthMeters: round(average(players.map((player) => player.depthMeters))),
    centroid: { x: Number(average(xs).toFixed(4)), y: Number(average(ys).toFixed(4)) },
    lines,
  }
}

/**
 * Synchronous geometric summary of the active workspace. It runs in well under
 * 0.1 seconds because it only measures assigned players and never calls AI.
 */
export function computeLocalGeometricMetrics(workspace: SessionWorkspace, squads: readonly Squad[] = []): LocalGeometricMetrics {
  const dimensions = workspace.pitch.dimensions
  const homePlayers = assignedPlayers(workspace, 'home', squads)
  const awayPlayers = assignedPlayers(workspace, 'away', squads)
  const home = teamMetrics('home', homePlayers, dimensions)
  const away = teamMetrics('away', awayPlayers, dimensions)
  const teamCentroidGapMeters = home.centroid && away.centroid
    ? round(Math.abs(home.centroid.x - away.centroid.x) * dimensions.length)
    : null
  return {
    home,
    away,
    teamCentroidGapMeters,
    drawings: workspace.drawings.length,
    equipment: workspace.equipment?.length ?? 0,
    pitch: { lengthMeters: dimensions.length, widthMeters: dimensions.width },
  }
}
