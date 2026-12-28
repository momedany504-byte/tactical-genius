import {
  formationPointToGlobal,
  frameStartTimes,
  getBuiltInFormation,
  simulationPlayerKey,
} from '@/domain'
import type {
  Formation,
  LineupSlot,
  MatchFormatId,
  NormalizedPoint,
  PitchDimensions,
  Player,
  PlayerPosition,
  SessionWorkspace,
  SimulationKeyframe,
  SimulationTimeline,
  Squad,
  TeamColors,
  TeamSetup,
  TeamSide,
} from '@/domain'
import {
  drawArrow,
  ellipsizeLine,
  fillRoundedRect,
  fontString,
  readableInk,
  roundedRectPath,
  strokeRoundedRect,
  withAlpha,
} from './canvas'
import { formatLabel, packCopy, packFormat, teamDisplayName } from './copy'
import type { PackLanguage } from './copy'
import { resolvePackBranding } from './branding'
import type { PackBranding } from './branding'
import { drawExportWatermark } from '@/services/export/watermark'

export const COMPARISON_WIDTH = 2400
export const COMPARISON_HEIGHT = 1360
/** Movements below half a metre are treated as noise for the movement count. */
export const COMPARISON_MOVED_MIN_METERS = 0.5

export interface ComparisonRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ComparisonLayout {
  width: number
  height: number
  margin: number
  titleBaselineY: number
  descriptionBaselineY: number
  badge: ComparisonRect
  panels: readonly [ComparisonPanelLayout, ComparisonPanelLayout]
  legendBaselineY: number
  footerRuleY: number
  footerBaselineY: number
}

export interface ComparisonPanelLayout {
  panel: ComparisonRect
  pitchArea: ComparisonRect
  pitch: ComparisonRect
  labelBaselineY: number
  captionBaselineY: number
  statsBaselineY: number
}

function fitPitchInArea(area: ComparisonRect, aspect: number): ComparisonRect {
  const width = Math.max(1, area.width)
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? Math.min(3, Math.max(0.65, aspect)) : 105 / 68
  let pitchWidth = width
  let pitchHeight = pitchWidth / safeAspect
  if (pitchHeight > area.height) {
    pitchHeight = area.height
    pitchWidth = pitchHeight * safeAspect
  }
  return {
    x: area.x + (area.width - pitchWidth) / 2,
    y: area.y + (area.height - pitchHeight) / 2,
    width: pitchWidth,
    height: pitchHeight,
  }
}

/** Pure canvas geometry used by the renderer and by Node tests. */
export function buildComparisonLayout(options: { aspect?: number } = {}): ComparisonLayout {
  const width = COMPARISON_WIDTH
  const height = COMPARISON_HEIGHT
  const margin = 72
  const panelGap = 44
  const panelTop = 220
  const panelHeight = 930
  const panelWidth = (width - margin * 2 - panelGap) / 2
  const panels = [0, 1].map((index): ComparisonPanelLayout => {
    const panel: ComparisonRect = {
      x: margin + index * (panelWidth + panelGap),
      y: panelTop,
      width: panelWidth,
      height: panelHeight,
    }
    const pitchArea: ComparisonRect = {
      x: panel.x + 34,
      y: panel.y + 94,
      width: panel.width - 68,
      height: 700,
    }
    return {
      panel,
      pitchArea,
      pitch: fitPitchInArea(pitchArea, options.aspect ?? 105 / 68),
      labelBaselineY: panel.y + 62,
      captionBaselineY: pitchArea.y + pitchArea.height + 44,
      statsBaselineY: pitchArea.y + pitchArea.height + 86,
    }
  }) as [ComparisonPanelLayout, ComparisonPanelLayout]
  return {
    width,
    height,
    margin,
    titleBaselineY: 118,
    descriptionBaselineY: 170,
    badge: { x: width - margin - 430, y: 58, width: 430, height: 58 },
    panels,
    legendBaselineY: 1212,
    footerRuleY: 1268,
    footerBaselineY: 1310,
  }
}

export function mapComparisonPoint(point: NormalizedPoint, pitch: ComparisonRect): { x: number; y: number } {
  return {
    x: pitch.x + point.x * pitch.width,
    y: pitch.y + point.y * pitch.height,
  }
}

