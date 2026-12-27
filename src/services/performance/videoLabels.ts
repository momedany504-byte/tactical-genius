import type { PlayerLabelMode } from '@/domain'
import {
  labelRectFromAnchor,
  labelTextDirection,
  normalizeLabelNumber,
} from '@/lib/tokenLabelLayout'

export { labelTextDirection, normalizeLabelNumber } from '@/lib/tokenLabelLayout'

export type VideoLabelDirection = 'ltr' | 'rtl'
export type PlayerLabelKind = 'player' | 'empty-slot' | 'drawing'

/** Screen-space snapshot of one active DOM player label, in canvas backing pixels. */
export interface PlayerLabelSnapshot {
  left: number
  top: number
  width: number
  height: number
  text: string
  name: string
  number: string
  mode: PlayerLabelMode
  /** Writing direction inherited from the page (Arabic UI is RTL). */
  layoutDirection: VideoLabelDirection
  fontFamily: string
  fontSize: number
  numberColor: string
  numberBackground: string
  selected: boolean
  hovered: boolean
  /** True when the chip carries a captain marker (`(C)` / `[data-captain]`). */
  captain?: boolean
  /** Player chips are the default; empty lineup slots and drawing notes reuse the same pipeline. */
  kind?: PlayerLabelKind
  /** DOM identity of the player chip, used by Reel focus tracking. */
  tokenId?: string
  slotId?: string
  side?: string
  playerId?: string
}

/** Uniform scale + offset mapping snapshots from source canvas pixels to an export frame. */
export interface PlayerLabelTransform {
  scale: number
  offsetX?: number
  offsetY?: number
}

export interface DrawPlayerLabelOptions {
  /** Pre-scales snapshot coordinates/font sizes for a differently sized export canvas. */
  transform?: PlayerLabelTransform | null
}

const PLAYER_LABEL_MODES: readonly PlayerLabelMode[] = ['number', 'name', 'name-and-number']
const CAPTAIN_MARKER = /(?:[([]|（)\s*[Ccك]\s*(?:[)\]]|）)/
const CAPTAIN_FILL = '#e8c468'
const CAPTAIN_INK = '#1b1403'
const NAME_INK = '#eef5f0'

function readMode(value: string | undefined): PlayerLabelMode {
  return value === 'number' || value === 'name' || value === 'name-and-number' ? value : 'name-and-number'
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function fontString(weight: number, size: number, family: string): string {
  return `${weight} ${size}px ${family}`
}

function measureText(ctx: CanvasRenderingContext2D, text: string): number {
  if (!text) return 0
  const width = ctx.measureText(text).width
  return Number.isFinite(width) ? width : 0
}

/** Shrinks-to-truncate with an ellipsis; never returns text wider than `maxWidth`. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0 || !text) return ''
  if (measureText(ctx, text) <= maxWidth) return text
  const ellipsis = '…'
  if (measureText(ctx, ellipsis) > maxWidth) return ''
  const characters = [...text]
  while (characters.length > 0) {
    characters.pop()
    const candidate = `${characters.join('').trimEnd()}${ellipsis}`
    if (measureText(ctx, candidate) <= maxWidth) return candidate
  }
  return ellipsis
}

/** Greedy word wrap that returns null when the text cannot fit within `maxLines` at full words. */
function wrapWords(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] | null {
  const words = text.split(/\s+/).filter(Boolean)
  if (!words.length || maxLines < 1) return null
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (measureText(ctx, candidate) <= maxWidth) {
      current = candidate
      continue
    }
    if (!current) return null
    lines.push(current)
    if (lines.length >= maxLines || measureText(ctx, word) > maxWidth) return null
    current = word
  }
  if (current) lines.push(current)
  return lines.length <= maxLines ? lines : null
}

/** Re-applies the live bottom-centre anchor inside exported frame pixels. */
export function anchorVideoLabelRect(
  rect: { left: number; top: number; width: number; height: number },
  anchor: { x: number; y: number } | null,
): { left: number; top: number; width: number; height: number } {
  return anchor ? labelRectFromAnchor(anchor, { width: rect.width, height: rect.height }) : rect
}

