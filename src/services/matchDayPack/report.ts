import { containFitRect, coverFitRect } from '@/services/export/framing'
import type {
  Player,
  PlayerInstruction,
  PlayerPosition,
  SessionWorkspace,
  Squad,
  TeamSide,
  TeamSetup,
} from '@/domain'
import {
  contrastRatio,
  ellipsizeLine,
  fillRoundedRect,
  fontString,
  imageSourceSize,
  readableInk,
  roundedRectPath,
  strokeRoundedRect,
  withAlpha,
  wrapLines,
} from './canvas'
import {
  dateLabel,
  dutyLabel,
  formatLabel,
  instructionTagLabel,
  packCopy,
  positionLabel,
  teamDisplayName,
  teamHeading,
} from './copy'
import type { PackLanguage } from './copy'
import { resolvePackBranding } from './branding'
import type { PackBranding } from './branding'
import { initialsOf } from './branding'
import { drawExportWatermark } from '@/services/export/watermark'

export const MATCH_DAY_REPORT_WIDTH = 2480
export const MATCH_DAY_REPORT_HEIGHT = 3508
export const MATCH_DAY_REPORT_MARGIN = 140

export interface MatchDayReportFields {
  title: string
  notes: string
}

export interface MatchDayReportEntry {
  slotKey: string
  slotLabel: string
  position: PlayerPosition
  positionLabel: string
  playerName: string | null
  shirtNumber: number | null
  isCaptain: boolean
  kitColor: string
  summary: string
}

export interface MatchDayReportGroup {
  side: TeamSide
  sideLabel: string
  heading: string
  formationName: string
  entries: MatchDayReportEntry[]
}

export interface MatchDayReportModel {
  language: PackLanguage
  fields: MatchDayReportFields
  branding: PackBranding
  title: string
  kicker: string
  formatLabel: string
  dateLabel: string
  metaLine: string
  coachLine: string | null
  boardTitle: string
  notesTitle: string
  notesPlaceholder: string
  instructionsTitle: string
  instructionsEmpty: string
  footerLabel: string
  footerGeneratedBy: string
  groups: readonly [MatchDayReportGroup, MatchDayReportGroup]
  totalPlayers: number
}

export interface MatchDayReportInput {
  workspace: SessionWorkspace
  squads: readonly Squad[]
  sessionName: string
  fields: MatchDayReportFields
  brandKit?: unknown
  /** Server-verified Pro output access; Free output keeps the subtle watermark. */
  isPro?: boolean
  language: PackLanguage
  date?: Date
}

/** Empty title defaults to the session name, notes start from real team notes. */
export function defaultReportFields(
  workspace: Pick<SessionWorkspace, 'home' | 'away'>,
  sessionName: string,
  language: PackLanguage,
): MatchDayReportFields {
  const copy = packCopy(language)
  const blocks: string[] = []
  for (const side of ['home', 'away'] as const) {
    const note = workspace[side].tactics.notes.trim()
    if (!note) continue
    blocks.push(`${teamHeading(workspace[side].name, side, language)}\n${note}`)
  }
  return {
    title: sessionName.trim() || copy.matchDayReport,
    notes: blocks.join('\n\n'),
  }
}

/** True when a slot has any instruction worth printing besides the default duty. */
export function hasInstructionContent(instruction: PlayerInstruction): boolean {
  return instruction.duty !== 'support' || instruction.tags.length > 0 || instruction.note.trim().length > 0
}

/**
 * Localized one-line instruction. The duty is omitted when it is the default
 * "support" and `includeDefaultDuty` is false (used by the WhatsApp brief).
 */
export function instructionSummary(
  instruction: PlayerInstruction,
  language: PackLanguage,
  options: { includeDefaultDuty?: boolean } = {},
): string {
  const parts: string[] = []
  if (options.includeDefaultDuty !== false || instruction.duty !== 'support') {
    parts.push(dutyLabel(instruction.duty, language))
  }
  for (const tag of instruction.tags) parts.push(instructionTagLabel(tag, language))
  const summary = parts.join(' · ')
  const note = instruction.note.trim()
  if (!summary) return note
  return note ? `${summary} — ${note}` : summary
}