export interface KeyframePair {
  first: SimulationKeyframe
  last: SimulationKeyframe
  frameCount: number
  firstIndex: number
  lastIndex: number
  sharedKeys: string[]
  firstStartSeconds: number
  lastStartSeconds: number
}

/** Validates a stored keyframe position: finite, inside the normalized pitch. */
export function isValidComparisonPoint(value: unknown): value is readonly [number, number] {
  return Array.isArray(value)
    && value.length >= 2
    && typeof value[0] === 'number'
    && typeof value[1] === 'number'
    && Number.isFinite(value[0])
    && Number.isFinite(value[1])
    && value[0] >= 0
    && value[0] <= 1
    && value[1] >= 0
    && value[1] <= 1
}

/**
 * Chooses the first and last keyframes only when the timeline is valid for a
 * comparison: at least two frames and at least one player with usable
 * positions in both. Otherwise the caller can fall back to formation data.
 */
function isKeyframeList(value: unknown): value is readonly SimulationKeyframe[] {
  return Array.isArray(value)
}

export function selectKeyframePair(
  frames: readonly SimulationKeyframe[] | Pick<SimulationTimeline, 'frames'> | null | undefined,
): KeyframePair | null {
  const list: readonly SimulationKeyframe[] | undefined = isKeyframeList(frames)
    ? frames
    : frames
      ? frames.frames
      : undefined
  if (!list || list.length < 2) return null
  const first = list[0]
  const last = list[list.length - 1]
  if (!first || !last || !first.players || !last.players) return null
  const sharedKeys = Object.keys(first.players).filter((key) => {
    const start = first.players[key]
    const end = last.players[key]
    return isValidComparisonPoint(start) && isValidComparisonPoint(end)
  })
  if (!sharedKeys.length) return null
  const times = frameStartTimes(list)
  return {
    first,
    last,
    frameCount: list.length,
    firstIndex: 0,
    lastIndex: list.length - 1,
    sharedKeys,
    firstStartSeconds: times[0] ?? 0,
    lastStartSeconds: times[list.length - 1] ?? 0,
  }
}

/** Built-in or custom formation matching the session format; never invents one. */
export function findSourceFormation(
  team: Pick<TeamSetup, 'formationId'>,
  format: MatchFormatId,
  customFormations: readonly Formation[] = [],
): Formation | null {
  if (!team.formationId) return null
  const custom = customFormations.find((formation) => formation.id === team.formationId && formation.format === format)
  if (custom) return custom
  const builtin = getBuiltInFormation(team.formationId)
  return builtin && builtin.format === format ? builtin : null
}

export interface ComparisonPlayer {
  id: string
  side: TeamSide
  playerKey: string
  slotKey: string
  slotLabel: string
  position: PlayerPosition
  playerId: string | null
  playerName: string | null
  shirtNumber: number | null
  isCaptain: boolean
  isGoalkeeper: boolean
  kitColor: string
  baseline: NormalizedPoint
  adjusted: NormalizedPoint
  dx: number
  dy: number
  distanceMeters: number
  hasMoved: boolean
}

export interface TacticalComparisonModel {
  language: PackLanguage
  mode: 'keyframes' | 'formation'
  title: string
  sourceLabel: string
  description: string
  baselineLabel: string
  adjustedLabel: string
  baselineCaption: string
  adjustedCaption: string
  framesSummary: string | null
  players: ComparisonPlayer[]
  stats: {
    total: number
    moved: number
    averageDistanceMeters: number
  }
  statsLabel: string
  hasMovement: boolean
  dimensions: PitchDimensions
  formatLine: string
  footer: string
  branding: PackBranding
  legend: {
    homeName: string
    awayName: string
    homeColor: string
    awayColor: string
    movementLabel: string
  }
}

export interface TacticalComparisonInput {
  workspace: SessionWorkspace
  customFormations?: readonly Formation[]
  squads?: readonly Squad[]
  language: PackLanguage
  brandKit?: unknown
  /** Server-verified Pro output access; Free output keeps the subtle watermark. */
  isPro?: boolean
}