/** Scales snapshot coordinates, chip size and font size for an arbitrary export canvas. */
export function transformPlayerLabelSnapshots(
  labels: readonly PlayerLabelSnapshot[],
  transform: PlayerLabelTransform,
): PlayerLabelSnapshot[] {
  const scale = Number.isFinite(transform.scale) && transform.scale > 0 ? transform.scale : 1
  const offsetX = Number.isFinite(transform.offsetX) ? transform.offsetX! : 0
  const offsetY = Number.isFinite(transform.offsetY) ? transform.offsetY! : 0
  return labels.map((label) => ({
    ...label,
    left: label.left * scale + offsetX,
    top: label.top * scale + offsetY,
    width: label.width * scale,
    height: label.height * scale,
    fontSize: label.fontSize * scale,
  }))
}

interface BoxPixels {
  left: number
  top: number
  width: number
  height: number
}

function snapshotBox(
  element: HTMLElement,
  host: HTMLElement | null,
  canvas: HTMLCanvasElement,
  canvasRect: DOMRect,
  scaleX: number,
  scaleY: number,
): BoxPixels | null {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  // The live overlay anchors the chip bottom-centre above the projected 3D
  // token silhouette. Re-apply that exact anchor in the export snapshot so
  // recorded video labels keep the same clearance from the player model.
  let box: BoxPixels = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  const anchorX = Number.parseFloat(host?.dataset.anchorX ?? '')
  const anchorY = Number.parseFloat(host?.dataset.anchorY ?? '')
  const origin = host?.offsetParent instanceof Element ? host.offsetParent.getBoundingClientRect() : null
  if (host && Number.isFinite(anchorX) && Number.isFinite(anchorY) && origin) {
    box = anchorVideoLabelRect(box, { x: origin.left + anchorX, y: origin.top + anchorY })
  }
  const left = (box.left - canvasRect.left) * scaleX
  const top = (box.top - canvasRect.top) * scaleY
  const width = box.width * scaleX
  const height = box.height * scaleY
  if (left + width <= 0 || top + height <= 0 || left >= canvas.width || top >= canvas.height) return null
  return { left, top, width, height }
}

function visualScaleFor(element: HTMLElement, host: HTMLElement | null, rect: DOMRect): number {
  const declared = Number.parseFloat(host?.dataset.labelScale ?? '')
  if (Number.isFinite(declared) && declared > 0) return declared
  return element.offsetWidth > 0
    ? Math.min(1.5, Math.max(0.5, rect.width / element.offsetWidth))
    : 1
}

function resolveFontSize(style: CSSStyleDeclaration, visualScale: number, scaleY: number, fallbackHeight: number): number {
  const computed = Number.parseFloat(style.fontSize) * visualScale * scaleY
  return Number.isFinite(computed) && computed > 0 ? computed : fallbackHeight * 0.5
}

function collectCaptain(element: HTMLElement, labelText: string, rawName: string): boolean {
  if (element.dataset.captain === 'true') return true
  if (element.querySelector('[data-captain-badge]')) return true
  return CAPTAIN_MARKER.test(rawName) || CAPTAIN_MARKER.test(labelText)
}

/**
 * Reads the active DOM chips rendered over the WebGL canvas (player tokens,
 * empty lineup slots and drawing notes). This keeps the export in sync with
 * the workspace's Name / Number display setting, captain badges, BiDi text and
 * the actual projected camera positions.
 */
