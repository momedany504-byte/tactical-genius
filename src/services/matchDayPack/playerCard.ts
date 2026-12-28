import { kitAccentOf, kitPatternOf } from '@/domain'
import type {
  KitPatternId,
  Player,
  PlayerInstructionTag,
  PlayerPosition,
  SessionWorkspace,
  Squad,
  TeamColors,
  TeamSide,
} from '@/domain'
import type { ClubBrandKit } from '@/domain'
import { coverFitRect } from '@/services/export/framing'
import { initialsOf, resolvePackBranding } from './branding'
import type { PackBranding } from './branding'
import {
  contrastRatio,
  ellipsizeLine,
  fillRoundedRect,
  fontString,
  imageSourceSize,
  readableInk,
  strokeRoundedRect,
  withAlpha,
  wrapLines,
} from './canvas'
import {
  dateLabel,
  instructionTagLabel,
  kitPatternLabel,
  packCopy,
  positionLabel,
  teamDisplayName,
} from './copy'
import type { PackLanguage } from './copy'

export const PLAYER_CARD_WIDTH = 1080
export const PLAYER_CARD_HEIGHT = 1920

export interface PlayerCardCandidate {
  /** Unique `${side}:${slotId}` key used by the selector and builder. */
  key: string
  side: TeamSide
  slotId: string
  slotKey: string
  slotLabel: string
  playerId: string
  playerName: string
  shirtNumber: number
  position: PlayerPosition
  tacticalRole: string
  teamName: string
  teamShortName: string
  isCaptain: boolean
  isGoalkeeper: boolean
  colors: TeamColors
  instructionNote: string
  instructionTags: PlayerInstructionTag[]
  /** Optional player portrait data URL from the squad profile. */
  photoUrl: string | null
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

/**
 * All starting players that have a resolvable squad profile, in lineup order
 * (home first). Unassigned slots and stale player ids are intentionally left out.
 */
export function listPlayerCardCandidates(
  workspace: Pick<SessionWorkspace, 'home' | 'away'>,
  squads: readonly Squad[],
): PlayerCardCandidate[] {
  const players = playerIndex(squads)
  const candidates: PlayerCardCandidate[] = []
  for (const side of ['home', 'away'] as const) {
    const team = workspace[side]
    for (const slot of team.lineup) {
      if (!slot.playerId) continue
      const player = players.get(slot.playerId)
      if (!player) continue
      candidates.push({
        key: `${side}:${slot.id}`,
        side,
        slotId: slot.id,
        slotKey: slot.key,
        slotLabel: slot.label,
        playerId: player.id,
        playerName: player.fullName.trim(),
        shirtNumber: player.shirtNumber,
        position: slot.position,
        tacticalRole: player.tacticalRole.trim(),
        teamName: team.name.trim(),
        teamShortName: team.shortName.trim().toUpperCase(),
        isCaptain: team.captainId === player.id,
        isGoalkeeper: slot.position === 'GK',
        colors: { ...team.colors },
        instructionNote: slot.instruction.note,
        instructionTags: [...slot.instruction.tags],
        photoUrl: player.photoUrl ?? null,
      })
    }
  }
  return candidates
}

/** Picks the selected Studio slot when it has a player, otherwise the first assigned player. */
export function selectInitialPlayerCardKey(
  candidates: readonly PlayerCardCandidate[],
  selectedSlot?: { side: TeamSide; slotId: string } | null,
): string | null {
  if (selectedSlot) {
    const selected = candidates.find(
      (candidate) => candidate.side === selectedSlot.side && candidate.slotId === selectedSlot.slotId,
    )
    if (selected) return selected.key
  }
  return candidates[0]?.key ?? null
}

export function resolvePlayerCardCandidate(
  candidates: readonly PlayerCardCandidate[],
  key?: string | null,
): PlayerCardCandidate | null {
  if (key) {
    const match = candidates.find((candidate) => candidate.key === key)
    if (match) return match
  }
  return candidates[0] ?? null
}

/**
 * Editable starting note for the card: the slot's free-form instruction note,
 * or its localized instruction tags when the note is blank.
 */
export function defaultPlayerCardNote(candidate: PlayerCardCandidate, language: PackLanguage): string {
  const note = candidate.instructionNote.trim()
  if (note) return note
  return candidate.instructionTags.map((tag) => instructionTagLabel(tag, language)).join(' · ')
}

export interface PlayerCardModel {
  language: PackLanguage
  candidateKey: string
  side: TeamSide
  playerName: string
  shirtNumber: number
  shirtNumberText: string
  position: PlayerPosition
  positionLabel: string
  tacticalRole: string | null
  roleLabel: string
  teamName: string
  teamShortName: string
  isCaptain: boolean
  isGoalkeeper: boolean
  colors: TeamColors
  pattern: KitPatternId
  patternLabel: string
  note: string | null
  branding: PackBranding
  dateLabel: string
  kicker: string
  noteHeading: string
  captainLabel: string
  metaLine: string
  footer: string
  photoUrl: string | null
}

export interface BuildPlayerCardInput {
  workspace: Pick<SessionWorkspace, 'home' | 'away'>
  squads: readonly Squad[]
  candidateKey?: string | null
  /** `undefined` uses the player's instruction note; `null`/blank hides the note. */
  note?: string | null
  language: PackLanguage
  brandKit?: ClubBrandKit | null
  /** Server-verified Pro output access; Free output keeps the subtle watermark. */
  isPro?: boolean
  date?: Date
}

export function buildPlayerCardModel(input: BuildPlayerCardInput): PlayerCardModel | null {
  const { language } = input
  const candidates = listPlayerCardCandidates(input.workspace, input.squads)
  const candidate = resolvePlayerCardCandidate(candidates, input.candidateKey)
  if (!candidate) return null
  const copy = packCopy(language)
  const colors: TeamColors = { ...candidate.colors }
  const pattern = kitPatternOf(colors)
  const positionText = positionLabel(candidate.position, language)
  const role = candidate.tacticalRole.trim()
  const note = input.note === undefined
    ? defaultPlayerCardNote(candidate, language).trim() || null
    : input.note?.trim() || null
  const branding = resolvePackBranding(input.brandKit, { pro: input.isPro !== false })
  const teamName = teamDisplayName(candidate.teamName, candidate.side, language)
  const teamShortName = candidate.teamShortName || teamName
  return {
    language,
    candidateKey: candidate.key,
    side: candidate.side,
    playerName: candidate.playerName,
    shirtNumber: candidate.shirtNumber,
    shirtNumberText: String(candidate.shirtNumber),
    position: candidate.position,
    positionLabel: positionText,
    tacticalRole: role || null,
    roleLabel: role || positionText,
    teamName,
    teamShortName,
    isCaptain: candidate.isCaptain,
    isGoalkeeper: candidate.isGoalkeeper,
    colors,
    pattern,
    patternLabel: kitPatternLabel(pattern, language),
    photoUrl: candidate.photoUrl,
    note,
    branding,
    dateLabel: dateLabel(input.date ?? new Date(), language),
    kicker: copy.playerCardKicker,
    noteHeading: copy.playerCardNoteHeading,
    captainLabel: copy.playerCardCaptain,
    metaLine: `${teamName} · ${positionText}`,
    footer: `${branding.teamName} · ${copy.playerCardFooter}`,
  }
}

function jerseyShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  top: number,
  width: number,
  height: number,
): void {
  const half = width / 2
  const bodyHalf = half * 0.68
  const neckHalf = half * 0.2
  const bottom = top + height
  ctx.beginPath()
  ctx.moveTo(cx - neckHalf, top + 26)
  ctx.lineTo(cx - half * 0.78, top + 48)
  ctx.lineTo(cx - half, top + 112)
  ctx.lineTo(cx - half, top + 252)
  ctx.lineTo(cx - bodyHalf, top + 280)
  ctx.lineTo(cx - bodyHalf, bottom - 24)
  ctx.quadraticCurveTo(cx - bodyHalf, bottom, cx - bodyHalf + 24, bottom)
  ctx.lineTo(cx + bodyHalf - 24, bottom)
  ctx.quadraticCurveTo(cx + bodyHalf, bottom, cx + bodyHalf, bottom - 24)
  ctx.lineTo(cx + bodyHalf, top + 280)
  ctx.lineTo(cx + half, top + 252)
  ctx.lineTo(cx + half, top + 112)
  ctx.lineTo(cx + half * 0.78, top + 48)
  ctx.lineTo(cx + neckHalf, top + 26)
  ctx.quadraticCurveTo(cx, top + 94, cx - neckHalf, top + 26)
  ctx.closePath()
}

