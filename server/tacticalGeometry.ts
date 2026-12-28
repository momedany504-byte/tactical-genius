/**
 * Deterministic, pre-LLM tactical geometry. Kept server-side and dependency
 * free (types only) so Vercel Node ESM can load it without path aliases.
 */
import type {
  AnalysisKeyframeSummary,
  AnalysisMatchFormat,
  AnalysisPayload,
  AnalysisPayloadPlayer,
} from '../src/domain/analysis.js'

export type GeometryLine = 'gk' | 'def' | 'mid' | 'att'
export type GeometryLane = 'leftFlank' | 'leftHalfSpace' | 'center' | 'rightHalfSpace' | 'rightFlank'
export type GeometryThird = 'defensive' | 'middle' | 'attacking'

export interface GeometryFormatRules {
  format: AnalysisMatchFormat
  idealWidthMeters: [number, number]
  idealDepthMeters: [number, number]
  maxDefenseMidfieldGapMeters: number
  maxMidfieldAttackGapMeters: number
  idealRestDefensePlayers: number
  overloadAdvantage: number
  notes: string
}

export interface GeometryAxisDefinition {
  axis: 'x' | 'y'
  spans: 'goal-to-goal' | 'touchline-to-touchline'
  pitchMeters: number
  usedFor: string
}

export interface GeometryTeamReport {
  side: 'home' | 'away'
  playerCount: number
  /** Depth span along the length axis (x, goal-to-goal), in metres. */
  lengthAxisMeters: number
  /** Width span along the width axis (y, touchline-to-touchline), in metres. */
  widthAxisMeters: number
  /** @deprecated alias of widthAxisMeters, kept for older consumers. */
  widthMeters: number
  /** @deprecated alias of lengthAxisMeters, kept for older consumers. */
  depthMeters: number
  compactnessMeters: number | null
  averageDepthMeters: number
  lineGapDefenseToMidfieldMeters: number | null
  lineGapMidfieldToAttackMeters: number | null
  lineCounts: Record<GeometryLine, number>
  lineWidthsMeters: Partial<Record<GeometryLine, number>>
  lanes: Record<GeometryLane, number>
  thirds: Record<GeometryThird, number>
  restDefense: {
    behindBall: number
    meetsFormatMinimum: boolean
    players: string[]
  }
  assessments: {
    width: 'narrow' | 'balanced' | 'stretched' | 'insufficient-data'
    depth: 'shallow' | 'balanced' | 'deep' | 'insufficient-data'
    defensiveLineGap: 'connected' | 'stretched' | 'insufficient-data'
    midfieldLineGap: 'connected' | 'stretched' | 'insufficient-data'
  }
}

export interface GeometryLaneBalance {
  home: number
  away: number
  difference: number
  verdict: 'home-overload' | 'away-overload' | 'balanced'
}

export interface GeometryKeyframeTransition {
  fromFrame: number
  toFrame: number
  transition: 'attack-to-defense' | 'defense-to-attack' | 'neutral'
  averageRecoveryDistanceMeters: number
  maxRecoveryDistanceMeters: number
  defenseToMidfieldGapMeters: number | null
  mostExposedLane: GeometryLane | null
  exposedChannel: 'left' | 'right' | 'central' | null
  note: string
}

export interface TacticalGeometryReport {
  matchFormat: AnalysisMatchFormat
  pitch: { lengthMeters: number; widthMeters: number }
  /** Explicit axis contract: length = goal-to-goal (x), width = touchline-to-touchline (y). */
  axes: {
    lengthAxis: GeometryAxisDefinition
    widthAxis: GeometryAxisDefinition
  }
  rules: GeometryFormatRules
  ball: { x: number; y: number } | null
  teams: { home: GeometryTeamReport; away: GeometryTeamReport }
  overloads: {
    globalLanes: Record<GeometryLane, GeometryLaneBalance>
    halfSpaces: {
      left: GeometryLaneBalance
      right: GeometryLaneBalance
    }
    thirds: Record<GeometryThird, GeometryLaneBalance>
  }
  keyframeTransitions: GeometryKeyframeTransition[]
}