export function collectPlayerLabelSnapshots(
  canvas: HTMLCanvasElement,
  labelsRoot?: ParentNode | null,
): PlayerLabelSnapshot[] {
  if (typeof window === 'undefined' || typeof document === 'undefined') return []
  const canvasRect = canvas.getBoundingClientRect()
  if (canvasRect.width <= 0 || canvasRect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) return []
  const root = labelsRoot ?? canvas.parentElement
  if (!root) return []
  const scaleX = canvas.width / canvasRect.width
  const scaleY = canvas.height / canvasRect.height
  const snapshots: PlayerLabelSnapshot[] = []

  for (const element of root.querySelectorAll<HTMLElement>('[data-player-token]')) {
    const host = element.closest<HTMLElement>('.tg-token-label')
    if (host && host.style.visibility === 'hidden') continue
    const box = snapshotBox(element, host, canvas, canvasRect, scaleX, scaleY)
    if (!box) continue
    const rect = element.getBoundingClientRect()
    const style = window.getComputedStyle(element)
    const labelText = element.dataset.labelText ?? ''
    const mode = readMode(element.dataset.labelMode)
    const rawName = (element.dataset.playerName ?? '').trim()
    const captain = collectCaptain(element, labelText, rawName)
    let name = rawName.replace(CAPTAIN_MARKER, '').trim()
    let shirtNumber = (element.dataset.shirtNumber ?? '').trim()
    if (!shirtNumber) shirtNumber = labelText.match(/#(\d+)/)?.[1] ?? ''
    if (!name && mode !== 'number') {
      name = labelText.replace(CAPTAIN_MARKER, '').replace(/#\d+\s*/, '').trim()
    }
    const number = mode !== 'name' && shirtNumber ? normalizeLabelNumber(shirtNumber) : ''
    const badge = element.querySelector<HTMLElement>('[data-shirt-badge]')
    const badgeStyle = badge ? window.getComputedStyle(badge) : null
    const visualScale = visualScaleFor(element, host, rect)

    snapshots.push({
      ...box,
      text: labelText || [number, name].filter(Boolean).join(' '),
      name: mode === 'number' ? '' : name,
      number: mode === 'name' ? '' : number,
      mode,
      layoutDirection: style.direction === 'rtl' ? 'rtl' : 'ltr',
      fontFamily: style.fontFamily || 'sans-serif',
      fontSize: resolveFontSize(style, visualScale, scaleY, box.height),
      numberColor: badgeStyle?.color || NAME_INK,
      numberBackground: badgeStyle?.backgroundColor || 'rgba(255, 255, 255, 0.16)',
      selected: element.dataset.selected === 'true',
      hovered: element.dataset.hovered === 'true',
      captain,
      kind: 'player',
      tokenId: element.dataset.playerToken || undefined,
      slotId: element.dataset.slotId || undefined,
      side: element.dataset.side || undefined,
      playerId: element.dataset.playerId || undefined,
    })
  }

  for (const element of root.querySelectorAll<HTMLElement>('[data-empty-slot]')) {
    const host = element.closest<HTMLElement>('.tg-token-label')
    if (host && host.style.visibility === 'hidden') continue
    const box = snapshotBox(element, host, canvas, canvasRect, scaleX, scaleY)
    if (!box) continue
    const rect = element.getBoundingClientRect()
    const style = window.getComputedStyle(element)
    const labelPart = element.querySelector('bdi')?.textContent?.trim() ?? element.dataset.labelText ?? ''
    const rest = element.textContent?.replace(element.querySelector('bdi')?.textContent ?? '', '').trim() ?? ''
    const text = [labelPart, rest].filter(Boolean).join(' ').trim()
    if (!text) continue
    snapshots.push({
      ...box,
      text,
      name: text,
      number: '',
      mode: 'name',
      layoutDirection: style.direction === 'rtl' ? 'rtl' : 'ltr',
      fontFamily: style.fontFamily || 'sans-serif',
      fontSize: resolveFontSize(style, visualScaleFor(element, host, rect), scaleY, box.height),
      numberColor: NAME_INK,
      numberBackground: 'rgba(255, 255, 255, 0.16)',
      selected: false,
      hovered: false,
      kind: 'empty-slot',
      slotId: element.dataset.slotId || undefined,
      side: element.dataset.side || undefined,
    })
  }

  for (const element of root.querySelectorAll<HTMLElement>('[data-drawing]')) {
    const host = element.closest<HTMLElement>('.tg-token-label')
    if (host && host.style.visibility === 'hidden') continue
    const note = element.querySelector<HTMLElement>('span') ?? element
    const text = (note.textContent ?? '').trim()
    if (!text) continue
    const box = snapshotBox(note, host, canvas, canvasRect, scaleX, scaleY)
    if (!box) continue
    const rect = note.getBoundingClientRect()
    const style = window.getComputedStyle(note)
    snapshots.push({
      ...box,
      text,
      name: text,
      number: '',
      mode: 'name',
      layoutDirection: style.direction === 'rtl' ? 'rtl' : 'ltr',
      fontFamily: style.fontFamily || 'sans-serif',
      fontSize: resolveFontSize(style, visualScaleFor(note, host, rect), scaleY, box.height),
      numberColor: NAME_INK,
      numberBackground: 'rgba(255, 255, 255, 0.16)',
      selected: element.dataset.drawingSelected === 'true',
      hovered: false,
      kind: 'drawing',
    })
  }

  return snapshots
}

interface PillDraw {
  left: number
  top: number
  width: number
  height: number
  radius: number
  fill: string
}

export interface PlayerLabelTextDraw {
  text: string
  x: number
  y: number
  font: string
  fontSize: number
  direction: VideoLabelDirection
  align: CanvasTextAlign
  color: string
  /** Width budget this text was fitted into (never exceeded by a measured glyph run). */
  maxWidth: number
}

export interface PlayerLabelChipLayout {
  pills: PillDraw[]
  texts: PlayerLabelTextDraw[]
}

/**
 * Fits a player chip's number badge, captain pill and name into the chip rect.
 * Name font shrinks toward a readable minimum, may wrap onto two lines for long
 * names, and only truncates with an ellipsis as a last resort. Every text draw
 * is measured against its allocated width before being placed.
 */
export function layoutPlayerChip(ctx: CanvasRenderingContext2D, label: PlayerLabelSnapshot): PlayerLabelChipLayout | null {
  const { left, top, width, height } = label
  if (!(width > 0) || !(height > 0)) return null
  const family = label.fontFamily?.trim() || 'sans-serif'
  const rawFontSize = Number.isFinite(label.fontSize) && label.fontSize > 0 ? label.fontSize : height * 0.5
  const padX = Math.max(1, height * 0.34)
  const padY = Math.max(1, height * 0.14)
  const innerWidth = width - padX * 2
  const innerHeight = height - padY * 2
  if (innerWidth <= 0 || innerHeight <= 0) return null

  const numberText = label.mode !== 'name' ? normalizeLabelNumber(label.number) : ''
  const nameText = label.mode !== 'number' ? label.name.trim() : ''
  const wantsNumber = numberText.length > 0
  const wantsName = nameText.length > 0
  const wantsCaptain = label.captain === true
  if (!wantsNumber && !wantsName && !wantsCaptain) return null

  const centerY = top + height / 2
  const baseNameFont = Math.min(rawFontSize, height * 0.64)
  const minReadableFont = Math.max(3.5, Math.min(baseNameFont, height * 0.32))
  const baseNumberFont = Math.min(Math.max(rawFontSize * 0.86, minReadableFont), height * 0.52)
  const gapBase = Math.max(1, height * 0.2)
  const minScale = Math.max(0.2, Math.min(1, minReadableFont / Math.max(baseNameFont, 0.001)))

  interface Metrics {
    nameFont: number
    numFont: number
    badgeHeight: number
    captainFont: number
    numberWidth: number
    captainWidth: number
    gap: number
  }

  const metricsFor = (scale: number, includeNumber: boolean, includeCaptain: boolean): Metrics => {
    const nameFont = Math.max(minReadableFont * Math.min(1, scale / Math.max(minScale, 0.001)), baseNameFont * scale)
    const numFont = Math.max(2, baseNumberFont * scale)
    const badgeHeight = Math.max(3, Math.min(innerHeight, numFont * 1.55))
    const gap = Math.max(1, gapBase * Math.min(1, scale))
    let numberWidth = 0
    if (includeNumber) {
      ctx.font = fontString(700, numFont, family)
      ctx.direction = 'ltr'
      numberWidth = measureText(ctx, numberText) + badgeHeight * 0.56
    }
    const captainFont = Math.max(2.5, badgeHeight * 0.64)
    let captainWidth = 0
    if (includeCaptain) {
      ctx.font = fontString(700, captainFont, family)
      ctx.direction = 'ltr'
      captainWidth = Math.max(badgeHeight, measureText(ctx, 'C') + badgeHeight * 0.4)
    }
    return { nameFont, numFont, badgeHeight, captainFont, numberWidth, captainWidth, gap }
  }

  const badgesWidthOf = (m: Metrics, includeNumber: boolean, includeCaptain: boolean): number => (
    (includeNumber ? m.numberWidth : 0)
    + (includeCaptain ? m.captainWidth : 0)
    + (includeNumber && includeCaptain ? m.gap : 0)
  )

  const finalize = (
    m: Metrics,
    includeNumber: boolean,
    includeCaptain: boolean,
    lines: readonly string[],
    lineWidths: readonly number[],
  ): PlayerLabelChipLayout => {
    const nameBlockWidth = lineWidths.length ? Math.max(...lineWidths) : 0
    const includeName = lines.length > 0 && nameBlockWidth > 0
    type PieceKind = 'name' | 'number' | 'captain'
    const pieces: Array<{ kind: PieceKind; width: number }> = []
    if (label.layoutDirection === 'rtl') {
      if (includeName) pieces.push({ kind: 'name', width: nameBlockWidth })
      if (includeNumber) pieces.push({ kind: 'number', width: m.numberWidth })
      if (includeCaptain) pieces.push({ kind: 'captain', width: m.captainWidth })
    } else {
      if (includeCaptain) pieces.push({ kind: 'captain', width: m.captainWidth })
      if (includeNumber) pieces.push({ kind: 'number', width: m.numberWidth })
      if (includeName) pieces.push({ kind: 'name', width: nameBlockWidth })
    }
    const totalWidth = pieces.reduce((sum, piece) => sum + piece.width, 0) + Math.max(0, pieces.length - 1) * m.gap
    const pills: PillDraw[] = []
    const texts: PlayerLabelTextDraw[] = []
    const blockDirection = labelTextDirection(nameText)
    const lineHeight = m.nameFont * 1.08
    let cursor = left + (width - totalWidth) / 2
    for (const piece of pieces) {
      if (piece.kind === 'name') {
        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index]!
          const lineWidth = lineWidths[index] ?? 0
          const alignOffset = blockDirection === 'rtl' ? nameBlockWidth - lineWidth : 0
          texts.push({
            text: line,
            x: cursor + alignOffset,
            y: centerY + (index - (lines.length - 1) / 2) * lineHeight,
            font: fontString(600, m.nameFont, family),
            fontSize: m.nameFont,
            direction: labelTextDirection(line),
            align: 'left',
            color: NAME_INK,
            maxWidth: nameBlockWidth,
          })
        }
      } else if (piece.kind === 'number') {
        pills.push({
          left: cursor,
          top: centerY - m.badgeHeight / 2,
          width: m.numberWidth,
          height: m.badgeHeight,
          radius: m.badgeHeight / 2,
          fill: label.numberBackground || 'rgba(255, 255, 255, 0.16)',
        })
        texts.push({
          text: numberText,
          x: cursor + m.numberWidth / 2,
          y: centerY,
          font: fontString(700, m.numFont, family),
          fontSize: m.numFont,
          direction: 'ltr',
          align: 'center',
          color: label.numberColor || NAME_INK,
          maxWidth: Math.max(0, m.numberWidth - m.badgeHeight * 0.36),
        })
      } else {
        pills.push({
          left: cursor,
          top: centerY - m.badgeHeight / 2,
          width: m.captainWidth,
          height: m.badgeHeight,
          radius: m.badgeHeight / 2,
          fill: CAPTAIN_FILL,
        })
        texts.push({
          text: 'C',
          x: cursor + m.captainWidth / 2,
          y: centerY,
          font: fontString(700, m.captainFont, family),
          fontSize: m.captainFont,
          direction: 'ltr',
          align: 'center',
          color: CAPTAIN_INK,
          maxWidth: Math.max(0, m.captainWidth - m.badgeHeight * 0.24),
        })
      }
      cursor += piece.width + m.gap
    }
    return { pills, texts }
  }

  // 1. Shrink-to-fit pass: start at the DOM font size and walk down to the readable floor.
  const STEPS = 12
  for (let step = 0; step <= STEPS; step += 1) {
    const scale = 1 - (1 - minScale) * (step / STEPS)
    const metrics = metricsFor(scale, wantsNumber, wantsCaptain)
    const badgesWidth = badgesWidthOf(metrics, wantsNumber, wantsCaptain)
    if (!wantsName) {
      if (badgesWidth <= innerWidth + 0.0001) return finalize(metrics, wantsNumber, wantsCaptain, [], [])
      continue
    }
    const nameGap = wantsNumber || wantsCaptain ? metrics.gap : 0
    const availableNameWidth = innerWidth - badgesWidth - nameGap
    if (availableNameWidth <= 1) continue
    ctx.font = fontString(600, metrics.nameFont, family)
    ctx.direction = labelTextDirection(nameText)
    const lineHeight = metrics.nameFont * 1.08
    let lines: string[] = []
    if (measureText(ctx, nameText) <= availableNameWidth && metrics.nameFont <= innerHeight + 0.0001) {
      lines = [nameText]
    } else if (lineHeight * 2 <= innerHeight + 0.0001) {
      const wrapped = wrapWords(ctx, nameText, availableNameWidth, 2)
      if (wrapped) lines = wrapped
    }
    if (!lines.length) continue
    const lineWidths = lines.map((line) => {
      ctx.font = fontString(600, metrics.nameFont, family)
      ctx.direction = labelTextDirection(line)
      return Math.min(availableNameWidth, measureText(ctx, line))
    })
    return finalize(metrics, wantsNumber, wantsCaptain, lines, lineWidths)
  }

  // 2. Last resort: readable-minimum font, badges shrunk only if the chip is
  //    extremely narrow, then ellipsis truncation for the name.
  let includeNumber = wantsNumber
  let includeCaptain = wantsCaptain
  let scale = minScale
  let metrics = metricsFor(scale, includeNumber, includeCaptain)
  for (let attempt = 0; attempt < 16 && badgesWidthOf(metrics, includeNumber, includeCaptain) > innerWidth; attempt += 1) {
    scale *= 0.86
    metrics = metricsFor(scale, includeNumber, includeCaptain)
  }
  if (badgesWidthOf(metrics, includeNumber, includeCaptain) > innerWidth) {
    // Drop optional badges that cannot fit even at a tiny scale.
    includeCaptain = false
    metrics = metricsFor(scale, includeNumber, false)
    if (badgesWidthOf(metrics, includeNumber, false) > innerWidth) includeNumber = false
  }
  const badgesWidth = badgesWidthOf(metrics, includeNumber, includeCaptain)
  let lines: string[] = []
  let lineWidths: number[] = []
  if (wantsName) {
    const nameGap = includeNumber || includeCaptain ? metrics.gap : 0
    const availableNameWidth = innerWidth - badgesWidth - nameGap
    if (availableNameWidth > 0) {
      const fallbackFont = Math.max(minReadableFont, Math.min(baseNameFont, innerHeight))
      ctx.font = fontString(600, fallbackFont, family)
      ctx.direction = labelTextDirection(nameText)
      const fitted = fitText(ctx, nameText, availableNameWidth)
      if (fitted) {
        metrics = { ...metrics, nameFont: fallbackFont }
        lines = [fitted]
        lineWidths = [measureText(ctx, fitted)]
      }
    }
  }
  if (!includeNumber && !includeCaptain && !lines.length) return null
  return finalize(metrics, includeNumber, includeCaptain, lines, lineWidths)
}