function paintJerseyPattern(
  ctx: CanvasRenderingContext2D,
  cx: number,
  top: number,
  width: number,
  height: number,
  accent: string,
  pattern: KitPatternId,
  bodyHalf: number,
): void {
  const x0 = cx - width / 2
  const rectangle = (x: number, y: number, w: number, h: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.fillRect(x, y, w, h)
  }
  switch (pattern) {
    case 'solid':
      return
    case 'vertical-stripes': {
      const stripes = 8
      for (let index = 0; index < stripes; index += 2) {
        rectangle(x0 + (index * width) / stripes, top, width / stripes, height, accent)
      }
      return
    }
    case 'horizontal-hoops': {
      const hoops = 9
      for (let index = 0; index < hoops; index += 2) {
        rectangle(x0, top + (index * height) / hoops, width, height / hoops, accent)
      }
      return
    }
    case 'halves':
      rectangle(cx, top, width / 2, height, accent)
      return
    case 'diagonal-sash':
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.moveTo(x0, top + height * 0.72)
      ctx.lineTo(x0 + width * 0.5, top)
      ctx.lineTo(x0 + width * 0.82, top)
      ctx.lineTo(x0 + width * 0.32, top + height * 0.72)
      ctx.closePath()
      ctx.fill()
      return
    case 'contrast-sleeves':
      rectangle(x0, top, width / 2 - bodyHalf, height, accent)
      rectangle(cx + bodyHalf, top, width / 2 - bodyHalf, height, accent)
      return
    case 'chevron':
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.moveTo(x0, top + height * 0.2)
      ctx.lineTo(cx, top + height * 0.44)
      ctx.lineTo(x0 + width, top + height * 0.2)
      ctx.lineTo(x0 + width, top + height * 0.34)
      ctx.lineTo(cx, top + height * 0.58)
      ctx.lineTo(x0, top + height * 0.34)
      ctx.closePath()
      ctx.fill()
      return
    case 'checkered': {
      const columns = 8
      const rows = 9
      for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < rows; row += 1) {
          if ((column + row) % 2 !== 0) continue
          rectangle(
            x0 + (column * width) / columns,
            top + (row * height) / rows,
            width / columns,
            height / rows,
            accent,
          )
        }
      }
      return
    }
  }
}