function playerIndex(squads: readonly Squad[]): Map<string, Player> {
  const map = new Map<string, Player>()
  for (const squad of squads) {
    for (const player of squad.players) {
      if (!map.has(player.id)) map.set(player.id, player)
    }
  }
  return map
}

function kitColorFor(slot: Pick<LineupSlot, 'position'>, colors: TeamColors): string {
  return slot.position === 'GK' ? colors.goalkeeper : colors.primary
}

function distanceDetails(
  baseline: NormalizedPoint,
  adjusted: NormalizedPoint,
  dimensions: PitchDimensions,
): { dx: number; dy: number; distanceMeters: number; hasMoved: boolean } {
  const dx = adjusted.x - baseline.x
  const dy = adjusted.y - baseline.y
  const distanceMeters = Math.hypot(dx * dimensions.length, dy * dimensions.width)
  return { dx, dy, distanceMeters, hasMoved: distanceMeters >= COMPARISON_MOVED_MIN_METERS }
}

function toComparisonPlayer(
  side: TeamSide,
  team: TeamSetup,
  slot: LineupSlot,
  playerKey: string,
  player: Player | undefined,
  baseline: NormalizedPoint,
  adjusted: NormalizedPoint,
  dimensions: PitchDimensions,
): ComparisonPlayer {
  return {
    id: `${side}:${playerKey}`,
    side,
    playerKey,
    slotKey: slot.key,
    slotLabel: slot.label,
    position: slot.position,
    playerId: slot.playerId,
    playerName: player?.fullName.trim() || null,
    shirtNumber: player?.shirtNumber ?? null,
    isCaptain: Boolean(slot.playerId && team.captainId === slot.playerId),
    isGoalkeeper: slot.position === 'GK',
    kitColor: kitColorFor(slot, team.colors),
    baseline: { x: baseline.x, y: baseline.y },
    adjusted: { x: adjusted.x, y: adjusted.y },
    ...distanceDetails(baseline, adjusted, dimensions),
  }
}

function collectKeyframePlayers(
  workspace: SessionWorkspace,
  pair: KeyframePair,
  players: ReadonlyMap<string, Player>,
): ComparisonPlayer[] {
  const shared = new Set(pair.sharedKeys)
  const entries: ComparisonPlayer[] = []
  for (const side of ['home', 'away'] as const) {
    const team = workspace[side]
    for (const slot of team.lineup) {
      const key = simulationPlayerKey(slot)
      if (!shared.has(key)) continue
      const start = pair.first.players[key]
      const end = pair.last.players[key]
      if (!isValidComparisonPoint(start) || !isValidComparisonPoint(end)) continue
      entries.push(toComparisonPlayer(
        side,
        team,
        slot,
        key,
        slot.playerId ? players.get(slot.playerId) : undefined,
        { x: start[0], y: start[1] },
        { x: end[0], y: end[1] },
        workspace.pitch.dimensions,
      ))
    }
  }
  return entries
}

function collectFormationPlayers(
  workspace: SessionWorkspace,
  customFormations: readonly Formation[],
  players: ReadonlyMap<string, Player>,
): ComparisonPlayer[] {
  const entries: ComparisonPlayer[] = []
  for (const side of ['home', 'away'] as const) {
    const team = workspace[side]
    const formation = findSourceFormation(team, workspace.format, customFormations)
    if (!formation) continue
    const originals = new Map(formation.slots.map((slot) => [slot.key, slot]))
    for (const slot of team.lineup) {
      const original = originals.get(slot.key)
      if (!original) continue
      const baseline = formationPointToGlobal({ x: original.x, y: original.y }, side)
      const adjusted = formationPointToGlobal({ x: slot.x, y: slot.y }, side)
      entries.push(toComparisonPlayer(
        side,
        team,
        slot,
        slot.key,
        slot.playerId ? players.get(slot.playerId) : undefined,
        baseline,
        adjusted,
        workspace.pitch.dimensions,
      ))
    }
  }
  return entries
}

