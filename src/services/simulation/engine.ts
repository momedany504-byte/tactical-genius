import { SIMULATION_ENGINE_VERSION } from '@/domain/simulation'
import type { MatchFormatId, PlayerInstructionTag, PlayerPosition, TeamSide } from '@/domain'
import { resolvePlayerInstructionTags } from '@/domain/tactics'
import type { ScenarioComparison, SimulationEvent, SimulationFrame, SimulationParticipant, SimulationPosition, SimulationRun, SimulationScenario, SimulationTeamMetrics } from '@/domain/simulation'
import { validateSimulationScenario } from './scenario'
import { distance, insidePolygon, lerp, moveToward, seededRandom } from './geometry'
import { runFromStudioKeyframes } from './studioKeyframes'

const otherSide = (side: TeamSide): TeamSide => side === 'home' ? 'away' : 'home'
const emptyMetrics = (): SimulationTeamMetrics => ({ possessionSeconds: 0, attemptedPasses: 0, completedPasses: 0, turnoversWon: 0, presses: 0, finalThirdEntries: 0, zoneEntries: 0, distanceMeters: 0 })
interface Agent extends SimulationParticipant {
  position: SimulationPosition
  anchor: SimulationPosition
  role: PlayerPosition | null
  tags: PlayerInstructionTag[]
}
interface Flight { side: TeamSide; passerId: string; receiverId: string; from: SimulationPosition; to: SimulationPosition; elapsed: number; duration: number }

interface FormatProfile {
  /** Pressing radius multiplier relative to the 11-a-side baseline ratio. */
  pressScale: number
  /** Counter/transition running boost, kept inside the hard per-agent speed cap. */
  transitionSpeed: number
  /** Lateral spacing multiplier used by width instructions. */
  spacing: number
  /** How far a fly keeper joins the build-up, as a ratio of pitch length. */
  flyKeeperAdvance: number
  /** Pass interval multiplier when a keeper/defender distributes quickly. */
  quickDistribute: number
  /** Additional pass interval ratio for holding the ball up. */
  holdUpExtra: number
}

const FORMAT_PROFILES: Record<MatchFormatId, FormatProfile> = {
  '11-a-side': { pressScale: 1, transitionSpeed: 1, spacing: 1, flyKeeperAdvance: 0.16, quickDistribute: 0.34, holdUpExtra: 0.6 },
  '7-a-side': { pressScale: 0.94, transitionSpeed: 1.08, spacing: 0.95, flyKeeperAdvance: 0.2, quickDistribute: 0.32, holdUpExtra: 0.55 },
  '5-a-side': { pressScale: 0.88, transitionSpeed: 1.16, spacing: 0.9, flyKeeperAdvance: 0.26, quickDistribute: 0.24, holdUpExtra: 0.45 },
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value))

/** All movement and target offsets below are ratios of pitch length/width (or goal width for posts). */
const MENTALITY_DEPTH_RATIO: Record<string, number> = {
  'very-defensive': -8 / 105,
  defensive: -4 / 105,
  balanced: 0,
  attacking: 4 / 105,
  'very-attacking': 8 / 105,
}
const PRESSING_RATIO: Record<string, number> = { high: 18 / 105, mid: 10 / 105, low: 5 / 105 }
const ZONE_PRESS_RATIO = 10 / 105
const AGGRESSIVE_PRESS_RATIO = 6 / 105
const DELAY_PRESS_RATIO = 4 / 105
const DEFENSIVE_LINE_RATIO = 8 / 105
/** Tag-driven depth biases, all expressed as ratios of pitch length. */
const PUSH_HIGHER_RATIO = 0.1
const DROP_DEEPER_RATIO = 0.07
const RUN_IN_BEHIND_RATIO = 0.06
const STAY_FORWARD_ATTACK_RATIO = 0.06
const COME_BACK_ON_DEFENCE_RATIO = 0.09

function isDefensiveRole(role: PlayerPosition | null): boolean {
  return role === 'GK' || role === 'LB' || role === 'LCB' || role === 'CB' || role === 'RCB' || role === 'RB' || role === 'LWB' || role === 'RWB'
}