const LINE_BY_POSITION: Record<string, GeometryLine> = {
  GK: 'gk',
  LB: 'def', LCB: 'def', CB: 'def', RCB: 'def', RB: 'def', LWB: 'def', RWB: 'def',
  CDM: 'mid', CM: 'mid', CAM: 'mid', LM: 'mid', RM: 'mid',
  LW: 'att', RW: 'att', CF: 'att', ST: 'att',
}

const LANES: readonly GeometryLane[] = ['leftFlank', 'leftHalfSpace', 'center', 'rightHalfSpace', 'rightFlank']
const THIRDS: readonly GeometryThird[] = ['defensive', 'middle', 'attacking']

function laneIndex(value: number): number {
  const clamped = Math.max(0, Math.min(0.999999, value))
  return Math.min(4, Math.floor(clamped * 5))
}

function thirdIndex(value: number): number {
  const clamped = Math.max(0, Math.min(0.999999, value))
  return Math.min(2, Math.floor(clamped * 3))
}

function rulesFor(format: AnalysisMatchFormat): GeometryFormatRules {
  if (format === '5v5-futsal') {
    return {
      format, idealWidthMeters: [12, 24], idealDepthMeters: [14, 28],
      maxDefenseMidfieldGapMeters: 7, maxMidfieldAttackGapMeters: 8,
      idealRestDefensePlayers: 2, overloadAdvantage: 1,
      notes: '5v5 futsal: compact 5v4/4v3 rotations, one spare player behind the ball, short distances; a 2v1 in a lane is already a decisive overload.',
    }
  }
  if (format === '7v7') {
    return {
      format, idealWidthMeters: [26, 40], idealDepthMeters: [28, 44],
      maxDefenseMidfieldGapMeters: 11, maxMidfieldAttackGapMeters: 12,
      idealRestDefensePlayers: 3, overloadAdvantage: 1,
      notes: '7v7: compact 2-3-1 / 3-2-1 distances, three players behind the ball, protect the central lane first and use half-space 2v1s.',
    }
  }
  return {
    format, idealWidthMeters: [34, 52], idealDepthMeters: [38, 56],
    maxDefenseMidfieldGapMeters: 15, maxMidfieldAttackGapMeters: 17,
    idealRestDefensePlayers: 4, overloadAdvantage: 2,
    notes: '11v11: compact lines within 15/17 m, four players behind the ball in rest defense, and at least a 2-player advantage in a targeted lane.',
  }
}