function withStats(
  players: ComparisonPlayer[],
  language: PackLanguage,
): Pick<TacticalComparisonModel, 'stats' | 'statsLabel' | 'hasMovement'> {
  const moved = players.filter((player) => player.hasMoved).length
  const total = players.length
  const averageDistanceMeters = total
    ? Math.round((players.reduce((sum, player) => sum + player.distanceMeters, 0) / total) * 10) / 10
    : 0
  const copy = packCopy(language)
  return {
    stats: { total, moved, averageDistanceMeters },
    statsLabel: moved > 0
      ? packFormat(language, 'comparisonMovedSummary', { moved, total })
      : copy.comparisonNoMovement,
    hasMovement: moved > 0,
  }
}

function baseComparisonModel(
  input: TacticalComparisonInput,
  mode: TacticalComparisonModel['mode'],
  players: ComparisonPlayer[],
  captions: { baseline: string; adjusted: string; framesSummary: string | null },
): TacticalComparisonModel {
  const { workspace, language } = input
  const copy = packCopy(language)
  const keyframes = mode === 'keyframes'
  const branding = resolvePackBranding(input.brandKit, { pro: input.isPro !== false })
  return {
    language,
    mode,
    title: copy.comparisonTitle,
    sourceLabel: keyframes ? copy.comparisonKeyframesSource : copy.comparisonFormationSource,
    description: keyframes ? copy.comparisonKeyframesDescription : copy.comparisonFormationDescription,
    baselineLabel: copy.comparisonBaselineLabel,
    adjustedLabel: copy.comparisonAdjustedLabel,
    baselineCaption: captions.baseline,
    adjustedCaption: captions.adjusted,
    framesSummary: captions.framesSummary,
    players,
    ...withStats(players, language),
    dimensions: { ...workspace.pitch.dimensions },
    formatLine: formatLabel(workspace.format, language),
    footer: `${branding.source === 'club' ? branding.teamName : 'Tactical Genius'} · ${copy.comparisonFooter}`,
    branding,
    legend: {
      homeName: teamDisplayName(workspace.home.name, 'home', language),
      awayName: teamDisplayName(workspace.away.name, 'away', language),
      homeColor: workspace.home.colors.primary,
      awayColor: workspace.away.colors.primary,
      movementLabel: copy.comparisonLegendMovement,
    },
  }
}

/**
 * Builds the comparison model from real data only:
 *  1. valid first + last Studio keyframes with shared player positions, else
 *  2. linked formation slots (baseline) vs the adjusted lineup.
 * Returns `null` when neither source is available.
 */
export function buildTacticalComparison(input: TacticalComparisonInput): TacticalComparisonModel | null {
  const { workspace, customFormations = [], squads = [], language } = input
  const copy = packCopy(language)
  const players = playerIndex(squads)
  const pair = selectKeyframePair(workspace.simulation)
  if (pair) {
    const keyframePlayers = collectKeyframePlayers(workspace, pair, players)
    if (keyframePlayers.length) {
      return baseComparisonModel(input, 'keyframes', keyframePlayers, {
        baseline: `${copy.comparisonFirstKeyframe} · ${pair.firstStartSeconds.toFixed(1)}s`,
        adjusted: `${copy.comparisonLastKeyframe} · ${pair.lastStartSeconds.toFixed(1)}s`,
        framesSummary: packFormat(language, 'comparisonFramesSummary', { count: pair.frameCount }),
      })
    }
  }
  const formationPlayers = collectFormationPlayers(workspace, customFormations, players)
  if (!formationPlayers.length) return null
  return baseComparisonModel(input, 'formation', formationPlayers, {
    baseline: copy.comparisonOriginalSlots,
    adjusted: copy.comparisonAdjustedLineup,
    framesSummary: null,
  })
}