function formationNameOf(team: TeamSetup, language: PackLanguage): string {
  const raw = team.formationName.trim()
  if (!raw || raw.toLowerCase() === 'unassigned') return packCopy(language).noFormation
  return raw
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

function buildGroup(
  side: TeamSide,
  workspace: SessionWorkspace,
  players: ReadonlyMap<string, Player>,
  language: PackLanguage,
): MatchDayReportGroup {
  const team = workspace[side]
  const entries: MatchDayReportEntry[] = []
  for (const slot of team.lineup) {
    const player = slot.playerId ? players.get(slot.playerId) : undefined
    if (!player && !hasInstructionContent(slot.instruction)) continue
    entries.push({
      slotKey: slot.key,
      slotLabel: slot.label,
      position: slot.position,
      positionLabel: positionLabel(slot.position, language),
      playerName: player?.fullName.trim() || null,
      shirtNumber: player?.shirtNumber ?? null,
      isCaptain: Boolean(player && team.captainId === player.id),
      kitColor: slot.position === 'GK' ? team.colors.goalkeeper : team.colors.primary,
      summary: instructionSummary(slot.instruction, language),
    })
  }
  return {
    side,
    sideLabel: packCopy(language)[side],
    heading: teamHeading(team.name, side, language),
    formationName: formationNameOf(team, language),
    entries,
  }
}

export function buildMatchDayReportModel(input: MatchDayReportInput): MatchDayReportModel {
  const { workspace, squads, language } = input
  const copy = packCopy(language)
  const branding = resolvePackBranding(input.brandKit, { pro: input.isPro !== false })
  const players = playerIndex(squads)
  const homeName = teamDisplayName(workspace.home.name, 'home', language)
  const awayName = teamDisplayName(workspace.away.name, 'away', language)
  const date = input.date ?? new Date()
  const groups: readonly [MatchDayReportGroup, MatchDayReportGroup] = [
    buildGroup('home', workspace, players, language),
    buildGroup('away', workspace, players, language),
  ]
  const dateText = dateLabel(date, language)
  const title = input.fields.title.trim() || copy.matchDayReport
  const totalPlayers = groups.reduce(
    (count, group) => count + group.entries.filter((entry) => entry.playerName !== null).length,
    0,
  )
  return {
    language,
    fields: { ...input.fields },
    branding,
    title,
    kicker: `${branding.teamName} · ${copy.reportKicker}`,
    formatLabel: formatLabel(workspace.format, language),
    dateLabel: dateText,
    metaLine: `${homeName} ${copy.versus} ${awayName} · ${formatLabel(workspace.format, language)} · ${dateText}`,
    coachLine: branding.coachName ? `${copy.coachLabel}: ${branding.coachName}` : null,
    boardTitle: copy.boardSectionTitle,
    notesTitle: copy.keyNotesTitle,
    notesPlaceholder: copy.notesPlaceholder,
    instructionsTitle: copy.playerInstructionsTitle,
    instructionsEmpty: copy.instructionsEmpty,
    footerLabel: copy.reportFooterLabel,
    footerGeneratedBy: copy.footerGeneratedBy,
    groups,
    totalPlayers,
  }
}

export interface MatchDayReportRenderOptions {
  /** Captured 3D studio frame. Its team kit colours are never altered by branding. */
  snapshot: CanvasImageSource
  snapshotWidth: number
  snapshotHeight: number
  logo?: CanvasImageSource | null
}

const PAGE_PAPER = '#F4F2EA'
const PAGE_INK = '#173A2A'
const PAGE_MUTED = '#52675C'

function drawSectionTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  baselineY: number,
  accent: string,
  width: number,
  margin: number,
  language: PackLanguage,
): void {
  const ar = language === 'ar'
  const start = ar ? width - margin : margin
  ctx.fillStyle = accent
  ctx.fillRect(ar ? start - 14 : start, baselineY - 37, 14, 43)
  ctx.fillStyle = PAGE_INK
  ctx.direction = ar ? 'rtl' : 'ltr'
  ctx.textAlign = ar ? 'right' : 'left'
  ctx.font = fontString(800, 42, language)
  ctx.fillText(title, start + (ar ? -34 : 34), baselineY)
}

