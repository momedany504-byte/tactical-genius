import {
  EQUIPMENT_ITEM_INFO,
  brandKitLogoSource,
  isValidBrandKit,
  resolveEquipmentConfig,
  simulationPlayerKey,
} from '@/domain'
import type {
  ClubBrandKit,
  EquipmentType,
  SessionWorkspace,
  SimulationKeyframe,
  TrainingEquipmentItem,
} from '@/domain'
import { translate } from '@/services/localization'
import { imageSourceSize } from '@/services/matchDayPack/canvas'
import { drawExportWatermark } from './watermark'
import { DRILL_CARD_HEIGHT, DRILL_CARD_WIDTH, containFitRect, coverFitRect } from './framing'

/** Editable fields stored with a Drill Card export. */
export interface DrillCardFields {
  title: string
  objective: string
  coachingPoints: string
  duration: string
  sets: string
  rest: string
  teamHeader: string
  language: 'en' | 'ar'
}

export interface DrillInventoryEntry {
  key: string
  type: EquipmentType
  label: string
  color: string
  count: number
}

export interface DrillPlayerCounts {
  total: number
  home: number
  away: number
}

export interface DrillCardModel {
  fields: DrillCardFields
  inventory: readonly DrillInventoryEntry[]
  players: DrillPlayerCounts
  formatName: string
  dateLabel: string
  /** Saved Club Brand Kit; when present it styles document chrome only. */
  brandKit?: ClubBrandKit | null
  /** True for Free exports: a quiet corner watermark, never over the pitch. */
  watermark?: boolean
  /** Preloaded logo bitmap passed only to the canvas renderer. */
  logoImage?: CanvasImageSource | null
}

export function defaultDrillCardFields(language: 'en' | 'ar' = 'en'): DrillCardFields {
  return {
    title: '',
    objective: '',
    coachingPoints: '',
    duration: '',
    sets: '',
    rest: '',
    teamHeader: '',
    language,
  }
}

/** Groups placed equipment by type and colour, expanding linked mannequin walls. */
export function countDrillInventory(equipment: readonly TrainingEquipmentItem[] | null | undefined): DrillInventoryEntry[] {
  const grouped = new Map<string, DrillInventoryEntry>()
  for (const item of equipment ?? []) {
    if (!item || !(item.type in EQUIPMENT_ITEM_INFO)) continue
    const info = EQUIPMENT_ITEM_INFO[item.type]
    const config = resolveEquipmentConfig(item.type, item.config)
    const units = item.type === 'mannequin' ? config.count : 1
    const color = item.color.toUpperCase()
    const key = `${item.type}|${color}`
    const existing = grouped.get(key)
    if (existing) existing.count += units
    else grouped.set(key, { key, type: item.type, label: info.label, color, count: units })
  }
  return [...grouped.values()].sort((a, b) => a.type.localeCompare(b.type) || a.color.localeCompare(b.color))
}

/** Counts only starting slots with a real player, optionally limited to players present in a saved frame. */
export function countPlacedPlayers(
  workspace: Pick<SessionWorkspace, 'home' | 'away'>,
  activePlayerKeys?: ReadonlySet<string> | readonly string[] | null,
): DrillPlayerCounts {
  const keys = activePlayerKeys
    ? activePlayerKeys instanceof Set ? activePlayerKeys : new Set(activePlayerKeys)
    : null
  let home = 0
  let away = 0
  for (const side of ['home', 'away'] as const) {
    let count = 0
    for (const slot of workspace[side].lineup) {
      if (!slot.playerId) continue
      if (keys && !keys.has(simulationPlayerKey(slot))) continue
      count += 1
    }
    if (side === 'home') home = count
    else away = count
  }
  return { total: home + away, home, away }
}

export function buildDrillCardModel(
  workspace: Pick<SessionWorkspace, 'home' | 'away' | 'equipment' | 'format'>,
  fields: DrillCardFields,
  options: {
    activePlayerKeys?: ReadonlySet<string> | readonly string[] | null
    date?: Date
    brandKit?: ClubBrandKit | null
    /** Server-verified Pro output access. Free exports keep the watermark. */
    isPro?: boolean
  } = {},
): DrillCardModel {
  const date = options.date ?? new Date()
  const pro = options.isPro !== false
  return {
    fields,
    inventory: countDrillInventory(workspace.equipment),
    players: countPlacedPlayers(workspace, options.activePlayerKeys),
    formatName: workspace.format === '5-a-side' ? 'Futsal' : workspace.format,
    dateLabel: date.toLocaleDateString(fields.language === 'ar' ? 'ar-EG' : 'en-GB', {
      year: 'numeric', month: 'short', day: 'numeric',
    }),
    brandKit: pro && options.brandKit && isValidBrandKit(options.brandKit) ? structuredClone(options.brandKit) : null,
    watermark: !pro,
  }
}