/** A solid circle in the team's secondary colour with a high-contrast number. */
function drawJerseyNumberBadge(
  ctx: CanvasRenderingContext2D,
  model: PlayerCardModel,
  cx: number,
  cy: number,
): void {
  const badgeInk = readableInk(model.colors.secondary, '#07110C', '#F6FAF7')
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.34)'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 10
  ctx.beginPath()
  ctx.arc(cx, cy, 112, 0, Math.PI * 2)
  ctx.fillStyle = model.colors.secondary
  ctx.fill()
  ctx.restore()
  ctx.beginPath()
  ctx.arc(cx, cy, 112, 0, Math.PI * 2)
  ctx.strokeStyle = withAlpha('#FFFFFF', 0.62)
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, 99, 0, Math.PI * 2)
  ctx.strokeStyle = withAlpha(badgeInk, 0.24)
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = badgeInk
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.direction = 'ltr'
  ctx.font = fontString(900, model.shirtNumber >= 10 ? 142 : 162, model.language)
  ctx.fillText(model.shirtNumberText, cx, cy + 8)
  ctx.textBaseline = 'alphabetic'
}

export interface PlayerCardRenderOptions {
  logo?: CanvasImageSource | null
  photo?: CanvasImageSource | null
}

/**
 * Renders a 1080 × 1920 vertical player card. Brand colours style the frame,
 * pills and note panel only; the jersey swatch keeps the team's kit colours
 * and pattern and is never recoloured by the brand kit.
 */