function drawChipBackground(ctx: CanvasRenderingContext2D, label: PlayerLabelSnapshot, radius: number, dashed: boolean): void {
  const { left, top, width, height } = label
  ctx.save()
  if (!dashed) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)'
    ctx.shadowBlur = height * 0.32
    ctx.shadowOffsetY = height * 0.1
  }
  roundedRectPath(ctx, left, top, width, height, radius)
  if (label.kind === 'drawing') {
    ctx.fillStyle = 'rgba(8, 19, 15, 0.9)'
  } else if (label.kind === 'empty-slot') {
    ctx.fillStyle = 'rgba(6, 16, 12, 0.8)'
  } else {
    ctx.fillStyle = label.selected ? 'rgba(13, 31, 23, 0.96)' : label.hovered ? 'rgba(11, 26, 19, 0.96)' : 'rgba(8, 19, 15, 0.88)'
  }
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  if (dashed && typeof ctx.setLineDash === 'function') ctx.setLineDash([Math.max(2, height * 0.18), Math.max(2, height * 0.14)])
  roundedRectPath(ctx, left, top, width, height, radius)
  ctx.strokeStyle = label.kind === 'drawing'
    ? 'rgba(255, 255, 255, 0.18)'
    : label.kind === 'empty-slot'
      ? 'rgba(255, 255, 255, 0.4)'
      : label.selected
        ? 'rgba(232, 196, 104, 0.95)'
        : label.hovered
          ? 'rgba(114, 219, 166, 0.82)'
          : 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = Math.max(1, height * 0.045)
  ctx.stroke()
  if (dashed && typeof ctx.setLineDash === 'function') ctx.setLineDash([])
  roundedRectPath(ctx, left, top, width, height, radius)
  ctx.clip()
}