function average(values: readonly number[]): number {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function balances(
  homeLanes: readonly number[],
  awayLanes: readonly number[],
  advantage: number,
): GeometryLaneBalance[] {
  return homeLanes.map((home, index) => {
    const away = awayLanes[index] ?? 0
    const difference = home - away
    return {
      home, away, difference,
      verdict: difference >= advantage ? 'home-overload' : -difference >= advantage ? 'away-overload' : 'balanced',
    }
  })
}

function teamReport(
  side: 'home' | 'away',
  players: readonly AnalysisPayloadPlayer[],
  dimensions: { length: number; width: number },
  rules: GeometryFormatRules,
  ball: { x: number; y: number } | null,
): GeometryTeamReport {
  const assigned = players.filter((player) => Number.isFinite(player.x) && Number.isFinite(player.y))
  const lineCounts: Record<GeometryLine, number> = { gk: 0, def: 0, mid: 0, att: 0 }
  const lineWidthsMeters: Partial<Record<GeometryLine, number>> = {}
  const depthByLine: Record<GeometryLine, number[]> = { gk: [], def: [], mid: [], att: [] }
  const lanes: Record<GeometryLane, number> = { leftFlank: 0, leftHalfSpace: 0, center: 0, rightHalfSpace: 0, rightFlank: 0 }
  const thirds: Record<GeometryThird, number> = { defensive: 0, middle: 0, attacking: 0 }
  const depths: number[] = []
  const widths: Record<GeometryLine, number[]> = { gk: [], def: [], mid: [], att: [] }
  const behind: string[] = []
  for (const player of assigned) {
    const line = LINE_BY_POSITION[player.position] ?? 'mid'
    const depth = side === 'home' ? player.x : 1 - player.x
    const depthMeters = depth * dimensions.length
    lineCounts[line] += 1
    depthByLine[line].push(depthMeters)
    depths.push(depthMeters)
    widths[line].push(player.y)
    lanes[LANES[laneIndex(player.y)]!] += 1
    thirds[THIRDS[thirdIndex(depth)]!] += 1
    const ballDepth = ball ? (side === 'home' ? ball.x : 1 - ball.x) : 0.5
    if (depth < ballDepth) behind.push(`#${player.number} ${player.name}`)
  }
  for (const line of ['gk', 'def', 'mid', 'att'] as const) {
    if (widths[line].length) lineWidthsMeters[line] = round((Math.max(...widths[line]) - Math.min(...widths[line])) * dimensions.width)
  }
  const ys = assigned.map((player) => player.y)
  const xs = assigned.map((player) => player.x)
  const widthMeters = assigned.length ? (Math.max(...ys) - Math.min(...ys)) * dimensions.width : 0
  const depthMeters = assigned.length ? (Math.max(...xs) - Math.min(...xs)) * dimensions.length : 0
  let pairSum = 0
  let pairs = 0
  for (let first = 0; first < assigned.length; first += 1) {
    for (let second = first + 1; second < assigned.length; second += 1) {
      const a = assigned[first]!
      const b = assigned[second]!
      pairSum += Math.hypot((a.x - b.x) * dimensions.length, (a.y - b.y) * dimensions.width)
      pairs += 1
    }
  }
  const defenseDepth = depthByLine.def.length ? average(depthByLine.def) : null
  const midfieldDepth = depthByLine.mid.length ? average(depthByLine.mid) : null
  const attackDepth = depthByLine.att.length ? average(depthByLine.att) : null
  const defensiveGap = defenseDepth !== null && midfieldDepth !== null ? round(midfieldDepth - defenseDepth) : null
  const attackingGap = midfieldDepth !== null && attackDepth !== null ? round(attackDepth - midfieldDepth) : null
  const widthAssessment = assigned.length < 3 ? 'insufficient-data'
    : widthMeters < rules.idealWidthMeters[0] ? 'narrow'
      : widthMeters > rules.idealWidthMeters[1] ? 'stretched' : 'balanced'
  const depthAssessment = assigned.length < 3 ? 'insufficient-data'
    : depthMeters < rules.idealDepthMeters[0] ? 'shallow'
      : depthMeters > rules.idealDepthMeters[1] ? 'deep' : 'balanced'
  const widthRounded = round(widthMeters)
  const depthRounded = round(depthMeters)
  return {
    side,
    playerCount: assigned.length,
    lengthAxisMeters: depthRounded,
    widthAxisMeters: widthRounded,
    widthMeters: widthRounded,
    depthMeters: depthRounded,
    compactnessMeters: pairs ? round(pairSum / pairs) : null,
    averageDepthMeters: round(average(depths)),
    lineGapDefenseToMidfieldMeters: defensiveGap,
    lineGapMidfieldToAttackMeters: attackingGap,
    lineCounts,
    lineWidthsMeters,
    lanes,
    thirds,
    restDefense: {
      behindBall: behind.length,
      meetsFormatMinimum: behind.length >= rules.idealRestDefensePlayers,
      players: behind,
    },
    assessments: {
      width: widthAssessment,
      depth: depthAssessment,
      defensiveLineGap: defensiveGap === null ? 'insufficient-data' : defensiveGap > rules.maxDefenseMidfieldGapMeters ? 'stretched' : 'connected',
      midfieldLineGap: attackingGap === null ? 'insufficient-data' : attackingGap > rules.maxMidfieldAttackGapMeters ? 'stretched' : 'connected',
    },
  }
}

function readBall(workspace: unknown): { x: number; y: number } | null {
  if (!workspace || typeof workspace !== 'object') return null
  const ball = (workspace as { ball?: unknown }).ball
  if (!ball || typeof ball !== 'object') return null
  const x = (ball as { x?: unknown }).x
  const y = (ball as { y?: unknown }).y
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)
    ? { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) } : null
}