/** Preloads the saved crest for the canvas renderer. Invalid/missing logos simply fall back. */
export async function loadDrillCardBrandLogo(kit: ClubBrandKit | null | undefined): Promise<HTMLImageElement | null> {
  const source = kit && isValidBrandKit(kit) ? brandKitLogoSource(kit) : null
  if (!source || typeof Image === 'undefined') return null
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    if (/^https?:\/\//i.test(source)) image.crossOrigin = 'anonymous'
    image.src = source
  })
}

export function activePlayerKeysFromFrame(frame: Pick<SimulationKeyframe, 'players'> | null | undefined): string[] {
  return frame ? Object.keys(frame.players) : []
}

function font(weight: number, size: number, arabic: boolean, mono = false): string {
  const family = mono ? '"JetBrains Mono", monospace' : arabic
    ? '"Noto Sans Arabic", "Manrope", sans-serif'
    : '"Manrope", "Noto Sans Arabic", sans-serif'
  return `${weight} ${size}px ${family}`
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  direction: 'ltr' | 'rtl',
): string[] {
  const clean = text.replace(/\r/g, '').trim()
  if (!clean || maxWidth <= 0 || maxLines <= 0) return []
  ctx.direction = direction
  const lines: string[] = []
  for (const paragraph of clean.split(/\n+/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean)
    if (!words.length) continue
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate
        continue
      }
      if (current) lines.push(current)
      current = word
      if (lines.length >= maxLines) break
    }
    if (lines.length >= maxLines) break
    if (current) lines.push(current)
  }
  if (lines.length > maxLines) return lines.slice(0, maxLines)
  // Ellipsize the final line when content had to be cut off.
  const totalWords = clean.split(/\s+/).filter(Boolean).length
  const renderedWords = lines.join(' ').split(/\s+/).filter(Boolean).length
  if (renderedWords < totalWords && lines.length) {
    let last = lines[lines.length - 1]!
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1).trimEnd()
    lines[lines.length - 1] = `${last}…`
  }
  return lines
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function blendHex(base: string, accent: string, weight: number): string {
  const parse = (value: string): number[] => {
    const clean = value.replace('#', '')
    return [0, 2, 4].map((index) => parseInt(clean.slice(index, index + 2), 16))
  }
  const from = parse(base)
  const to = parse(accent)
  const mixed = from.map((channel, index) => Math.round(channel + ((to[index] ?? channel) - channel) * weight))
  return `#${mixed.map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0')).join('')}`
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, language: 'en' | 'ar', maxWidth?: number): void {
  ctx.direction = language === 'ar' ? 'rtl' : 'ltr'
  ctx.textAlign = language === 'ar' ? 'right' : 'left'
  ctx.fillText(text, x, y, maxWidth)
}

function splitCoachingPoints(text: string): string[] {
  const lines = text.split(/\n+/).map((line) => line.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean)
  return lines.length ? lines : text.trim() ? [text.trim()] : []
}

function languageCoachLabel(language: 'en' | 'ar', coachName: string): string {
  if (!coachName) return ''
  return language === 'ar' ? `المدرب ${coachName}  ·  ` : `Coach ${coachName}  ·  `
}

/**
 * Renders the printable A4 Drill Card. Text is drawn as real canvas glyphs at
 * 300 dpi, and the pitch is the same full-resolution studio snapshot used by
 * the clean PNG export.
 */
