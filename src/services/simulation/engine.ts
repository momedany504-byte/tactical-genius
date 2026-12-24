import { SIMULATION_ENGINE_VERSION } from '@/domain/simulation'
import type { ScenarioComparison, SimulationEvent, SimulationFrame, SimulationParticipant, SimulationPosition, SimulationRun, SimulationScenario, SimulationTeamMetrics } from '@/domain/simulation'
import type { TeamSide } from '@/domain'
import { validateSimulationScenario } from './scenario'
import { distance, insidePolygon, lerp, moveToward, seededRandom } from './geometry'
import { runFromStudioKeyframes } from './studioKeyframes'

const otherSide = (side: TeamSide): TeamSide => side === 'home' ? 'away' : 'home'
const emptyMetrics = (): SimulationTeamMetrics => ({ possessionSeconds: 0, attemptedPasses: 0, completedPasses: 0, turnoversWon: 0, presses: 0, finalThirdEntries: 0, zoneEntries: 0, distanceMeters: 0 })
interface Agent extends SimulationParticipant { position: SimulationPosition; anchor: SimulationPosition }
interface Flight { side: TeamSide; passerId: string; receiverId: string; from: SimulationPosition; to: SimulationPosition; elapsed: number; duration: number }

/** A bounded, pure geometric rehearsal. No match probabilities, scores or observed-match claims. */
export function simulateScenario(scenario: SimulationScenario): SimulationRun {
  validateSimulationScenario(scenario)
  // Saved Studio keyframes are an authored sequence: play them verbatim and
  // never replace them with procedural match movement.
  const savedKeyframes = runFromStudioKeyframes(scenario)
  if (savedKeyframes) return savedKeyframes

  const random = seededRandom(scenario.seed)
  const { length, width } = scenario.workspace.pitch.dimensions
  const metres = (point: SimulationPosition): SimulationPosition => ({ x: point.x * length, y: point.y * width })
  const clamp = (point: SimulationPosition): SimulationPosition => ({ x: Math.max(0, Math.min(length, point.x)), y: Math.max(0, Math.min(width, point.y)) })
  const agents: Agent[] = scenario.participants.map((player) => ({ ...player, position: metres(player.start), anchor: metres(player.start) }))
  const closest = (side: TeamSide, point: SimulationPosition): Agent => agents.filter((player) => player.side === side).reduce((best, player) => distance(player.position, point) < distance(best.position, point) ? player : best)
  let ball = metres(scenario.ballStart)
  let possession = scenario.possession
  let carrier: Agent | null = closest(possession, ball)
  let flight: Flight | null = null
  let time = 0
  let tick = 0
  let nextPass = scenario.parameters.passInterval
  let tackleAfter = 1
  const metrics = { home: emptyMetrics(), away: emptyMetrics() }
  const playerDistances = Object.fromEntries(agents.map((player) => [player.id, 0]))
  const events: SimulationEvent[] = []
  const frames: SimulationFrame[] = []
  let pressing = new Set<string>()
  let zones = new Set<string>()
  let inFinalThird = false
  const emit = (kind: SimulationEvent['kind'], side: TeamSide, actorId: string | null, targetId: string | null = null, drawingId: string | null = null) => {
    events.push({ kind, tick, time, side, actorId, targetId, drawingId, position: { ...ball } })
  }
  const snapshot = () => frames.push({ tick, time, ball: { ...ball }, possession, carrierId: flight ? null : carrier?.id ?? null, players: agents.map((player) => ({ id: player.id, ...player.position })) })
  snapshot()
  const drawings = scenario.workspace.drawings
  const routes = new Map<string, SimulationPosition[]>()
  for (const player of agents) {
    const route = drawings.filter((drawing) => ['movement', 'run'].includes(drawing.kind) && (!drawing.team || drawing.team === player.side) && drawing.points.length >= 2)
      .map((drawing) => ({ drawing, gap: distance(player.anchor, metres(drawing.points[0]!)) }))
      .filter((entry) => entry.gap <= Math.min(length * 0.12, 10)).sort((a, b) => a.gap - b.gap)[0]
    if (route) routes.set(player.id, route.drawing.points.map(metres))
  }
  while (time < scenario.duration - 1e-8) {
    const dt = Math.min(scenario.tickSeconds, scenario.duration - time)
    time = Math.min(scenario.duration, Number((time + dt).toFixed(8)))
    tick += 1
    metrics[possession].possessionSeconds += dt
    const normalizedBall = { x: ball.x / length, y: ball.y / width }
    const nextPressing = new Set<string>()
    // Targets use the previous frame's positions; iteration order cannot grant movement advantage.
    const targets = agents.map((player) => {
      const tactics = scenario.workspace[player.side].tactics
      const attacking = player.side === possession
      const direction = player.side === 'home' ? 1 : -1
      const tags = player.instruction.tags
      const widthScale = tactics.width === 'wide' ? 1.2 : tactics.width === 'narrow' ? 0.75 : 1
      let target = { x: player.anchor.x, y: width / 2 + (player.anchor.y - width / 2) * widthScale }
      const mentality = { 'very-defensive': -8, defensive: -4, balanced: 0, attacking: 4, 'very-attacking': 8 }[tactics.mentality]
      target.x += direction * (mentality + (player.instruction.duty === 'attack' ? 5 : player.instruction.duty === 'defend' ? -3 : 0))
      target.x += (ball.x - length / 2) * (attacking ? 0.22 : 0.12)
      if (!attacking) {
        target.x += direction * (tactics.defensiveLine === 'high' ? 8 : tactics.defensiveLine === 'low' ? -8 : 0)
        const line = drawings.find((drawing) => drawing.kind === 'defensive-line' && drawing.team === player.side)
        if (line && ['defend'].includes(player.instruction.duty)) target.x = line.points.reduce((sum, point) => sum + point.x * length, 0) / line.points.length
      }
      if (attacking && tactics.transition === 'counter') target.x += direction * 5
      if (tactics.transition === 'rest-defense' && player.instruction.duty === 'defend') target.x -= direction * 4
      if (tags.includes('drop-deeper')) target.x -= direction * 5
      if (tags.includes('push-higher')) target.x += direction * 5
      if (attacking && tags.includes('run-in-behind')) target.x += direction * length * 0.12
      if (tags.includes('stay-wide') || tags.includes('overlap')) target.y = player.anchor.y < width / 2 ? width * 0.12 : width * 0.88
      if (tags.includes('stay-narrow') || tags.includes('underlap') || (attacking && tags.includes('cut-inside'))) target.y = width / 2 + (target.y - width / 2) * 0.6
      if (attacking && tags.includes('show-for-ball')) target = lerp(target, ball, 0.4)
      if (!attacking && tags.includes('man-mark')) target = lerp(target, closest(possession, player.position).position, 0.65)
      if (!attacking && tags.includes('cover-space')) target = lerp(target, { x: player.side === 'home' ? ball.x * 0.6 : length - (length - ball.x) * 0.6, y: ball.y }, 0.3)
      if (tags.includes('hold-position')) target = { ...player.anchor }
      const route = routes.get(player.id)
      if (attacking && route && !tags.includes('hold-position')) {
        const progress = Math.min(1, time / Math.max(5, scenario.duration * 0.6)) * (route.length - 1)
        const index = Math.min(route.length - 2, Math.floor(progress))
        target = lerp(route[index]!, route[index + 1]!, progress - index)
      }
      if (player.goalkeeper) {
        target = { x: player.side === 'home' ? 3 : length - 3, y: width / 2 + (ball.y - width / 2) * 0.25 }
        if (tags.includes('sweeper-keeper')) target.x += direction * 4
        if (tags.includes('mark-posts')) target.y = width / 2 + (ball.y < width / 2 ? -1 : 1) * scenario.workspace.pitch.markings.goal.width * 0.4
      }
      const zonePress = drawings.some((drawing) => drawing.kind === 'pressing-zone' && (!drawing.team || drawing.team === player.side) && insidePolygon(normalizedBall, drawing.points))
      const pressRadius = (tactics.pressing === 'high' ? 18 : tactics.pressing === 'mid' ? 10 : 5) + (zonePress ? 10 : 0) + (tags.includes('press-aggressively') ? 5 : tags.includes('delay-press') ? -3 : 0)
      if (!attacking && !player.goalkeeper && !tags.includes('hold-position') && distance(player.position, ball) < pressRadius) {
        target = { ...ball }
        nextPressing.add(player.id)
        if (!pressing.has(player.id)) { emit('press', player.side, player.id); metrics[player.side].presses += 1 }
      }
      if (flight?.receiverId === player.id) target = { ...flight.to }
      if (!flight && carrier?.id === player.id) target = distance(player.position, ball) > 0.8 ? ball : { x: player.position.x + direction * 2, y: player.position.y }
      return clamp(target)
    })
    pressing = nextPressing
    agents.forEach((player, index) => {
      // Explicit shared speed assumption; reduced by at most 15% over a three-minute rehearsal.
      const speed = scenario.parameters.playerSpeed * (1 - 0.15 * time / 180)
      const next = clamp(moveToward(player.position, targets[index]!, speed * dt))
      const travelled = distance(player.position, next)
      playerDistances[player.id]! += travelled
      metrics[player.side].distanceMeters += travelled
      player.position = next
    })
    if (flight) {
      flight.elapsed += dt
      ball = clamp(lerp(flight.from, flight.to, Math.min(1, flight.elapsed / flight.duration)))
      const defender = closest(otherSide(possession), ball)
      if (distance(defender.position, ball) <= scenario.parameters.tackleRadius) {
        possession = defender.side; carrier = defender; flight = null; ball = { ...defender.position }
        metrics[possession].turnoversWon += 1; emit('turnover', possession, defender.id)
        tackleAfter = time + 2; nextPass = time + scenario.parameters.passInterval; inFinalThird = false
      } else if (flight.elapsed >= flight.duration) {
        const receiver = agents.find((player) => player.id === flight!.receiverId)!
        carrier = receiver
        emit('reception', possession, receiver.id, flight.passerId)
        metrics[possession].completedPasses += 1
        flight = null; nextPass = time + scenario.parameters.passInterval
      }
    } else if (carrier) {
      if (distance(carrier.position, ball) <= scenario.parameters.playerSpeed * dt + 0.8) ball = { ...carrier.position }
      const defender = closest(otherSide(possession), ball)
      if (time >= tackleAfter && distance(defender.position, ball) <= scenario.parameters.tackleRadius) {
        possession = defender.side; carrier = defender; ball = { ...defender.position }
        metrics[possession].turnoversWon += 1; emit('turnover', possession, defender.id)
        tackleAfter = time + 2; nextPass = time + scenario.parameters.passInterval; inFinalThird = false
      } else if (time >= nextPass && distance(carrier.position, ball) < 0.9) {
        const tactics = scenario.workspace[possession].tactics
        const candidates = agents.filter((player) => player.side === possession && player.id !== carrier!.id)
        const passingLines = drawings.filter((drawing) => drawing.kind === 'pass' && (!drawing.team || drawing.team === possession) && distance(metres(drawing.points[0]!), ball) < 10)
        const scored = candidates.map((player) => {
          const gap = distance(ball, player.position)
          const openness = distance(closest(otherSide(possession), player.position).position, player.position)
          const progress = (player.position.x - ball.x) * (possession === 'home' ? 1 : -1)
          const preferred = passingLines.some((drawing) => distance(metres(drawing.points.at(-1)!), player.position) < 10)
          return { player, score: openness * 0.7 + progress * (tactics.buildUp === 'direct' ? 1 : 0.35) - gap * (tactics.buildUp === 'short' ? 0.65 : 0.15) + (preferred ? 25 : 0) + random() * 0.5 }
        }).sort((a, b) => b.score - a.score)
        const receiver = scored[0]?.player
        if (receiver) {
          flight = { side: possession, passerId: carrier.id, receiverId: receiver.id, from: { ...ball }, to: { ...receiver.position }, elapsed: 0, duration: Math.max(dt, distance(ball, receiver.position) / scenario.parameters.ballSpeed) }
          emit('pass', possession, carrier.id, receiver.id); metrics[possession].attemptedPasses += 1
          carrier = null
        }
        nextPass = time + scenario.parameters.passInterval
      }
    }
    const finalThird = possession === 'home' ? ball.x >= length * 2 / 3 : ball.x <= length / 3
    if (finalThird && !inFinalThird) { emit('final-third-entry', possession, carrier?.id ?? null); metrics[possession].finalThirdEntries += 1 }
    inFinalThird = finalThird
    const nextZones = new Set<string>()
    for (const drawing of drawings.filter((item) => ['pressing-zone', 'tactical-area'].includes(item.kind))) {
      if (insidePolygon({ x: ball.x / length, y: ball.y / width }, drawing.points)) {
        nextZones.add(drawing.id)
        if (!zones.has(drawing.id)) { emit('zone-entry', possession, carrier?.id ?? null, null, drawing.id); metrics[possession].zoneEntries += 1 }
      }
    }
    zones = nextZones
    snapshot()
  }
  return {
    engineVersion: SIMULATION_ENGINE_VERSION,
    scenarioId: scenario.id,
    source: 'auto-match-simulation',
    durationSeconds: scenario.duration,
    frames,
    events,
    metrics,
    playerDistances,
  }
}

export function compareSimulationRuns(baseline: SimulationRun, alternative: SimulationRun): ScenarioComparison {
  const durationOf = (run: SimulationRun) => run.durationSeconds ?? run.frames.at(-1)?.time ?? 0
  if (durationOf(baseline) !== durationOf(alternative)) throw new Error('Compare runs with equal durations so raw totals have the same time basis.')
  const delta = { home: emptyMetrics(), away: emptyMetrics() }
  for (const side of ['home', 'away'] as const) for (const key of Object.keys(delta[side]) as Array<keyof SimulationTeamMetrics>) delta[side][key] = alternative.metrics[side][key] - baseline.metrics[side][key]
  return { baselineId: baseline.scenarioId, alternativeId: alternative.scenarioId, delta }
}