function lineGapAtFrame(
  frame: AnalysisKeyframeSummary,
  side: 'home' | 'away',
  metaByKey: ReadonlyMap<string, AnalysisPayloadPlayer>,
  dimensions: { length: number; width: number },
): number | null {
  const depths = { def: [] as number[], mid: [] as number[] }
  for (const [key, point] of Object.entries(frame.players)) {
    const meta = metaByKey.get(key)
    if (!meta) continue
    const line = LINE_BY_POSITION[meta.position]
    if (line !== 'def' && line !== 'mid') continue
    const depth = side === 'home' ? point[0] : 1 - point[0]
    depths[line].push(depth * dimensions.length)
  }
  return depths.def.length && depths.mid.length ? round(average(depths.mid) - average(depths.def)) : null
}

function keyframeTransitions(
  keyframes: readonly AnalysisKeyframeSummary[] | undefined,
  sides: AnalysisPayload['teams'],
  dimensions: { length: number; width: number },
  rules: GeometryFormatRules,
): GeometryKeyframeTransition[] {
  if (!keyframes || keyframes.length < 2) return []
  const meta = new Map<string, AnalysisPayloadPlayer>()
  const sideByKey = new Map<string, 'home' | 'away'>()
  for (const side of ['home', 'away'] as const) for (const player of sides[side].players) {
    meta.set(player.id, player)
    sideByKey.set(player.id, side)
    if (player.slotId) {
      meta.set(player.slotId, player)
      sideByKey.set(player.slotId, side)
    }
  }
  const transitions: GeometryKeyframeTransition[] = []
  for (let index = 0; index < keyframes.length - 1; index += 1) {
    const from = keyframes[index]!
    const to = keyframes[index + 1]!
    const movement: { key: string; distance: number; side: 'home' | 'away'; depthDelta: number }[] = []
    for (const [key, start] of Object.entries(from.players)) {
      const end = to.players[key]
      if (!end) continue
      const deltaX = (end[0] - start[0]) * dimensions.length
      const deltaY = (end[1] - start[1]) * dimensions.width
      const side = sideByKey.get(key) ?? 'home'
      const depthDelta = side === 'home' ? deltaX : -deltaX
      movement.push({ key, distance: Math.hypot(deltaX, deltaY), side, depthDelta })
    }
    const homeDelta = average(movement.filter((item) => item.side === 'home').map((item) => item.depthDelta))
    const awayDelta = average(movement.filter((item) => item.side === 'away').map((item) => item.depthDelta))
    const defendingSide = homeDelta < awayDelta ? 'home' : 'away'
    const transition = homeDelta < -0.5 || awayDelta < -0.5
      ? 'attack-to-defense'
      : homeDelta > 0.5 || awayDelta > 0.5 ? 'defense-to-attack' : 'neutral'
    const defendingMovement = movement.filter((item) => item.side === defendingSide)
    const recovery = defendingMovement.map((item) => Math.max(0, -item.depthDelta))
    const defendingPlayers = Object.entries(to.players).filter(([key]) => sideByKey.get(key) === defendingSide)
    const defensiveLaneCounts = { left: 0, center: 0, right: 0 }
    for (const [key, point] of defendingPlayers) {
      const metaPlayer = meta.get(key)
      if (!metaPlayer || LINE_BY_POSITION[metaPlayer.position] !== 'def') continue
      const ownLeft = defendingSide === 'home' ? point[1] : 1 - point[1]
      if (ownLeft < 1 / 3) defensiveLaneCounts.left += 1
      else if (ownLeft > 2 / 3) defensiveLaneCounts.right += 1
      else defensiveLaneCounts.center += 1
    }
    const exposedChannel = defensiveLaneCounts.left < defensiveLaneCounts.right
      ? 'left' : defensiveLaneCounts.right < defensiveLaneCounts.left ? 'right'
        : defensiveLaneCounts.center <= Math.max(defensiveLaneCounts.left, defensiveLaneCounts.right) ? 'central' : null
    const exposedLane: GeometryLane | null = exposedChannel === 'left' ? 'leftHalfSpace'
      : exposedChannel === 'right' ? 'rightHalfSpace' : exposedChannel === 'central' ? 'center' : null
    transitions.push({
      fromFrame: index,
      toFrame: index + 1,
      transition,
      averageRecoveryDistanceMeters: round(average(recovery)),
      maxRecoveryDistanceMeters: round(Math.max(0, ...recovery)),
      defenseToMidfieldGapMeters: lineGapAtFrame(to, defendingSide, meta, dimensions),
      mostExposedLane: exposedLane,
      exposedChannel,
      note: `${defendingSide} has ${defensiveLaneCounts.left}/${defensiveLaneCounts.center}/${defensiveLaneCounts.right} defenders across own left/centre/right; format gap limit ${rules.maxDefenseMidfieldGapMeters} m.`,
    })
  }
  return transitions
}