function drawPitch(
  ctx: CanvasRenderingContext2D,
  pitch: ComparisonRect,
): void {
  const { x, y, width, height } = pitch
  ctx.save()
  roundedRectPath(ctx, x, y, width, height, 18)
  ctx.clip()
  ctx.fillStyle = '#0C2B1B'
  ctx.fillRect(x, y, width, height)
  const stripes = 12
  for (let index = 0; index < stripes; index += 2) {
    ctx.fillStyle = '#0F3623'
    ctx.fillRect(x + (index * width) / stripes, y, width / stripes, height)
  }
  ctx.restore()

  const line = withAlpha('#E8FFF1', 0.42)
  const cx = x + width / 2
  const cy = y + height / 2
  ctx.strokeStyle = line
  ctx.lineWidth = 3.5
  ctx.lineCap = 'round'
  ctx.strokeRect(x + 1.5, y + 1.5, width - 3, height - 3)
  ctx.beginPath()
  ctx.moveTo(cx, y)
  ctx.lineTo(cx, y + height)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(cx, cy, width * (9.15 / 105), height * (9.15 / 68), 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, 5, 0, Math.PI * 2)
  ctx.fillStyle = line
  ctx.fill()

  const penaltyDepth = width * (16.5 / 105)
  const penaltyHeight = height * (40.32 / 68)
  const sixDepth = width * (5.5 / 105)
  const sixHeight = height * (18.32 / 68)
  ctx.strokeRect(x, cy - penaltyHeight / 2, penaltyDepth, penaltyHeight)
  ctx.strokeRect(x + width - penaltyDepth, cy - penaltyHeight / 2, penaltyDepth, penaltyHeight)
  ctx.strokeRect(x, cy - sixHeight / 2, sixDepth, sixHeight)
  ctx.strokeRect(x + width - sixDepth, cy - sixHeight / 2, sixDepth, sixHeight)

  const spotLeft = x + width * (11 / 105)
  const spotRight = x + width * (1 - 11 / 105)
  for (const spot of [spotLeft, spotRight]) {
    ctx.beginPath()
    ctx.arc(spot, cy, 4, 0, Math.PI * 2)
    ctx.fillStyle = line
    ctx.fill()
  }
  const arcX = width * (9.15 / 105)
  const arcY = height * (9.15 / 68)
  const arcAngle = 0.926
  ctx.beginPath()
  ctx.ellipse(spotLeft, cy, arcX, arcY, 0, -arcAngle, arcAngle)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(spotRight, cy, arcX, arcY, 0, Math.PI - arcAngle, Math.PI + arcAngle)
  ctx.stroke()

  const goalDepth = width * 0.014
  const goalHeight = height * (7.32 / 68)
  ctx.strokeRect(x - goalDepth, cy - goalHeight / 2, goalDepth, goalHeight)
  ctx.strokeRect(x + width, cy - goalHeight / 2, goalDepth, goalHeight)
}

const TOKEN_RADIUS = 28

function drawPlayerToken(
  ctx: CanvasRenderingContext2D,
  point: { x: number; y: number },
  player: ComparisonPlayer,
  language: PackLanguage,
  ghost = false,
): void {
  if (ghost) {
    ctx.beginPath()
    ctx.arc(point.x, point.y, TOKEN_RADIUS - 4, 0, Math.PI * 2)
    ctx.fillStyle = withAlpha(player.kitColor, 0.16)
    ctx.fill()
    ctx.strokeStyle = withAlpha('#FFFFFF', 0.28)
    ctx.setLineDash([6, 6])
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.setLineDash([])
    return
  }
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)'
  ctx.shadowBlur = 9
  ctx.shadowOffsetY = 3
  ctx.beginPath()
  ctx.arc(point.x, point.y, TOKEN_RADIUS, 0, Math.PI * 2)
  ctx.fillStyle = player.kitColor
  ctx.fill()
  ctx.restore()
  ctx.beginPath()
  ctx.arc(point.x, point.y, TOKEN_RADIUS, 0, Math.PI * 2)
  ctx.strokeStyle = withAlpha('#FFFFFF', 0.8)
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fillStyle = readableInk(player.kitColor, '#07110C', '#F6FAF7')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.direction = 'ltr'
  ctx.font = player.shirtNumber !== null
    ? fontString(800, player.shirtNumber >= 10 ? 22 : 25, language)
    : fontString(700, 16, language, true)
  ctx.fillText(player.shirtNumber !== null ? String(player.shirtNumber) : player.slotLabel, point.x, point.y + 1)
  ctx.textBaseline = 'alphabetic'
}