function effectivePassInterval(
  base: number,
  tags: readonly PlayerInstructionTag[],
  role: PlayerPosition | null,
  profile: FormatProfile,
): number {
  if (tags.includes('distribute-quickly') && isDefensiveRole(role)) return base * profile.quickDistribute
  if (tags.includes('hold-up-ball')) return base * (1 + profile.holdUpExtra)
  if (tags.includes('dribble-more')) return base * 1.12
  return base
}

/** A bounded, pure geometric rehearsal. No match probabilities, scores or observed-match claims. */
export function simulateScenario(scenario: SimulationScenario): SimulationRun {
  validateSimulationScenario(scenario)
  // Saved Studio keyframes are an authored sequence: play them verbatim and
  // never replace them with procedural match movement.
  const savedKeyframes = runFromStudioKeyframes(scenario)
  if (savedKeyframes) return savedKeyframes

  const random = seededRandom(scenario.seed)
  const { length, width } = scenario.workspace.pitch.dimensions
  const format = scenario.workspace.format
  const profile = FORMAT_PROFILES[format]
  const metres = (point: SimulationPosition): SimulationPosition => ({ x: point.x * length, y: point.y * width })
  const clampPoint = (point: SimulationPosition): SimulationPosition => ({ x: clamp(point.x, 0, length), y: clamp(point.y, 0, width) })
  const controlDistance = 0.011 * length
  const snapDistance = 0.0085 * length
  const halfWidth = width / 2

  const roleFor = (participant: SimulationParticipant): PlayerPosition | null =>
    scenario.workspace[participant.side].lineup.find((slot) => slot.id === participant.slotId)?.position ?? null

  const agents: Agent[] = scenario.participants.map((player) => ({
    ...player,
    position: metres(player.start),
    anchor: metres(player.start),
    role: roleFor(player),
    // Unknown/legacy tags are ignored and conflicting pairs resolve deterministically.
    tags: resolvePlayerInstructionTags(player.instruction.tags),
  }))
  const closest = (side: TeamSide, point: SimulationPosition): Agent | null => {
    const sideAgents = agents.filter((player) => player.side === side)
    if (!sideAgents.length) return null
    return sideAgents.reduce((best, player) => distance(player.position, point) < distance(best.position, point) ? player : best)
  }
  let ball = metres(scenario.ballStart)
  let possession = scenario.possession
  let carrier: Agent | null = closest(possession, ball)
  let flight: Flight | null = null
  let time = 0
  let tick = 0
  const passIntervalFor = (agent: Agent | null): number =>
    effectivePassInterval(scenario.parameters.passInterval, agent?.tags ?? [], agent?.role ?? null, profile)
  let nextPass = passIntervalFor(carrier)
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
      .filter((entry) => entry.gap <= Math.min(length * 0.12, length * 0.0952)).sort((a, b) => a.gap - b.gap)[0]
    if (route) routes.set(player.id, route.drawing.points.map(metres))
  }

  const penaltyArea = scenario.workspace.pitch.markings.penaltyArea
  const penaltyDepthRatio = (penaltyArea.kind === 'box' ? penaltyArea.depth : penaltyArea.radius) / length
  const goalWidth = scenario.workspace.pitch.markings.goal.width
  // Outfield-only instruction: goalkeepers keep the base tackle radius.
  const tackleRadiusFor = (agent: Agent): number => scenario.parameters.tackleRadius * (!agent.goalkeeper && agent.tags.includes('tackle-harder') ? 1.35 : 1)
  const lastOpponentLineX = (side: TeamSide): number => {
    const opponents = agents.filter((player) => player.side !== side && !player.goalkeeper)
    const pool = opponents.length ? opponents : agents.filter((player) => player.side !== side)
    if (!pool.length) return side === 'home' ? length * 0.75 : length * 0.25
    return side === 'home' ? Math.max(...pool.map((player) => player.position.x)) : Math.min(...pool.map((player) => player.position.x))
  }

  while (time < scenario.duration - 1e-8) {
    const dt = Math.min(scenario.tickSeconds, scenario.duration - time)
    time = Math.min(scenario.duration, Number((time + dt).toFixed(8)))
    tick += 1
    metrics[possession].possessionSeconds += dt
    const normalizedBall = { x: ball.x / length, y: ball.y / width }
    const nextPressing = new Set<string>()

    // Deterministic marking / box-run / post assignments prevent teammates stacking on the same target.
    const markAssignments = new Map<string, Agent>()
    for (const side of ['home', 'away'] as const) {
      const markers = agents.filter((player) => player.side === side && !player.goalkeeper && player.tags.includes('man-mark'))
      const pool = agents.filter((player) => player.side !== side && !player.goalkeeper)
      for (const marker of markers) {
        if (!pool.length) break
        let bestIndex = 0
        let bestDistance = Infinity
        pool.forEach((opponent, index) => {
          const gap = distance(opponent.position, marker.anchor)
          if (gap < bestDistance - 1e-9) { bestDistance = gap; bestIndex = index }
        })
        markAssignments.set(marker.id, pool[bestIndex]!)
        pool.splice(bestIndex, 1)
      }
    }
    const boxRunnerIndex = new Map<string, number>()
    for (const side of ['home', 'away'] as const) {
      let index = 0
      for (const player of agents) {
        if (player.side !== side || player.goalkeeper) continue
        if (player.tags.includes('get-into-box') || player.tags.includes('late-arrival-in-box')) boxRunnerIndex.set(player.id, index++)
      }
    }
    const postDefenderOrder = new Map<string, number>()
    for (const side of ['home', 'away'] as const) {
      agents.filter((player) => player.side === side && !player.goalkeeper && player.tags.includes('mark-posts'))
        .sort((a, b) => a.anchor.y - b.anchor.y || a.id.localeCompare(b.id))
        .forEach((player, index) => postDefenderOrder.set(player.id, index))
    }

    // Targets use the previous frame's positions; iteration order cannot grant movement advantage.
    const planned = agents.map((player) => {
      const tactics = scenario.workspace[player.side].tactics
      const attacking = player.side === possession
      const direction = player.side === 'home' ? 1 : -1
      const tags = player.tags
      const isGoalkeeper = player.goalkeeper
      const ownGoalX = direction > 0 ? 0 : length
      const oppGoalX = direction > 0 ? length : 0
      const ballDepth = direction > 0 ? ball.x : length - ball.x
      const ballInOwnHalf = ballDepth <= length * 0.5
      const ballInOwnThird = ballDepth <= length / 3
      const ballInFinalThird = direction > 0 ? ball.x >= (length * 2) / 3 : ball.x <= length / 3
      const ballInFinalTwoThirds = ballDepth >= length / 3
      const anchorOffsetY = player.anchor.y - halfWidth
      const sideSign = anchorOffsetY < 0 ? -1 : anchorOffsetY > 0 ? 1 : (ball.y < halfWidth ? -1 : 1)
      // Deep danger / set-piece post marking, scaled to the format's goal width.
      const markingPosts = !attacking && tags.includes('mark-posts') && ballInOwnThird
      let speedMultiplier = 1
      let target: SimulationPosition

      if (isGoalkeeper) {
        // Goalkeepers only interpret goalkeeper-relevant instructions; outfield tags are role-gated out.
        const baseDepth = 0.0286 * length
        let depth = baseDepth
        if (attacking && tags.includes('fly-keeper-join-build-up')) depth = Math.max(depth, profile.flyKeeperAdvance * length)
        if (tags.includes('sweeper-keeper') && ballInOwnHalf) {
          const sweepDepth = clamp(ballDepth - 0.06 * length, baseDepth, (penaltyDepthRatio + 0.012) * length)
          depth = Math.max(depth, sweepDepth)
        }
        // Stay inside the defensive half even when flying as an extra build-up player.
        depth = Math.min(depth, length * 0.36)
        let gx = ownGoalX + direction * depth
        let gy = width / 2 + (ball.y - width / 2) * 0.25
        if (markingPosts) {
          // Near post on the ball side; the offset scales with the format's goal width (futsal 3 m).
          gx = ownGoalX + direction * (0.022 * length)
          gy = width / 2 + (ball.y < width / 2 ? -1 : 1) * goalWidth * 0.42
        }
        target = { x: gx, y: gy }
      } else {
        const widthScale = tactics.width === 'wide' ? 1 + 0.2 * profile.spacing : tactics.width === 'narrow' ? 1 - 0.25 * profile.spacing : 1
        target = { x: player.anchor.x, y: width / 2 + anchorOffsetY * widthScale }

        // A. Duty: defend drops 9–12% of pitch length, support balances, attack pushes 8–15%.
        target.x += direction * (MENTALITY_DEPTH_RATIO[tactics.mentality] ?? 0) * length
        const duty = player.instruction.duty
        if (duty === 'defend') {
          const restDefenceExtra = tactics.transition === 'rest-defense' && attacking ? 0.02 : 0
          const depthRatio = Math.min(0.12, 0.09 + (attacking ? 0.01 : 0) + restDefenceExtra)
          target.x -= direction * length * depthRatio
        } else if (duty === 'attack') {
          const progress = clamp(ballDepth / length, 0, 1)
          const depthRatio = Math.min(0.15, attacking ? 0.12 + 0.03 * progress : 0.08)
          target.x += direction * length * depthRatio
          if (attacking) speedMultiplier *= 1.04
        }
        target.x += (ball.x - length / 2) * (attacking ? 0.22 : 0.12) * (duty === 'defend' ? 0.55 : duty === 'attack' ? 1.05 : 1)

        if (!attacking) {
          const lineOffset = tactics.defensiveLine === 'high' ? DEFENSIVE_LINE_RATIO : tactics.defensiveLine === 'low' ? -DEFENSIVE_LINE_RATIO : 0
          target.x += direction * lineOffset * length
          const line = drawings.find((drawing) => drawing.kind === 'defensive-line' && drawing.team === player.side)
          if (line && duty === 'defend') target.x = line.points.reduce((sum, point) => sum + point.x * length, 0) / line.points.length
        } else if (tactics.transition === 'counter') {
          target.x += direction * 0.0476 * length * profile.transitionSpeed
          speedMultiplier *= profile.transitionSpeed
        }

        // Support duty: balanced depth, subtle ball-side shift and support triangles around the ball.
        if (duty === 'support') {
          target.y += (ball.y - target.y) * (attacking ? 0.1 : 0.14)
          if (attacking && distance(player.anchor, ball) > 0.22 * length) {
            const triangle = {
              x: ball.x - direction * 0.12 * length,
              y: ball.y + (anchorOffsetY < 0 ? -1 : 1) * 0.12 * width,
            }
            target = lerp(target, triangle, 0.12)
          }
        }
        // Defend duty when attacking: rest defence protects the central lane.
        if (duty === 'defend' && attacking) {
          const laneY = width / 2 + (ball.y - width / 2) * 0.35
          target.y += (laneY - target.y) * 0.25
        }

        // C/B. Position and run instructions.
        if (tags.includes('drop-deeper')) target.x -= direction * DROP_DEEPER_RATIO * length
        if (tags.includes('push-higher')) target.x += direction * PUSH_HIGHER_RATIO * length
        if (attacking && tags.includes('stay-forward')) {
          // Stay-forward is an attacking instruction too: hold a high line and
          // attack the space in front rather than only declining to track back.
          target.x += direction * STAY_FORWARD_ATTACK_RATIO * length
          speedMultiplier *= 1.04
        }

        if (attacking && tags.includes('run-in-behind')) {
          const lineX = lastOpponentLineX(player.side)
          const behindX = lineX + direction * RUN_IN_BEHIND_RATIO * length
          // Attack the space behind the line, but never pull a runner who is
          // already beyond it back toward the ball.
          target.x = direction > 0 ? Math.max(target.x, behindX) : Math.min(target.x, behindX)
          target.y = width / 2 + (target.y - width / 2) * 0.82
          speedMultiplier *= 1.08 * profile.transitionSpeed
        }

        const wideRatio = Math.max(0.78, Math.min(0.92, 0.88 * profile.spacing))
        if (tags.includes('overlap')) {
          target.y = width / 2 + sideSign * wideRatio * halfWidth
          if (attacking && ballInFinalTwoThirds) {
            const runX = ball.x + direction * 0.06 * length
            target.x = direction > 0 ? Math.max(target.x, runX) : Math.min(target.x, runX)
            speedMultiplier *= 1.05 * profile.transitionSpeed
          }
        }
        if (tags.includes('underlap')) {
          target.y = width / 2 + sideSign * 0.42 * profile.spacing * halfWidth
          if (attacking && ballInFinalTwoThirds) {
            const runX = ball.x + direction * 0.05 * length
            target.x = direction > 0 ? Math.max(target.x, runX) : Math.min(target.x, runX)
            speedMultiplier *= 1.04 * profile.transitionSpeed
          }
        }
        if (tags.includes('stay-wide')) target.y = width / 2 + sideSign * wideRatio * halfWidth
        if (tags.includes('stay-narrow')) target.y = width / 2 + anchorOffsetY * Math.max(0.35, 0.4 * profile.spacing)
        if (tags.includes('cut-inside') && attacking && ballInFinalTwoThirds && Math.abs(anchorOffsetY) > 0.2 * halfWidth) {
          const progress = clamp((ballDepth - length / 3) / ((length * 2) / 3), 0, 1)
          const cutBlend = Math.min(0.85, 0.5 + 0.35 * progress)
          target.y = width / 2 + anchorOffsetY * (1 - cutBlend)
          target.x += direction * length * (0.03 + 0.04 * progress)
          speedMultiplier *= 1.04 * profile.transitionSpeed
        }
        if (tags.includes('stay-central')) {
          const centralLimit = 0.24 * halfWidth
          target.y = width / 2 + clamp(anchorOffsetY * 0.22, -centralLimit, centralLimit)
        }
        if (tags.includes('drift-wide')) {
          const driftY = width / 2 + sideSign * 0.82 * profile.spacing * halfWidth
          target.y += (driftY - target.y) * (attacking ? 0.7 : 0.3)
        }
        if (attacking && tags.includes('come-short')) {
          const shortPoint = { x: ball.x - direction * 0.1 * length, y: ball.y + sideSign * 0.1 * width }
          target = lerp(target, shortPoint, 0.65)
        }
        if (attacking && tags.includes('show-for-ball')) target = lerp(target, ball, 0.4)

        if (attacking && ballInOwnThird && tags.includes('drop-between-defenders') && (player.role === 'CDM' || player.role === 'CM')) {
          const centreBacks = agents.filter((mate) => mate.side === player.side && (mate.role === 'CB' || mate.role === 'LCB' || mate.role === 'RCB'))
          const fallbackX = ownGoalX + direction * (penaltyDepthRatio + 0.03) * length
          const average = (values: number[], fallback: number) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback
          const cbX = average(centreBacks.map((mate) => mate.position.x), fallbackX)
          const cbY = average(centreBacks.map((mate) => mate.position.y), width / 2)
          target = { x: cbX - direction * 0.015 * length, y: cbY }
        }

        // Box runners can start their run once the team is past its own third;
        // gating this on the final third hid the instruction entirely in
        // smaller formats where the ball often never travels that far.
        if (attacking && ballInFinalTwoThirds) {
          const runnerIndex = boxRunnerIndex.get(player.id)
          if (runnerIndex !== undefined && tags.includes('get-into-box')) {
            const spots = [-0.12, 0.12, -0.2, 0.2, 0, -0.06, 0.06]
            const spot = spots[runnerIndex % spots.length]!
            target = { x: oppGoalX - direction * (0.075 + (runnerIndex % 2) * 0.025) * length, y: width / 2 + spot * width }
            speedMultiplier *= 1.05 * profile.transitionSpeed
          } else if (runnerIndex !== undefined && tags.includes('late-arrival-in-box')) {
            const spots = [-0.16, 0.16, -0.26, 0.26, 0, -0.08, 0.08]
            const spot = spots[runnerIndex % spots.length]!
            target = { x: oppGoalX - direction * (0.13 + (runnerIndex % 2) * 0.02) * length, y: width / 2 + spot * width }
            speedMultiplier *= 1.04 * profile.transitionSpeed
          } else if (ballInFinalThird && (tags.includes('shoot-more-often') || tags.includes('get-into-box') || tags.includes('late-arrival-in-box'))) {
            const pocket = { x: oppGoalX - direction * 0.075 * length, y: width / 2 + sideSign * 0.1 * width }
            target = pocket
            speedMultiplier *= 1.04
          }
        }

        const route = routes.get(player.id)
        if (attacking && route && !tags.includes('hold-position')) {
          const progress = Math.min(1, time / Math.max(5, scenario.duration * 0.6)) * (route.length - 1)
          const index = Math.min(route.length - 2, Math.floor(progress))
          target = lerp(route[index]!, route[index + 1]!, progress - index)
        }

        if (!attacking) {
          if (markingPosts) {
            // Two markers split near/far posts; extra markers stagger slightly off the line.
            const postIndex = postDefenderOrder.get(player.id) ?? 0
            const ballSide = ball.y < width / 2 ? -1 : 1
            const postSign = postIndex % 2 === 0 ? ballSide : -ballSide
            const postWave = Math.floor(postIndex / 2)
            target = {
              x: ownGoalX + direction * (0.018 + postWave * 0.008) * length,
              y: width / 2 + postSign * goalWidth * 0.42,
            }
          } else {
            if (tags.includes('man-mark')) {
              const opponent = markAssignments.get(player.id)
              if (opponent) {
                // Goal-side shadow of the assigned opponent; never more than one marker per opponent.
                target = { x: opponent.position.x - direction * 0.035 * length, y: opponent.position.y }
              }
            }
            if (tags.includes('cover-space')) {
              const coverPoint = { x: ball.x - direction * 0.16 * length, y: width / 2 + (ball.y - width / 2) * 0.45 }
              target = lerp(target, clampPoint(coverPoint), 0.55)
            }
            if (tags.includes('cut-passing-lanes')) {
              const opponents = agents.filter((candidate) => candidate.side !== player.side)
              const ballSide = carrier && carrier.side !== player.side ? carrier : closest(possession, ball)
              const options = opponents.filter((candidate) => !candidate.goalkeeper && candidate.id !== ballSide?.id)
              const attackerDirection = -direction
              const dangerous = options.length
                ? options.reduce((best, candidate) => {
                    const threat = attackerDirection > 0 ? candidate.position.x : -candidate.position.x
                    const bestThreat = attackerDirection > 0 ? best.position.x : -best.position.x
                    return threat > bestThreat + 1e-9 ? candidate : best
                  })
                : null
              const dangerPoint = dangerous ? dangerous.position : { x: ownGoalX, y: width / 2 }
              const lanePoint = ballSide ? lerp(ballSide.position, dangerPoint, 0.55) : dangerPoint
              target = lerp(target, lanePoint, 0.75)
            }
          }
        }

        // D. Defensive pressing overlay (free defenders only; specialists hold their assignment).
        const holdsSpecialAssignment = tags.includes('hold-position') || tags.includes('man-mark') || tags.includes('cover-space') || tags.includes('cut-passing-lanes') || markingPosts
        if (!attacking && !holdsSpecialAssignment) {
          const zonePress = drawings.some((drawing) => drawing.kind === 'pressing-zone' && (!drawing.team || drawing.team === player.side) && insidePolygon(normalizedBall, drawing.points))
          let pressRadius = length * (PRESSING_RATIO[tactics.pressing] ?? PRESSING_RATIO.mid!) * profile.pressScale
          if (zonePress) pressRadius += length * ZONE_PRESS_RATIO * profile.pressScale
          if (tags.includes('press-aggressively')) pressRadius += length * AGGRESSIVE_PRESS_RATIO * profile.pressScale
          if (tags.includes('delay-press')) pressRadius = Math.max(0, pressRadius - length * DELAY_PRESS_RATIO * profile.pressScale)
          if (tags.includes('tackle-harder')) pressRadius += length * 0.02
          if (distance(player.position, ball) < pressRadius) {
            nextPressing.add(player.id)
            if (!pressing.has(player.id)) { emit('press', player.side, player.id); metrics[player.side].presses += 1 }
            if (tags.includes('delay-press')) {
              // Containment buffer: stay goal-side at a set distance and channel the carrier sideways.
              const buffer = 0.055 * length
              const contain = {
                x: ball.x - direction * buffer,
                y: clamp(ball.y + (ball.y < width / 2 ? -1 : 1) * width * 0.08, 0, width),
              }
              target = lerp(target, contain, 0.85)
              speedMultiplier *= 0.95
            } else {
              target = { ...ball }
              if (tags.includes('press-aggressively')) speedMultiplier *= 1.18
            }
          }
        }

        if (!attacking && tags.includes('come-back-on-defence') && !markingPosts) {
          target.x -= direction * COME_BACK_ON_DEFENCE_RATIO * length
          target.y += (width / 2 - target.y) * 0.2
        }

        if (tags.includes('hold-position') && carrier?.id !== player.id && flight?.receiverId !== player.id) {
          target = { ...player.anchor }
        }
      }

      if (flight?.receiverId === player.id) target = { ...flight.to }
      if (!flight && carrier?.id === player.id) {
        if (distance(player.position, ball) > controlDistance) {
          target = { ...ball }
        } else if (tags.includes('hold-up-ball')) {
          // Shield the ball and wait for runners instead of immediately progressing it.
          target = { ...player.position }
        } else {
          const duty = player.instruction.duty
          const instructedCarryRatio = tags.includes('run-in-behind')
            ? 0.05
            : tags.includes('push-higher') || tags.includes('get-into-box')
              ? 0.035
              : tags.includes('stay-forward')
                ? 0.03
                : tags.includes('late-arrival-in-box')
                  ? 0.03
                  : duty === 'attack'
                    ? 0.03
                    : duty === 'defend'
                      ? 0.012
                      : 0.02
          const carryRatio = tags.includes('dribble-more')
            ? 0.05
            : tags.includes('shoot-more-often') && attacking && (direction > 0 ? ball.x >= (length * 2) / 3 : ball.x <= length / 3)
              ? 0.045
              : instructedCarryRatio
          target = { x: player.position.x + direction * length * carryRatio, y: player.position.y }
          if (tags.includes('dribble-more')) speedMultiplier *= 1.12
          if (tags.includes('shoot-more-often') && attacking && (direction > 0 ? ball.x >= (length * 2) / 3 : ball.x <= length / 3)) speedMultiplier *= 1.08
        }
      }

      if (!isGoalkeeper) {
        if (attacking && tags.includes('stay-back-while-attacking')) {
          // Hard cap near halfway while the team is in possession.
          target.x = direction > 0 ? Math.min(target.x, length / 2) : Math.max(target.x, length / 2)
        }
        if (!attacking && tags.includes('stay-forward')) {
          // No tracking back into the defensive half when the opponent has the ball.
          target.x = direction > 0 ? Math.max(target.x, length / 2) : Math.min(target.x, length / 2)
        }
      }

      return { target: clampPoint(target), speedMultiplier: clamp(speedMultiplier, 0.8, 1.2) }
    })

    pressing = nextPressing
    agents.forEach((player, index) => {
      const plannedMove = planned[index]!
      // Explicit shared speed assumption; reduced by at most 15% over a three-minute rehearsal.
      const speed = scenario.parameters.playerSpeed * (1 - 0.15 * time / 180) * plannedMove.speedMultiplier
      const gap = distance(player.position, plannedMove.target)
      if (gap < 0.002) return
      const next = clampPoint(moveToward(player.position, plannedMove.target, speed * dt))
      const travelled = distance(player.position, next)
      playerDistances[player.id]! += travelled
      metrics[player.side].distanceMeters += travelled
      player.position = next
    })
    if (flight) {
      flight.elapsed += dt
      ball = clampPoint(lerp(flight.from, flight.to, Math.min(1, flight.elapsed / flight.duration)))
      const defender = closest(otherSide(possession), ball)
      if (defender && distance(defender.position, ball) <= tackleRadiusFor(defender)) {
        possession = defender.side; carrier = defender; flight = null; ball = { ...defender.position }
        metrics[possession].turnoversWon += 1; emit('turnover', possession, defender.id)
        tackleAfter = time + 2; nextPass = time + passIntervalFor(defender); inFinalThird = false
      } else if (flight.elapsed >= flight.duration) {
        const completed = flight
        const receiver = agents.find((player) => player.id === completed.receiverId)
        if (receiver) {
          carrier = receiver
          emit('reception', possession, receiver.id, completed.passerId)
          metrics[possession].completedPasses += 1
        }
        flight = null; nextPass = time + passIntervalFor(receiver ?? null)
      }
    } else if (carrier) {
      if (distance(carrier.position, ball) <= scenario.parameters.playerSpeed * dt * 1.2 + snapDistance) ball = { ...carrier.position }
      const defender = closest(otherSide(possession), ball)
      if (defender && time >= tackleAfter && distance(defender.position, ball) <= tackleRadiusFor(defender)) {
        possession = defender.side; carrier = defender; ball = { ...defender.position }
        metrics[possession].turnoversWon += 1; emit('turnover', possession, defender.id)
        tackleAfter = time + 2; nextPass = time + passIntervalFor(defender); inFinalThird = false
      } else if (time >= nextPass && distance(carrier.position, ball) < controlDistance) {
        const tactics = scenario.workspace[possession].tactics
        const candidates = agents.filter((player) => player.side === possession && player.id !== carrier!.id)
        const passingLines = drawings.filter((drawing) => drawing.kind === 'pass' && (!drawing.team || drawing.team === possession) && distance(metres(drawing.points[0]!), ball) < 0.0952 * length)
        const carrierTags = carrier.tags
        const shortGame = carrierTags.includes('shorter-passing') || (!carrierTags.includes('direct-passing') && tactics.buildUp === 'short')
        const directGame = carrierTags.includes('direct-passing') || (!carrierTags.includes('shorter-passing') && tactics.buildUp === 'direct')
        const risky = carrierTags.includes('take-risks')
        const shooter = carrierTags.includes('shoot-more-often')
        const progressWeight = directGame ? 1 : shortGame ? 0.12 : 0.35
        const gapWeight = shortGame ? 1.35 : directGame ? 0.04 : 0.15
        const opennessWeight = risky ? 0.42 : 0.7
        const inFinalThird = possession === 'home' ? ball.x >= (length * 2) / 3 : ball.x <= length / 3
        const scored = candidates.map((player) => {
          const gap = distance(ball, player.position)
          const nearestOpponent = closest(otherSide(possession), player.position)
          const openness = nearestOpponent ? distance(nearestOpponent.position, player.position) : length
          const progress = (player.position.x - ball.x) * (possession === 'home' ? 1 : -1)
          const preferred = passingLines.some((drawing) => distance(metres(drawing.points.at(-1)!), player.position) < 0.0952 * length)
          const riskBonus = risky ? Math.max(0, progress) * 0.25 : 0
          const shootBonus = shooter && inFinalThird ? Math.max(0, progress) * 0.2 : 0
          return { player, score: openness * opennessWeight + progress * progressWeight - gap * gapWeight + (preferred ? 25 : 0) + riskBonus + shootBonus + random() * 0.5 }
        }).sort((a, b) => b.score - a.score)
        const receiver = scored[0]?.player
        if (receiver) {
          flight = { side: possession, passerId: carrier.id, receiverId: receiver.id, from: { ...ball }, to: { ...receiver.position }, elapsed: 0, duration: Math.max(dt, distance(ball, receiver.position) / scenario.parameters.ballSpeed) }
          emit('pass', possession, carrier.id, receiver.id); metrics[possession].attemptedPasses += 1
          carrier = null
        }
        nextPass = time + passIntervalFor(carrier)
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