/**
 * Draws the printable A4 Match Day Report (300 dpi). Brand colours only style
 * the header band, accent bars and footer chrome; player markers use the kit
 * colours stored on the team and the snapshot is the captured studio frame.
 */
export function renderMatchDayReportCanvas(
  model: MatchDayReportModel,
  options: MatchDayReportRenderOptions,
  target: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  const W = MATCH_DAY_REPORT_WIDTH
  const H = MATCH_DAY_REPORT_HEIGHT
  const M = MATCH_DAY_REPORT_MARGIN
  const contentWidth = W - M * 2
  if (target.width !== W) target.width = W
  if (target.height !== H) target.height = H
  const ctx = target.getContext('2d')
  if (!ctx) throw new Error('This browser cannot create the Match Day Report.')

  const ar = model.language === 'ar'
  const direction = ar ? 'rtl' : 'ltr'
  const alignStart: CanvasTextAlign = ar ? 'right' : 'left'
  const alignEnd: CanvasTextAlign = ar ? 'left' : 'right'
  const startX = ar ? W - M : M
  const endX = ar ? M : W - M
  const brand = model.branding
  const chromeInk = readableInk(brand.primaryColor, '#07110C', '#F6FAF7')

  ctx.fillStyle = PAGE_PAPER
  ctx.fillRect(0, 0, W, H)
  ctx.textBaseline = 'alphabetic'

  // ── Document chrome: primary masthead and secondary accent rule ──────────
  // The Club Identity export template restyles the masthead; the default
  // "classic" template keeps the original solid primary band.
  const template = brand.cardTemplate ?? 'classic'
  if (template === 'matchday') {
    const masthead = ctx.createLinearGradient(0, 0, W, 500)
    masthead.addColorStop(0, brand.primaryColor)
    masthead.addColorStop(0.55, brand.secondaryColor)
    masthead.addColorStop(1, brand.primaryColor)
    ctx.fillStyle = masthead
  } else if (template === 'dark-minimal') {
    ctx.fillStyle = '#0b1710'
  } else {
    ctx.fillStyle = brand.primaryColor
  }
  ctx.fillRect(0, 0, W, 500)
  ctx.fillStyle = brand.secondaryColor
  ctx.fillRect(0, 500, W, 18)

  const logoSize = 176
  const logoX = ar ? W - M - logoSize : M
  const logoY = 104
  fillRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 34, PAGE_PAPER)
  if (options.logo) {
    const size = imageSourceSize(options.logo)
    const inner = logoSize - 52
    const fit = coverFitRect(size.width, size.height, inner, inner)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.save()
    ctx.beginPath()
    ctx.rect(logoX + 26, logoY + 26, inner, inner)
    ctx.clip()
    ctx.drawImage(options.logo, logoX + 26 + fit.left, logoY + 26 + fit.top, fit.width, fit.height)
    ctx.restore()
  } else {
    const monogramInk = contrastRatio(brand.primaryColor, PAGE_PAPER) >= 2.4 ? brand.primaryColor : PAGE_INK
    ctx.fillStyle = monogramInk
    ctx.font = fontString(800, 76, model.language)
    ctx.direction = direction
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initialsOf(brand.teamName), logoX + logoSize / 2, logoY + logoSize / 2 + 3)
    ctx.textBaseline = 'alphabetic'
  }

  const blockX = ar ? logoX - 44 : logoX + logoSize + 44
  const blockWidth = ar ? blockX - M : W - M - blockX
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillStyle = withAlpha(chromeInk, 0.82)
  ctx.font = fontString(700, 34, model.language, true)
  ctx.fillText(ellipsizeLine(ctx, model.kicker, blockWidth), blockX, 168)

  ctx.fillStyle = chromeInk
  ctx.font = fontString(800, 86, model.language)
  const titleLines = wrapLines(ctx, model.title, blockWidth, 2, direction)
  const titleBaseline = 272
  titleLines.forEach((line, index) => {
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillStyle = chromeInk
    ctx.fillText(line, blockX, titleBaseline + index * 96)
  })
  let metaY = titleBaseline + Math.max(0, titleLines.length - 1) * 96 + 58
  ctx.fillStyle = withAlpha(chromeInk, 0.82)
  ctx.font = fontString(500, 29, model.language)
  ctx.fillText(ellipsizeLine(ctx, model.metaLine, blockWidth), blockX, metaY)
  if (model.coachLine) {
    metaY += 40
    ctx.fillStyle = withAlpha(chromeInk, 0.78)
    ctx.font = fontString(600, 28, model.language)
    ctx.fillText(ellipsizeLine(ctx, model.coachLine, blockWidth), blockX, metaY)
  }

  // ── Captured 3D studio board ─────────────────────────────────────────────
  drawSectionTitle(ctx, model.boardTitle, 592, brand.secondaryColor, W, M, model.language)
  const snapshotTop = 628
  const snapshotHeight = 810
  ctx.save()
  roundedRectPath(ctx, M, snapshotTop, contentWidth, snapshotHeight, 26)
  ctx.clip()
  ctx.fillStyle = '#0A1C14'
  ctx.fillRect(M, snapshotTop, contentWidth, snapshotHeight)
  const fit = containFitRect(options.snapshotWidth, options.snapshotHeight, contentWidth, snapshotHeight)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(options.snapshot, M + fit.left, snapshotTop + fit.top, fit.width, fit.height)
  ctx.restore()
  strokeRoundedRect(ctx, M, snapshotTop, contentWidth, snapshotHeight, 26, withAlpha(PAGE_INK, 0.18), 3)

  // ── Editable key notes ───────────────────────────────────────────────────
  drawSectionTitle(ctx, model.notesTitle, 1516, brand.secondaryColor, W, M, model.language)
  const notes = model.fields.notes.trim()
  ctx.font = fontString(500, 36, model.language)
  const noteLines = wrapLines(ctx, notes || model.notesPlaceholder, contentWidth, 4, direction)
  ctx.fillStyle = notes ? PAGE_INK : '#74877B'
  ctx.direction = direction
  ctx.textAlign = alignStart
  noteLines.forEach((line, index) => {
    ctx.fillText(line, startX, 1568 + index * 47)
  })

  // ── Player instructions, grouped home / away ─────────────────────────────
  drawSectionTitle(ctx, model.instructionsTitle, 1802, brand.secondaryColor, W, M, model.language)
  const columnGap = 64
  const columnWidth = (contentWidth - columnGap) / 2
  const homeX = ar ? M + columnWidth + columnGap : M
  const awayX = ar ? M : M + columnWidth + columnGap
  const columnBottom = 3324
  const entriesTop = 1916
  const columns: readonly { group: MatchDayReportGroup; x: number }[] = [
    { group: model.groups[0], x: homeX },
    { group: model.groups[1], x: awayX },
  ]

  for (const { group, x } of columns) {
    ctx.fillStyle = PAGE_INK
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.font = fontString(800, 34, model.language)
    ctx.fillText(ellipsizeLine(ctx, group.heading, columnWidth), x, 1858)
    ctx.fillStyle = PAGE_MUTED
    ctx.font = fontString(600, 26, model.language)
    ctx.fillText(ellipsizeLine(ctx, group.formationName, columnWidth), x, 1898)

    const markerX = ar ? x + columnWidth - 24 : x + 24
    const textX = ar ? x + columnWidth - 66 : x + 66
    const textWidth = columnWidth - 70
    let cursorY = entriesTop

    if (!group.entries.length) {
      ctx.fillStyle = PAGE_MUTED
      ctx.font = fontString(500, 26, model.language)
      ctx.fillText(ellipsizeLine(ctx, model.instructionsEmpty, columnWidth), x, cursorY + 34)
      continue
    }

    for (let index = 0; index < group.entries.length; index += 1) {
      const entry = group.entries[index]!
      const nameLine = entry.playerName
        ? `${entry.playerName} · ${entry.slotLabel}`
        : entry.slotLabel
      ctx.font = fontString(500, 24, model.language)
      const detailLines = wrapLines(ctx, entry.summary, textWidth, 2, direction)
      const entryHeight = 86 + Math.max(0, detailLines.length - 1) * 31
      if (cursorY + entryHeight > columnBottom) {
        ctx.fillStyle = PAGE_MUTED
        ctx.direction = direction
        ctx.textAlign = alignStart
        ctx.font = fontString(600, 24, model.language)
        ctx.fillText(`+${group.entries.length - index}`, textX, cursorY + 32)
        break
      }

      ctx.beginPath()
      ctx.arc(markerX, cursorY + 24, 21, 0, Math.PI * 2)
      ctx.fillStyle = entry.kitColor
      ctx.fill()
      ctx.strokeStyle = withAlpha('#FFFFFF', 0.7)
      ctx.lineWidth = 2.5
      ctx.stroke()

      ctx.fillStyle = readableInk(entry.kitColor, '#07110C', '#F6FAF7')
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.direction = 'ltr'
      ctx.font = entry.shirtNumber !== null
        ? fontString(800, entry.shirtNumber >= 10 ? 20 : 23, model.language)
        : fontString(700, 16, model.language, true)
      ctx.fillText(entry.shirtNumber !== null ? String(entry.shirtNumber) : entry.slotLabel, markerX, cursorY + 25)
      ctx.textBaseline = 'alphabetic'
      ctx.direction = direction
      ctx.textAlign = alignStart

      ctx.fillStyle = PAGE_INK
      ctx.font = fontString(700, 29, model.language)
      ctx.fillText(ellipsizeLine(ctx, nameLine, textWidth), textX, cursorY + 36)
      ctx.fillStyle = PAGE_MUTED
      ctx.font = fontString(500, 24, model.language)
      detailLines.forEach((line, lineIndex) => {
        ctx.direction = direction
        ctx.textAlign = alignStart
        ctx.fillText(line, textX, cursorY + 70 + lineIndex * 31)
      })
      cursorY += entryHeight
    }
  }

  // ── Footer chrome ────────────────────────────────────────────────────────
  ctx.fillStyle = withAlpha(PAGE_INK, 0.14)
  ctx.fillRect(M, 3360, contentWidth, 3)
  ctx.fillStyle = brand.secondaryColor
  ctx.fillRect(ar ? W - M - 96 : M, 3356, 96, 11)
  ctx.fillStyle = '#5C7265'
  ctx.font = fontString(600, 24, model.language, true)
  ctx.direction = direction
  ctx.textAlign = alignStart
  ctx.fillText(
    ellipsizeLine(ctx, `${brand.teamName} · ${model.footerLabel}`, contentWidth / 2 - 20),
    startX,
    3427,
  )
  ctx.textAlign = alignEnd
  if (brand.watermark) {
    drawExportWatermark(ctx, endX, 3427, model.language, {
      color: PAGE_MUTED, alpha: 0.8, align: alignEnd, size: 24,
    })
  } else if (brand.coachName) {
    ctx.fillStyle = '#5C7265'
    ctx.font = fontString(600, 24, model.language, true)
    ctx.fillText(ellipsizeLine(ctx, brand.coachName, contentWidth / 2 - 20), endX, 3427)
  }
  // Contact footer from the club identity (Instagram / WhatsApp).
  const contactParts = [
    brand.contactInstagram ? `@${brand.contactInstagram}` : '',
    brand.contactWhatsapp ? brand.contactWhatsapp : '',
  ].filter(Boolean)
  if (contactParts.length) {
    ctx.fillStyle = '#5C7265'
    ctx.font = fontString(600, 21, model.language, true)
    ctx.direction = direction
    ctx.textAlign = alignStart
    ctx.fillText(ellipsizeLine(ctx, contactParts.join('  ·  '), contentWidth), startX, 3470)
  }
  ctx.fillStyle = brand.secondaryColor
  ctx.fillRect(0, H - 46, W, 10)
  ctx.fillStyle = brand.primaryColor
  ctx.fillRect(0, H - 36, W, 36)

  return target
}