export function renderDrillCardCanvas(
  model: DrillCardModel,
  snapshot: CanvasImageSource,
  snapshotWidth: number,
  snapshotHeight: number,
  target: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  const width = DRILL_CARD_WIDTH
  const height = DRILL_CARD_HEIGHT
  if (target.width !== width) target.width = width
  if (target.height !== height) target.height = height
  const ctx = target.getContext('2d')
  if (!ctx) throw new Error('This browser cannot create a Drill Card.')
  const ar = model.fields.language === 'ar'
  const direction = ar ? 'rtl' : 'ltr'
  const margin = 150
  const contentWidth = width - margin * 2
  const edge = ar ? width - margin : margin
  const kit = model.brandKit && isValidBrandKit(model.brandKit) ? model.brandKit : null
  const template = kit?.cardTemplate ?? 'classic'
  const mastheadStart = template === 'dark-minimal' ? '#0b1710' : (kit?.secondaryColor ?? '#0B2419')
  const mastheadEnd = template === 'dark-minimal'
    ? '#132419'
    : (kit ? blendHex(kit.secondaryColor, kit.primaryColor, 0.45) : '#13402C')
  const accentColor = kit?.primaryColor ?? '#E8C468'
  const coachName = kit?.coachName?.trim() ?? ''
  const logo = model.logoImage ?? null
  const headerMaxWidth = logo ? contentWidth - 190 : contentWidth

  ctx.fillStyle = '#F4F2EA'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'alphabetic'

  // Masthead styled by the Club Identity export template.
  const masthead = ctx.createLinearGradient(0, 0, width, 430)
  if (template === 'matchday' && kit) {
    masthead.addColorStop(0, kit.primaryColor)
    masthead.addColorStop(0.55, kit.secondaryColor)
    masthead.addColorStop(1, kit.primaryColor)
  } else {
    masthead.addColorStop(0, mastheadStart)
    masthead.addColorStop(1, mastheadEnd)
  }
  ctx.fillStyle = masthead
  ctx.fillRect(0, 0, width, 430)
  ctx.fillStyle = accentColor
  ctx.fillRect(ar ? width - margin - 74 : margin, 72, 74, 8)

  if (logo) {
    const logoX = ar ? margin : width - margin - 140
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    roundedRect(ctx, logoX - 8, 48, 156, 156, 28)
    ctx.fill()
    const logoSize = imageSourceSize(logo)
    if (logoSize.width > 0 && logoSize.height > 0) {
      const fit = coverFitRect(logoSize.width, logoSize.height, 140, 140)
      ctx.save()
      ctx.beginPath()
      ctx.rect(logoX, 56, 140, 140)
      ctx.clip()
      ctx.drawImage(logo, logoX + fit.left, 56 + fit.top, fit.width, fit.height)
      ctx.restore()
    }
  }

  ctx.fillStyle = '#91C9AA'
  ctx.font = font(700, 34, ar, true)
  drawLabel(ctx, kit?.teamName || model.fields.teamHeader.trim() || 'TACTICAL GENIUS', edge, 136, model.fields.language, headerMaxWidth)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = font(800, 92, ar)
  const titleLines = wrapLines(ctx, model.fields.title.trim() || translate('Training Drill Card', model.fields.language), logo ? contentWidth - 190 : contentWidth, 2, direction)
  titleLines.forEach((line, index) => drawLabel(ctx, line, edge, 256 + index * 104, model.fields.language))
  ctx.fillStyle = '#C5DDCF'
  ctx.font = font(600, 28, ar, true)
  const coachLabel = languageCoachLabel(model.fields.language, coachName)
  drawLabel(ctx, `${coachLabel}${model.formatName}  ·  ${model.dateLabel}`, edge, 386, model.fields.language, contentWidth)

  // Objective.
  ctx.fillStyle = '#163A29'
  ctx.font = font(800, 38, ar)
  drawLabel(ctx, translate('Tactical / technical objective', model.fields.language), edge, 528, model.fields.language)
  ctx.fillStyle = '#28372F'
  ctx.font = font(500, 37, ar)
  const objective = wrapLines(ctx, model.fields.objective.trim() || translate('Describe the main objective of this drill.', model.fields.language), contentWidth, 3, direction)
  objective.forEach((line, index) => drawLabel(ctx, line, edge, 598 + index * 50, model.fields.language))

  // Session dosage chips.
  const chips = [
    { label: translate('Duration', model.fields.language), value: model.fields.duration.trim() || '—' },
    { label: translate('Sets', model.fields.language), value: model.fields.sets.trim() || '—' },
    { label: translate('Rest', model.fields.language), value: model.fields.rest.trim() || '—' },
  ]
  const chipGap = 28
  const chipWidth = (contentWidth - chipGap * 2) / 3
  const chipY = 800
  chips.forEach((chip, index) => {
    const visualIndex = ar ? chips.length - 1 - index : index
    const x = margin + visualIndex * (chipWidth + chipGap)
    ctx.fillStyle = '#E4E9DC'
    roundedRect(ctx, x, chipY, chipWidth, 138, 26)
    ctx.fill()
    ctx.fillStyle = '#607668'
    ctx.font = font(700, 24, ar, true)
    const textX = ar ? x + chipWidth - 34 : x + 34
    drawLabel(ctx, chip.label.toUpperCase(), textX, chipY + 48, model.fields.language)
    ctx.fillStyle = '#123426'
    ctx.font = font(800, 44, ar)
    drawLabel(ctx, chip.value, textX, chipY + 108, model.fields.language)
  })

  // Pitch snapshot.
  const pitchY = 996
  const pitchHeight = 1110
  ctx.fillStyle = kit?.primaryColor ?? '#0A1C14'
  roundedRect(ctx, margin - 10, pitchY - 10, contentWidth + 20, pitchHeight + 20, 30)
  ctx.fill()
  ctx.save()
  roundedRect(ctx, margin, pitchY, contentWidth, pitchHeight, 22)
  ctx.clip()
  const fit = containFitRect(snapshotWidth, snapshotHeight, contentWidth, pitchHeight)
  ctx.drawImage(snapshot, margin + fit.left, pitchY + fit.top, fit.width, fit.height)
  ctx.restore()

  // Lower two-column briefing: coaching points + inventory.
  const lowerY = 2210
  const columnGap = 72
  const leftWidth = Math.round(contentWidth * 0.56)
  const inventoryX = ar ? margin : margin + leftWidth + columnGap
  const inventoryWidth = contentWidth - leftWidth - columnGap

  ctx.fillStyle = '#163A29'
  ctx.font = font(800, 36, ar)
  const pointsEdge = ar ? width - margin : margin
  drawLabel(ctx, translate('Coaching points', model.fields.language), pointsEdge, lowerY + 34, model.fields.language)
  const points = splitCoachingPoints(model.fields.coachingPoints)
  ctx.font = font(500, 31, ar)
  ctx.fillStyle = '#263830'
  let cursorY = lowerY + 92
  if (!points.length) {
    drawLabel(ctx, translate('Add coaching cues before printing this card.', model.fields.language), pointsEdge, cursorY, model.fields.language)
  }
  points.slice(0, 9).forEach((point) => {
    const lines = wrapLines(ctx, point, leftWidth - 46, 2, direction)
    if (ar) {
      ctx.fillStyle = '#E8C468'
      ctx.beginPath()
      ctx.arc(width - margin - leftWidth + 12, cursorY - 10, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#263830'
      ctx.font = font(500, 31, ar)
      lines.forEach((line, index) => drawLabel(ctx, line, width - margin - 30, cursorY + index * 41, model.fields.language))
    } else {
      ctx.fillStyle = '#E8C468'
      ctx.beginPath()
      ctx.arc(margin + 12, cursorY - 10, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#263830'
      ctx.font = font(500, 31, ar)
      lines.forEach((line, index) => drawLabel(ctx, line, margin + 34, cursorY + index * 41, model.fields.language))
    }
    cursorY += Math.max(1, lines.length) * 41 + 22
    if (cursorY > 3260) return
  })

  // Players and equipment inventory.
  ctx.fillStyle = '#163A29'
  ctx.font = font(800, 36, ar)
  drawLabel(ctx, translate('Players', model.fields.language), ar ? inventoryX + inventoryWidth : inventoryX, lowerY + 34, model.fields.language)
  ctx.fillStyle = '#28372F'
  ctx.font = font(600, 32, ar)
  drawLabel(ctx, translate('Placed players', model.fields.language), ar ? inventoryX + inventoryWidth : inventoryX, lowerY + 92, model.fields.language)
  ctx.fillStyle = '#607668'
  ctx.font = font(600, 28, ar)
  drawLabel(ctx, `${model.players.total} (${model.players.home} / ${model.players.away})`, ar ? inventoryX + inventoryWidth : inventoryX, lowerY + 138, model.fields.language)

  ctx.fillStyle = '#163A29'
  ctx.font = font(800, 36, ar)
  drawLabel(ctx, translate('Equipment inventory', model.fields.language), ar ? inventoryX + inventoryWidth : inventoryX, lowerY + 224, model.fields.language)
  let itemY = lowerY + 282
  ctx.font = font(600, 29, ar)
  if (!model.inventory.length) {
    ctx.fillStyle = '#607668'
    drawLabel(ctx, translate('No training equipment placed.', model.fields.language), ar ? inventoryX + inventoryWidth : inventoryX, itemY, model.fields.language)
  }
  for (const entry of model.inventory.slice(0, 10)) {
    const text = `${entry.count} × ${translate(entry.label, model.fields.language)}`
    ctx.fillStyle = '#28372F'
    ctx.font = font(600, 29, ar)
    const textX = ar ? inventoryX + inventoryWidth - 42 : inventoryX + 42
    drawLabel(ctx, text, textX, itemY, model.fields.language)
    ctx.fillStyle = entry.color
    roundedRect(ctx, ar ? inventoryX + inventoryWidth - 26 : inventoryX, itemY - 25, 26, 26, 7)
    ctx.fill()
    itemY += 45
  }

  // Footer.
  ctx.fillStyle = kit?.primaryColor ?? '#D8DDD1'
  ctx.fillRect(margin, height - 158, contentWidth, 3)
  ctx.fillStyle = '#6B7C70'
  ctx.font = font(600, 23, ar, true)
  const footerBrand = kit
    ? `${kit.teamName}${coachName ? ` · ${coachName}` : ''}`
    : 'Tactical Genius · Tactical Studio'
  drawLabel(ctx, footerBrand, edge, height - 92, model.fields.language, contentWidth - 160)
  ctx.fillStyle = '#91A095'
  ctx.font = font(500, 21, ar, true)
  drawLabel(ctx, translate('Drill Card', model.fields.language), ar ? margin : width - margin, height - 92, model.fields.language)
  // Contact footer from the club identity (Instagram / WhatsApp).
  const contactParts = [
    kit?.contactInstagram?.trim() ? `@${kit.contactInstagram.trim()}` : '',
    kit?.contactWhatsapp?.trim() ? kit.contactWhatsapp.trim() : '',
  ].filter(Boolean)
  if (contactParts.length) {
    ctx.fillStyle = '#91A095'
    ctx.font = font(500, 19, ar, true)
    drawLabel(ctx, contactParts.join('  ·  '), ar ? margin : width - margin, height - 56, model.fields.language, contentWidth)
  }
  if (model.watermark) {
    drawExportWatermark(ctx, ar ? margin : width - margin, height - 126, model.fields.language, {
      color: '#6B7C70', alpha: 0.66, align: ar ? 'right' : 'left', size: 22,
    })
  }
  return target
}

function asciiBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

/**
 * Wraps the 300 dpi card canvas in a single-page A4 PDF using a JPEG image
 * XObject. This avoids an external PDF dependency while keeping the output
 * printable and fully offline.
 */
export function buildDrillCardPdf(canvas: HTMLCanvasElement): Blob {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.95)
  const base64 = dataUrl.split(',')[1] ?? ''
  const binary = atob(base64)
  const jpeg = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) jpeg[index] = binary.charCodeAt(index)
  const pageWidth = 595.28
  const pageHeight = 841.89
  const content = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`
  const contentBytes = asciiBytes(content)
  const objects = [
    asciiBytes('<< /Type /Catalog /Pages 2 0 R >>'),
    asciiBytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    asciiBytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`),
    concatBytes([
      asciiBytes(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      asciiBytes('\nendstream'),
    ]),
    concatBytes([
      asciiBytes(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      asciiBytes('endstream'),
    ]),
  ]
  const parts: Uint8Array[] = [asciiBytes('%PDF-1.4\n%TG-PDF\n')]
  const offsets: number[] = [0]
  let length = parts[0]!.length
  objects.forEach((object, index) => {
    offsets.push(length)
    const chunk = concatBytes([
      asciiBytes(`${index + 1} 0 obj\n`),
      object,
      asciiBytes('\nendobj\n'),
    ])
    parts.push(chunk)
    length += chunk.length
  })
  const xrefOffset = length
  const xref = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  ].join('')
  parts.push(asciiBytes(xref))
  const assembled = concatBytes(parts)
  const output = new Uint8Array(assembled.byteLength)
  output.set(assembled)
  return new Blob([output], { type: 'application/pdf' })
}

export async function buildDrillCardPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG encoding failed.')), 'image/png')
  })
}

export function drillCardFilename(title: string, language: 'en' | 'ar', extension: 'pdf' | 'png'): string {
  const slug = title.trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)
  return `${slug || (language === 'ar' ? 'بطاقة-تدريب' : 'drill-card')}-${Date.now()}.${extension}`
}