function drawPlayerChip(ctx: CanvasRenderingContext2D, label: PlayerLabelSnapshot): void {
  const { width, height } = label
  if (width <= 0 || height <= 0 || !PLAYER_LABEL_MODES.includes(label.mode)) return
  const layout = layoutPlayerChip(ctx, label)
  if (!layout) return
  ctx.save()
  drawChipBackground(ctx, label, Math.min(height / 2, width / 2), false)
  for (const pill of layout.pills) {
    roundedRectPath(ctx, pill.left, pill.top, pill.width, pill.height, pill.radius)
    ctx.fillStyle = pill.fill
    ctx.fill()
  }
  for (const text of layout.texts) {
    ctx.font = text.font
    ctx.direction = text.direction
    ctx.textAlign = text.align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = text.color
    ctx.fillText(text.text, text.x, text.y)
  }
  ctx.restore()
}

interface PlainTextLayout {
  fontSize: number
  lines: string[]
  lineWidths: number[]
}

/** Fits plain text (empty slots / drawing notes) into a chip, wrapping where possible. */
function layoutPlainChipText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  baseFont: number,
  family: string,
  maxLines: number,
): PlainTextLayout | null {
  if (maxWidth <= 0 || maxHeight <= 0 || !text) return null
  const minFont = Math.max(3.5, Math.min(baseFont, maxHeight * 0.3))
  const steps = 10
  for (let step = 0; step <= steps; step += 1) {
    const fontSize = baseFont - (baseFont - minFont) * (step / steps)
    ctx.font = fontString(600, fontSize, family)
    ctx.direction = labelTextDirection(text)
    const lineHeight = fontSize * 1.14
    if (measureText(ctx, text) <= maxWidth && lineHeight <= maxHeight + 0.0001) {
      return { fontSize, lines: [text], lineWidths: [measureText(ctx, text)] }
    }
    if (maxLines > 1 && lineHeight * 2 <= maxHeight + 0.0001) {
      const wrapped = wrapWords(ctx, text, maxWidth, Math.min(maxLines, Math.floor(maxHeight / lineHeight + 1e-6)))
      if (wrapped?.length) {
        return { fontSize, lines: wrapped, lineWidths: wrapped.map((line) => Math.min(maxWidth, measureText(ctx, line))) }
      }
    }
  }
  const fontSize = Math.max(minFont, Math.min(baseFont, maxHeight))
  ctx.font = fontString(600, fontSize, family)
  ctx.direction = labelTextDirection(text)
  const fitted = fitText(ctx, text, maxWidth)
  return fitted ? { fontSize, lines: [fitted], lineWidths: [measureText(ctx, fitted)] } : null
}