/** Computes server-side objective geometry for every analysis workflow. */
export function computeTacticalGeometry(payload: AnalysisPayload): TacticalGeometryReport {
  const format = payload.matchFormat ?? (payload.pitch?.format ?? '11v11')
  const rules = rulesFor(format)
  const length = payload.pitch?.lengthMeters ?? 105
  const width = payload.pitch?.widthMeters ?? 68
  const dimensions = { length, width }
  const ball = readBall(payload.workspace)
  const home = teamReport('home', payload.teams.home.players, dimensions, rules, ball)
  const away = teamReport('away', payload.teams.away.players, dimensions, rules, ball)
  const laneBalances = balances(
    LANES.map((lane) => home.lanes[lane]),
    LANES.map((lane) => away.lanes[lane]),
    rules.overloadAdvantage,
  )
  const globalLanes = Object.fromEntries(LANES.map((lane, index) => [lane, laneBalances[index]])) as Record<GeometryLane, GeometryLaneBalance>
  const halfSpaceBalance = (lane: GeometryLane): GeometryLaneBalance => {
    const laneHome = home.lanes[lane] + home.lanes[lane === 'leftHalfSpace' ? 'leftFlank' : 'rightFlank'] * 0.5
    const laneAway = away.lanes[lane] + away.lanes[lane === 'leftHalfSpace' ? 'leftFlank' : 'rightFlank'] * 0.5
    const difference = laneHome - laneAway
    return {
      home: laneHome, away: laneAway, difference: round(difference),
      verdict: difference >= rules.overloadAdvantage ? 'home-overload' : -difference >= rules.overloadAdvantage ? 'away-overload' : 'balanced',
    }
  }
  const thirdBalance = (third: GeometryThird): GeometryLaneBalance => {
    const difference = home.thirds[third] - away.thirds[third]
    return {
      home: home.thirds[third], away: away.thirds[third], difference,
      verdict: difference >= rules.overloadAdvantage ? 'home-overload' : -difference >= rules.overloadAdvantage ? 'away-overload' : 'balanced',
    }
  }
  return {
    matchFormat: format,
    pitch: { lengthMeters: length, widthMeters: width },
    axes: {
      lengthAxis: {
        axis: 'x',
        spans: 'goal-to-goal',
        pitchMeters: length,
        usedFor: 'depth, defensive/midfield line gaps, rest-defense distance behind the ball, recovery distances and pitch thirds',
      },
      widthAxis: {
        axis: 'y',
        spans: 'touchline-to-touchline',
        pitchMeters: width,
        usedFor: 'team width, flanks, half-spaces, central lane, compactness and numerical overloads per lane',
      },
    },
    rules,
    ball,
    teams: { home, away },
    overloads: {
      globalLanes,
      halfSpaces: { left: halfSpaceBalance('leftHalfSpace'), right: halfSpaceBalance('rightHalfSpace') },
      thirds: Object.fromEntries(THIRDS.map((third) => [third, thirdBalance(third)])) as Record<GeometryThird, GeometryLaneBalance>,
    },
    keyframeTransitions: keyframeTransitions(payload.keyframes, payload.teams, dimensions, rules),
  }
}