function drawPanelHeader(
  ctx: CanvasRenderingContext2D,
  layout: ComparisonPanelLayout,
  label: string,
  caption: string,
  language: PackLanguage,
): void {
  const ar = language === 'ar'
  ctx.direction = ar ? 'rtl' : 'ltr'
  ctx.textAlign = ar ? 'right' : 'left'
  ctx.fillStyle = '#F2F6F4'
  ctx.font = fontString(800, 40, language)
  ctx.fillText(label, ar ? layout.panel.x + layout.panel.width - 34 : layout.panel.x + 34, layout.labelBaselineY)
  ctx.fillStyle = '#8FA69A'
  ctx.font = fontString(500, 25, language)
  ctx.textAlign = ar ? 'left' : 'right'
  const captionWidth = 480
  ctx.fillText(
    ellipsizeLine(ctx, caption, captionWidth),
    ar ? layout.panel.x + 34 : layout.panel.x + layout.panel.width - 34,
    layout.labelBaselineY,
  )
}

/**
 * Renders the before-and-after PNG (2400 × 1360). Left panel shows the
 * baseline, right panel shows the adjusted positions with dashed ghosts and
 * movement arrows. The pitch is purely 2D and uses real kit colours.
 */
export function renderComparisonCanvas(
  model: TacticalComparisonModel,
  target: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  const width = COMPARISON_WIDTH
  const height = COMPARISON_HEIGHT
  if (target.width !== width) target.width = width
  if (target.height !== height) target.height = height
  const ctx = target.getContext('2d')
  if (!ctx) throw new Error('This browser cannot create the tactical comparison.')
  const layout = buildComparisonLayout({ aspect: model.dimensions.length / model.dimensions.width })
  const ar = model.language === 'ar'
  const direction = ar ? 'rtl' : 'ltr'
  const alignStart: CanvasTextAlign = ar ? 'right' : 'left'
  const alignEnd: CanvasTextAlign = ar ? 'left' : 'right'
  const startX = ar ? width - layout.margin : layout.margin
  const endX = ar ? layout.margin : width - layout.margin

  const background = ctx.createLinearGradient(0, 0, 0, height)
  background.addColorStop(0, '#0B2016')
  background.addColorStop(1, '#060C09')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = '#F2F6F4'
  ctx.font = fontString(800, 66, model.language)
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillText(model.title, startX, layout.titleBaselineY)
  ctx.fillStyle = '#A7B7AF'
  ctx.font = fontString(500, 28, model.language)
  ctx.textAlign = alignStart
  ctx.fillText(ellipsizeLine(ctx, model.description, width - layout.margin * 2), startX, layout.descriptionBaselineY)

  const badge = layout.badge
  const badgeX = ar ? layout.margin : badge.x
  fillRoundedRect(ctx, badgeX, badge.y, badge.width, badge.height, 29, withAlpha('#3FC884', 0.12))
  strokeRoundedRect(ctx, badgeX, badge.y, badge.width, badge.height, 29, withAlpha('#3FC884', 0.4), 2.5)
  ctx.fillStyle = '#A9EAC8'
  ctx.font = fontString(600, 25, model.language)
  ctx.direction = direction
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    ellipsizeLine(ctx, model.sourceLabel, badge.width - 40),
    badgeX + badge.width / 2,
    badge.y + badge.height / 2 + 1,
  )
  ctx.textBaseline = 'alphabetic'

  for (const [index, panelLayout] of layout.panels.entries()) {
    const panel = panelLayout.panel
    const isAdjusted = index === 1
    fillRoundedRect(ctx, panel.x, panel.y, panel.width, panel.height, 30, withAlpha('#FFFFFF', 0.035))
    strokeRoundedRect(ctx, panel.x, panel.y, panel.width, panel.height, 30, withAlpha('#FFFFFF', 0.08), 2.5)
    drawPanelHeader(
      ctx,
      panelLayout,
      isAdjusted ? model.adjustedLabel : model.baselineLabel,
      isAdjusted ? model.adjustedCaption : model.baselineCaption,
      model.language,
    )
    drawPitch(ctx, panelLayout.pitch)

    ctx.save()
    ctx.beginPath()
    ctx.rect(panelLayout.pitch.x, panelLayout.pitch.y, panelLayout.pitch.width, panelLayout.pitch.height)
    ctx.clip()
    if (isAdjusted) {
      for (const player of model.players) {
        if (!player.hasMoved) continue
        drawPlayerToken(ctx, mapComparisonPoint(player.baseline, panelLayout.pitch), player, model.language, true)
      }
      for (const player of model.players) {
        if (!player.hasMoved) continue
        const from = mapComparisonPoint(player.baseline, panelLayout.pitch)
        const to = mapComparisonPoint(player.adjusted, panelLayout.pitch)
        const total = Math.hypot(to.x - from.x, to.y - from.y)
        if (total < TOKEN_RADIUS + 14) continue
        const shortened = {
          x: to.x - ((to.x - from.x) / total) * (TOKEN_RADIUS + 5),
          y: to.y - ((to.y - from.y) / total) * (TOKEN_RADIUS + 5),
        }
        drawArrow(ctx, from, shortened, withAlpha('#E8C468', 0.92), 5, 17)
      }
    }
    for (const player of model.players) {
      drawPlayerToken(
        ctx,
        mapComparisonPoint(isAdjusted ? player.adjusted : player.baseline, panelLayout.pitch),
        player,
        model.language,
      )
    }
    ctx.restore()

    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillStyle = isAdjusted ? '#E8C468' : '#C8D5CC'
    ctx.font = fontString(600, 27, model.language)
    ctx.fillText(ellipsizeLine(ctx, model.statsLabel, panel.width - 68), ar ? panel.x + panel.width - 34 : panel.x + 34, panelLayout.statsBaselineY)
    if (model.framesSummary && isAdjusted) {
      ctx.direction = direction
      ctx.textAlign = alignEnd
      ctx.fillStyle = '#7F978A'
      ctx.font = fontString(500, 22, model.language)
      ctx.fillText(
        ellipsizeLine(ctx, model.framesSummary, panel.width * 0.44),
        ar ? panel.x + 34 : panel.x + panel.width - 34,
        panelLayout.captionBaselineY,
      )
    }
  }

  // Shared legend: team colours and a movement arrow sample.
  let cursor = startX
  ctx.textBaseline = 'alphabetic'
  const legendText = (color: string, name: string) => {
    const swatchX = ar ? cursor - 16 : cursor + 16
    ctx.beginPath()
    ctx.arc(swatchX, layout.legendBaselineY - 8, 15, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = withAlpha('#FFFFFF', 0.45)
    ctx.lineWidth = 2
    ctx.stroke()
    const textX = ar ? swatchX - 28 : swatchX + 28
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillStyle = '#C8D5CC'
    ctx.font = fontString(600, 25, model.language)
    const text = ellipsizeLine(ctx, name, 250)
    ctx.fillText(text, textX, layout.legendBaselineY)
    const advance = 28 + 16 + ctx.measureText(text).width + 44
    cursor += ar ? -advance : advance
  }
  legendText(model.legend.homeColor, model.legend.homeName)
  legendText(model.legend.awayColor, model.legend.awayName)
  const arrowStartX = ar ? cursor - 8 : cursor + 8
  const arrowEndX = ar ? cursor - 68 : cursor + 68
  drawArrow(
    ctx,
    { x: arrowStartX, y: layout.legendBaselineY - 8 },
    { x: arrowEndX, y: layout.legendBaselineY - 8 },
    '#E8C468',
    5,
    14,
  )
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillStyle = '#C8D5CC'
  ctx.font = fontString(600, 25, model.language)
  ctx.fillText(model.legend.movementLabel, ar ? cursor - 84 : cursor + 84, layout.legendBaselineY)

  ctx.fillStyle = withAlpha('#FFFFFF', 0.12)
  ctx.fillRect(layout.margin, layout.footerRuleY, width - layout.margin * 2, 2.5)
  ctx.fillStyle = '#7C9086'
  ctx.font = fontString(600, 23, model.language, true)
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillText(model.footer, startX, layout.footerBaselineY)
  if (model.branding.watermark) {
    drawExportWatermark(ctx, endX, layout.footerBaselineY, model.language, {
      color: '#A9C1B3', alpha: 0.66, align: alignEnd, size: 22,
    })
  }
  ctx.textAlign = alignEnd
  ctx.fillText(model.formatLine, endX, layout.footerBaselineY)

  return target
}