export function renderPlayerCardCanvas(
  model: PlayerCardModel,
  options: PlayerCardRenderOptions = {},
  target: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  const W = PLAYER_CARD_WIDTH
  const H = PLAYER_CARD_HEIGHT
  const M = 72
  const contentWidth = W - M * 2
  if (target.width !== W) target.width = W
  if (target.height !== H) target.height = H
  const ctx = target.getContext('2d')
  if (!ctx) throw new Error('This browser cannot create the Player Card.')
  const ar = model.language === 'ar'
  const direction = ar ? 'rtl' : 'ltr'
  const alignStart: CanvasTextAlign = ar ? 'right' : 'left'
  const alignEnd: CanvasTextAlign = ar ? 'left' : 'right'
  const startX = ar ? W - M : M
  const endX = ar ? M : W - M
  const brand = model.branding
  const accentOnDark = contrastRatio(brand.primaryColor, '#07110C') >= 2
    ? brand.primaryColor
    : '#E8C468'
  const brandInk = readableInk(brand.primaryColor, '#07110C', '#F6FAF7')
  const background = ctx.createLinearGradient(0, 0, 0, H)
  background.addColorStop(0, '#0C2118')
  background.addColorStop(0.55, '#08140E')
  background.addColorStop(1, '#040A07')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.globalAlpha = 0.12
  ctx.fillStyle = brand.primaryColor
  ctx.beginPath()
  ctx.arc(W + 24, 24, 330, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.1
  ctx.fillStyle = brand.secondaryColor
  ctx.beginPath()
  ctx.arc(-30, H - 110, 290, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.textBaseline = 'alphabetic'

  // ── Header: club mark, brand name and card type ──────────────────────────
  const logoCenterX = ar ? W - M - 46 : M + 46
  const logoCenterY = 112
  ctx.beginPath()
  ctx.arc(logoCenterX, logoCenterY, 46, 0, Math.PI * 2)
  ctx.fillStyle = withAlpha('#FFFFFF', 0.07)
  ctx.fill()
  ctx.strokeStyle = withAlpha(brand.primaryColor, 0.72)
  ctx.lineWidth = 3
  ctx.stroke()
  if (options.logo) {
    const size = imageSourceSize(options.logo)
    const fit = coverFitRect(size.width, size.height, 64, 64)
    ctx.save()
    ctx.beginPath()
    ctx.arc(logoCenterX, logoCenterY, 39, 0, Math.PI * 2)
    ctx.clip()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      options.logo,
      logoCenterX - 32 + fit.left,
      logoCenterY - 32 + fit.top,
      fit.width,
      fit.height,
    )
    ctx.restore()
  } else {
    ctx.fillStyle = '#EEF5F0'
    ctx.font = fontString(700, 30, model.language)
    ctx.direction = direction
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initialsOf(brand.teamName), logoCenterX, logoCenterY + 2)
    ctx.textBaseline = 'alphabetic'
  }

  const brandX = ar ? logoCenterX - 46 - 22 : logoCenterX + 46 + 22
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillStyle = '#EEF4F0'
  ctx.font = fontString(700, 34, model.language)
  ctx.fillText(ellipsizeLine(ctx, brand.teamName, 520), brandX, 106)
  ctx.fillStyle = '#95AC9E'
  ctx.font = fontString(600, 21, model.language, true)
  ctx.textAlign = alignEnd
  ctx.fillText(ellipsizeLine(ctx, model.kicker, 340), endX, 106)
  ctx.fillStyle = withAlpha('#FFFFFF', 0.12)
  ctx.fillRect(M, 178, contentWidth, 2)
  fillRoundedRect(ctx, ar ? W - M - 140 : M, 172, 140, 8, 4, brand.primaryColor)

  // ── Jersey hero panel ─────────────────────────────────────────────────────
  // Player portrait: circular frame with a centre-cropped cover image. The
  // same options.photo is supplied to the preview and the PNG export.
  const portraitRadius = 78
  const portraitCx = ar ? 56 + 112 : W - 56 - 112
  const portraitCy = 376
  ctx.save()
  ctx.beginPath()
  ctx.arc(portraitCx, portraitCy, portraitRadius, 0, Math.PI * 2)
  ctx.fillStyle = withAlpha('#FFFFFF', 0.08)
  ctx.fill()
  if (options.photo) {
    const size = imageSourceSize(options.photo)
    const fit = coverFitRect(size.width, size.height, portraitRadius * 2, portraitRadius * 2)
    ctx.beginPath()
    ctx.arc(portraitCx, portraitCy, portraitRadius, 0, Math.PI * 2)
    ctx.clip()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      options.photo,
      portraitCx - portraitRadius + fit.left,
      portraitCy - portraitRadius + fit.top,
      fit.width,
      fit.height,
    )
  } else {
    ctx.fillStyle = '#EEF5F0'
    ctx.font = fontString(800, 48, model.language)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initialsOf(model.playerName), portraitCx, portraitCy + 3)
    ctx.textBaseline = 'alphabetic'
  }
  ctx.restore()
  ctx.beginPath()
  ctx.arc(portraitCx, portraitCy, portraitRadius, 0, Math.PI * 2)
  ctx.strokeStyle = withAlpha(brand.primaryColor, 0.9)
  ctx.lineWidth = 6
  ctx.stroke()

  const heroX = 56
  const heroY = 212
  const heroWidth = W - heroX * 2
  const heroHeight = 780
  fillRoundedRect(ctx, heroX, heroY, heroWidth, heroHeight, 44, withAlpha('#FFFFFF', 0.045))
  strokeRoundedRect(ctx, heroX, heroY, heroWidth, heroHeight, 44, withAlpha('#FFFFFF', 0.09), 2.5)

  const pillY = 240
  const numberPillText = `#${model.shirtNumberText}`
  ctx.font = fontString(700, 26, model.language, true)
  const numberPillWidth = ctx.measureText(numberPillText).width + 48
  const numberPillX = ar ? W - 88 - numberPillWidth : 88
  fillRoundedRect(ctx, numberPillX, pillY, numberPillWidth, 48, 24, brand.primaryColor)
  ctx.fillStyle = brandInk
  ctx.direction = 'ltr'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = fontString(700, 26, model.language, true)
  ctx.fillText(numberPillText, numberPillX + numberPillWidth / 2, pillY + 25)

  if (model.isCaptain) {
    ctx.font = fontString(700, 19, model.language)
    const captainWidth = ctx.measureText(model.captainLabel).width + 40
    const captainX = ar ? numberPillX - 12 - captainWidth : numberPillX + numberPillWidth + 12
    fillRoundedRect(ctx, captainX, pillY + 4, captainWidth, 40, 20, '#E8C468')
    ctx.fillStyle = '#07110C'
    ctx.direction = direction
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(model.captainLabel, captainX + captainWidth / 2, pillY + 25)
  }

  ctx.font = fontString(700, 22, model.language)
  const kitPillText = ellipsizeLine(ctx, model.teamShortName, 220)
  const kitPillWidth = ctx.measureText(kitPillText).width + 44
  const kitPillX = ar ? 88 : W - 88 - kitPillWidth
  fillRoundedRect(ctx, kitPillX, pillY, kitPillWidth, 48, 24, model.colors.secondary)
  ctx.fillStyle = readableInk(model.colors.secondary, '#07110C', '#F6FAF7')
  ctx.direction = direction
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(kitPillText, kitPillX + kitPillWidth / 2, pillY + 25)
  ctx.textBaseline = 'alphabetic'

  const jerseyCx = W / 2
  const jerseyTop = 306
  const jerseyWidth = 640
  const jerseyHeight = 600
  const jerseyShirt = model.isGoalkeeper ? model.colors.goalkeeper : model.colors.primary
  const jerseyAccent = kitAccentOf(model.colors)

  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
  ctx.shadowBlur = 44
  ctx.shadowOffsetY = 18
  jerseyShape(ctx, jerseyCx, jerseyTop, jerseyWidth, jerseyHeight)
  ctx.fillStyle = jerseyShirt
  ctx.fill()
  ctx.restore()
  ctx.save()
  jerseyShape(ctx, jerseyCx, jerseyTop, jerseyWidth, jerseyHeight)
  ctx.clip()
  paintJerseyPattern(
    ctx,
    jerseyCx,
    jerseyTop,
    jerseyWidth,
    jerseyHeight,
    jerseyAccent,
    model.pattern,
    jerseyWidth * 0.34,
  )
  ctx.restore()
  jerseyShape(ctx, jerseyCx, jerseyTop, jerseyWidth, jerseyHeight)
  ctx.strokeStyle = withAlpha('#FFFFFF', 0.26)
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(jerseyCx - jerseyWidth * 0.1, jerseyTop + 26)
  ctx.quadraticCurveTo(jerseyCx, jerseyTop + 94, jerseyCx + jerseyWidth * 0.1, jerseyTop + 26)
  ctx.strokeStyle = withAlpha(jerseyAccent, 0.9)
  ctx.lineWidth = 8
  ctx.stroke()

  drawJerseyNumberBadge(ctx, model, jerseyCx, jerseyTop + 300)
  ctx.fillStyle = '#8FA69A'
  ctx.font = fontString(600, 22, model.language, true)
  ctx.direction = direction
  ctx.textAlign = 'center'
  ctx.fillText(model.patternLabel, jerseyCx, jerseyTop + jerseyHeight + 40)
  ctx.textAlign = alignStart

  // ── Name, role and team identity ──────────────────────────────────────────
  ctx.fillStyle = '#F4F7F5'
  ctx.font = fontString(800, 104, model.language)
  const nameLines = wrapLines(ctx, model.playerName, contentWidth, 2, direction)
  const nameBaseline = 1120
  nameLines.forEach((line, index) => {
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillStyle = '#F4F7F5'
    ctx.fillText(line, startX, nameBaseline + index * 108)
  })
  const lineCount = Math.max(1, nameLines.length)
  const roleBaseline = nameBaseline + (lineCount - 1) * 108 + 78
  ctx.fillStyle = '#A9EAC8'
  ctx.font = fontString(700, 43, model.language)
  ctx.fillText(ellipsizeLine(ctx, model.roleLabel, contentWidth), startX, roleBaseline)
  ctx.fillStyle = '#A7B7AF'
  ctx.font = fontString(500, 31, model.language)
  ctx.fillText(ellipsizeLine(ctx, model.metaLine, contentWidth), startX, roleBaseline + 48)

  // ── Optional coaching note ────────────────────────────────────────────────
  const noteBoxY = 1410
  const noteBoxHeight = 300
  if (model.note) {
    fillRoundedRect(ctx, M, noteBoxY, contentWidth, noteBoxHeight, 30, withAlpha('#FFFFFF', 0.045))
    strokeRoundedRect(ctx, M, noteBoxY, contentWidth, noteBoxHeight, 30, withAlpha(accentOnDark, 0.4), 2.5)
    ctx.fillStyle = accentOnDark
    ctx.fillRect(ar ? W - M - 14 : M, noteBoxY + 28, 8, 42)
    const noteEdgeX = ar ? W - M - 38 : M + 38
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillStyle = accentOnDark
    ctx.font = fontString(600, 23, model.language, true)
    ctx.fillText(model.noteHeading, noteEdgeX, noteBoxY + 60)
    ctx.fillStyle = '#E5EEE8'
    ctx.font = fontString(500, 35, model.language)
    const noteLines = wrapLines(ctx, model.note, contentWidth - 76, 4, direction)
    noteLines.forEach((line, index) => {
      ctx.direction = direction
      ctx.textAlign = alignStart
      ctx.fillStyle = '#E5EEE8'
      ctx.fillText(line, noteEdgeX, noteBoxY + 112 + index * 49)
    })
  }

  // ── Footer chrome ─────────────────────────────────────────────────────────
  ctx.fillStyle = withAlpha('#FFFFFF', 0.12)
  ctx.fillRect(M, 1764, contentWidth, 2)
  ctx.fillStyle = '#82988B'
  ctx.font = fontString(600, 23, model.language, true)
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillText(ellipsizeLine(ctx, model.footer, contentWidth / 2 - 24), startX, 1826)
  ctx.textAlign = alignEnd
  ctx.fillText(model.dateLabel, endX, 1826)
  if (brand.watermark) {
    ctx.save()
    ctx.globalAlpha = 0.44
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillStyle = '#D8E8DD'
    ctx.font = fontString(600, 18, model.language, true)
    ctx.fillText('TACTICAL GENIUS', startX, 1796)
    ctx.restore()
  }
  ctx.fillStyle = brand.secondaryColor
  ctx.fillRect(0, H - 52, W, 10)
  ctx.fillStyle = brand.primaryColor
  ctx.fillRect(0, H - 42, W, 42)

  return target
}