/** Compact human-readable facts placed directly in the system prompt. */
export function describeTacticalGeometry(report: TacticalGeometryReport): string {
  const team = (side: 'home' | 'away'): string => {
    const item = report.teams[side]
    return `${side}: widthAxis (y, touchline-to-touchline) span ${item.widthAxisMeters}m (${item.assessments.width}); lengthAxis (x, goal-to-goal) span ${item.lengthAxisMeters}m (${item.assessments.depth}); compactness ${item.compactnessMeters ?? 'n/a'}m; defence→midfield gap along lengthAxis ${item.lineGapDefenseToMidfieldMeters ?? 'n/a'}m (${item.assessments.defensiveLineGap}); midfield→attack gap along lengthAxis ${item.lineGapMidfieldToAttackMeters ?? 'n/a'}m (${item.assessments.midfieldLineGap}); rest defence ${item.restDefense.behindBall} behind the ball (needs ${report.rules.idealRestDefensePlayers}; ${item.restDefense.meetsFormatMinimum ? 'adequate' : 'exposed'}); lanes along widthAxis LF/LHS/C/RHS/RF ${LANES.map((lane) => item.lanes[lane]).join('/')}.`
  }
  const lanes = LANES.map((lane) => {
    const value = report.overloads.globalLanes[lane]
    return `${lane} ${value.home}v${value.away} (${value.verdict}, Δ${value.difference})`
  }).join('; ')
  const halfSpaces = `left half-space ${report.overloads.halfSpaces.left.home.toFixed(1)}v${report.overloads.halfSpaces.left.away.toFixed(1)} (${report.overloads.halfSpaces.left.verdict}); right half-space ${report.overloads.halfSpaces.right.home.toFixed(1)}v${report.overloads.halfSpaces.right.away.toFixed(1)} (${report.overloads.halfSpaces.right.verdict}).`
  const transitions = report.keyframeTransitions.length
    ? report.keyframeTransitions.map((item) => `frame ${item.fromFrame}→${item.toFrame}: ${item.transition}, avg recovery ${item.averageRecoveryDistanceMeters}m, max ${item.maxRecoveryDistanceMeters}m, def→mid gap ${item.defenseToMidfieldGapMeters ?? 'n/a'}m, exposed ${item.mostExposedLane ?? 'n/a'} / ${item.exposedChannel ?? 'n/a'}`).join('; ')
    : 'no keyframe pairs supplied.'
  return [
    `Format: ${report.matchFormat}; pitch ${report.pitch.lengthMeters}m × ${report.pitch.widthMeters}m. Axis contract: lengthAxis = x, goal-to-goal (${report.axes.lengthAxis.pitchMeters}m); widthAxis = y, touchline-to-touchline (${report.axes.widthAxis.pitchMeters}m). Format rules: ${report.rules.notes}`,
    team('home'),
    team('away'),
    `Lane numerical balance (home v away): ${lanes}.`,
    `Half-space overloads: ${halfSpaces}`,
    `Keyframe transition geometry: ${transitions}`,
  ].join('\n')
}