function drawPlainChip(ctx: CanvasRenderingContext2D, label: PlayerLabelSnapshot): void {
  const { left, top, width, height } = label
  if (!(width > 0) || !(height > 0)) return
  const family = label.fontFamily?.trim() || 'sans-serif'
  const isDrawing = label.kind === 'drawing'
  const radius = isDrawing ? Math.min(height * 0.26, width * 0.18) : height / 2
  const padX = Math.max(1, Math.min(height * 0.34, width * 0.1))
  const padY = Math.max(1, height * 0.14)
  const text = (label.text || label.name || '').trim()
  if (!text) return
  const baseFont = Math.min(
    Number.isFinite(label.fontSize) && label.fontSize > 0 ? label.fontSize : height * 0.55,
    height * (isDrawing ? 0.8 : 0.62),
  )
  const layout = layoutPlainChipText(
    ctx,
    text,
    width - padX * 2,
    height - padY * 2,
    Math.max(3.5, baseFont),
    family,
    isDrawing ? Math.max(1, Math.min(6, Math.ceil((height - padY * 2) / Math.max(1, baseFont * 1.14)))) : 1,
  )
  ctx.save()
  drawChipBackground(ctx, label, radius, !isDrawing)
  if (layout) {
    const blockDirection = labelTextDirection(layout.lines[0] ?? text)
    const blockWidth = Math.max(...layout.lineWidths)
    const blockLeft = left + (width - blockWidth) / 2
    const lineHeight = layout.fontSize * 1.14
    const centerY = top + height / 2
    ctx.font = fontString(600, layout.fontSize, family)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillStyle = NAME_INK
    for (let index = 0; index < layout.lines.length; index += 1) {
      const line = layout.lines[index]!
      const lineWidth = layout.lineWidths[index] ?? 0
      const x = blockLeft + (blockDirection === 'rtl' ? blockWidth - lineWidth : 0)
      const y = centerY + (index - (layout.lines.length - 1) / 2) * lineHeight
      ctx.font = fontString(600, layout.fontSize, family)
      ctx.direction = labelTextDirection(line)
      ctx.fillText(line, x, y)
    }
  }
  ctx.restore()
}

function applyTransform(label: PlayerLabelSnapshot, transform: PlayerLabelTransform | null | undefined): PlayerLabelSnapshot {
  if (!transform) return label
  return transformPlayerLabelSnapshots([label], transform)[0] ?? label
}

/**
 * Draws captured chips over an already-composited WebGL frame. Coordinates are
 * source-canvas pixels; pass `options.transform` to map them onto a resized,
 * cropped or letterboxed export canvas.
 */
export function drawPlayerBadges(
  ctx: CanvasRenderingContext2D,
  labels: readonly PlayerLabelSnapshot[],
  options: DrawPlayerLabelOptions = {},
): void {
  for (const sourceLabel of labels) {
    const label = applyTransform(sourceLabel, options.transform)
    if (label.kind === 'empty-slot' || label.kind === 'drawing') drawPlainChip(ctx, label)
    else drawPlayerChip(ctx, label)
  }
}

/** Backward-compatible entry point used by the video exporter and Studio exports. */
export function drawPlayerLabelSnapshots(
  ctx: CanvasRenderingContext2D,
  labels: readonly PlayerLabelSnapshot[],
  options: DrawPlayerLabelOptions = {},
): void {
  drawPlayerBadges(ctx, labels, options)
}
