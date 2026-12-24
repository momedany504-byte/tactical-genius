import type { PlayerLabelMode } from '@/domain'
import { labelRectFromAnchor } from '@/lib/tokenLabelLayout'

export type VideoLabelDirection = 'ltr' | 'rtl'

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
}

const RTL_SCRIPT = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
const PLAYER_LABEL_MODES: readonly PlayerLabelMode[] = ['number', 'name', 'name-and-number']

/** Matches the isolation behaviour of `<bdi>`: the first strong character sets the direction. */
export function labelTextDirection(text: string): VideoLabelDirection {
  for (const character of text) {
    if (RTL_SCRIPT.test(character)) return 'rtl'
    if (/\p{L}/u.test(character)) return 'ltr'
  }
  return 'ltr'
}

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

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0 || !text) return ''
  if (ctx.measureText(text).width <= maxWidth) return text
  const characters = [...text]
  while (characters.length > 0) {
    characters.pop()
    const candidate = `${characters.join('')}…`
    if (ctx.measureText(candidate).width <= maxWidth) return candidate
  }
  return '…'
}

/** Re-applies the live bottom-centre anchor inside exported frame pixels. */
export function anchorVideoLabelRect(
  rect: { left: number; top: number; width: number; height: number },
  anchor: { x: number; y: number } | null,
): { left: number; top: number; width: number; height: number } {
  return anchor ? labelRectFromAnchor(anchor, { width: rect.width, height: rect.height }) : rect
}

/**
 * Reads the active DOM chips rendered over the WebGL canvas. This keeps the
 * export in sync with the workspace's Name / Number display setting and with
 * the actual projected camera positions, including Arabic RTL page direction.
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
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) continue
    // The live overlay anchors the chip bottom-centre above the projected 3D
    // token silhouette. Re-apply that exact anchor in the export snapshot so
    // recorded video labels keep the same clearance from the player model.
    let box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    const anchorX = Number.parseFloat(host?.dataset.anchorX ?? '')
    const anchorY = Number.parseFloat(host?.dataset.anchorY ?? '')
    const origin = host?.offsetParent instanceof Element ? host.offsetParent.getBoundingClientRect() : null
    if (host && Number.isFinite(anchorX) && Number.isFinite(anchorY) && origin) {
      box = anchorVideoLabelRect(
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        { x: origin.left + anchorX, y: origin.top + anchorY },
      )
    }
    const left = (box.left - canvasRect.left) * scaleX
    const top = (box.top - canvasRect.top) * scaleY
    const width = box.width * scaleX
    const height = box.height * scaleY
    if (left + width <= 0 || top + height <= 0 || left >= canvas.width || top >= canvas.height) continue

    const style = window.getComputedStyle(element)
    const labelText = element.dataset.labelText ?? ''
    const mode = readMode(element.dataset.labelMode)
    let name = (element.dataset.playerName ?? '').trim()
    let shirtNumber = (element.dataset.shirtNumber ?? '').trim()
    if (!shirtNumber) shirtNumber = labelText.match(/#(\d+)/)?.[1] ?? ''
    if (!name && mode !== 'number') name = labelText.replace(/^#\d+\s*/, '').trim()
    const number = shirtNumber ? `#${shirtNumber}` : mode === 'number' ? labelText : ''
    const badge = element.querySelector<HTMLElement>('[data-shirt-badge]')
    const badgeStyle = badge ? window.getComputedStyle(badge) : null
    const declaredScale = Number.parseFloat(host?.dataset.labelScale ?? '')
    const visualScale = Number.isFinite(declaredScale) && declaredScale > 0
      ? declaredScale
      : element.offsetWidth > 0
        ? Math.min(1.5, Math.max(0.5, rect.width / element.offsetWidth))
        : 1
    const computedFontSize = Number.parseFloat(style.fontSize) * visualScale * scaleY

    snapshots.push({
      left,
      top,
      width,
      height,
      text: labelText || [number, name].filter(Boolean).join(' '),
      name: mode === 'number' ? '' : name,
      number: mode === 'name' ? '' : number,
      mode,
      layoutDirection: style.direction === 'rtl' ? 'rtl' : 'ltr',
      fontFamily: style.fontFamily || 'sans-serif',
      fontSize: Number.isFinite(computedFontSize) && computedFontSize > 0 ? computedFontSize : height * 0.5,
      numberColor: badgeStyle?.color || '#eef5f0',
      numberBackground: badgeStyle?.backgroundColor || 'rgba(255, 255, 255, 0.16)',
      selected: element.dataset.selected === 'true',
      hovered: element.dataset.hovered === 'true',
    })
  }
  return snapshots
}

function drawLabel(ctx: CanvasRenderingContext2D, label: PlayerLabelSnapshot): void {
  const { left, top, width, height } = label
  if (width <= 0 || height <= 0 || !PLAYER_LABEL_MODES.includes(label.mode)) return
  const radius = Math.min(height / 2, width / 2)
  const showNumber = label.mode !== 'name' && label.number.length > 0
  const showName = label.mode !== 'number' && label.name.length > 0
  if (!showNumber && !showName) return

  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)'
  ctx.shadowBlur = height * 0.32
  ctx.shadowOffsetY = height * 0.1
  roundedRectPath(ctx, left, top, width, height, radius)
  ctx.fillStyle = label.selected ? 'rgba(13, 31, 23, 0.96)' : label.hovered ? 'rgba(11, 26, 19, 0.96)' : 'rgba(8, 19, 15, 0.88)'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.strokeStyle = label.selected ? 'rgba(232, 196, 104, 0.95)' : label.hovered ? 'rgba(114, 219, 166, 0.82)' : 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = Math.max(1, height * 0.045)
  ctx.stroke()
  roundedRectPath(ctx, left, top, width, height, radius)
  ctx.clip()

  const padX = height * 0.38
  const gap = height * 0.26
  const innerWidth = Math.max(0, width - padX * 2)
  const numberFontSize = Math.max(8, label.fontSize * 0.9)
  const badgeHeight = Math.min(height * 0.68, label.fontSize * 1.55)
  ctx.font = `700 ${numberFontSize}px ${label.fontFamily}`
  ctx.direction = 'ltr'
  const numberWidth = showNumber ? ctx.measureText(label.number).width : 0
  const badgeWidth = showNumber ? numberWidth + badgeHeight * 0.84 : 0
  const availableNameWidth = Math.max(0, innerWidth - (showNumber ? badgeWidth + gap : 0))
  ctx.font = `600 ${label.fontSize}px ${label.fontFamily}`
  ctx.direction = labelTextDirection(label.name)
  const nameText = showName ? fitText(ctx, label.name, availableNameWidth) : ''
  const nameWidth = nameText ? ctx.measureText(nameText).width : 0
  const totalWidth = (showNumber ? badgeWidth : 0) + (showNumber && nameText ? gap : 0) + nameWidth
  let cursorX = left + padX + Math.max(0, (innerWidth - totalWidth) / 2)
  const centerY = top + height / 2

  let badgeX = left + (width - badgeWidth) / 2
  let nameX = left + (width - nameWidth) / 2
  if (showNumber && nameText) {
    if (label.layoutDirection === 'rtl') {
      nameX = cursorX
      badgeX = cursorX + nameWidth + gap
    } else {
      badgeX = cursorX
      nameX = cursorX + badgeWidth + gap
    }
  }

  if (nameText) {
    ctx.font = `600 ${label.fontSize}px ${label.fontFamily}`
    ctx.direction = labelTextDirection(label.name)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#eef5f0'
    ctx.fillText(nameText, nameX, centerY)
  }
  if (showNumber) {
    const badgeTop = centerY - badgeHeight / 2
    roundedRectPath(ctx, badgeX, badgeTop, badgeWidth, badgeHeight, badgeHeight / 2)
    ctx.fillStyle = label.numberBackground
    ctx.fill()
    ctx.font = `700 ${numberFontSize}px ${label.fontFamily}`
    ctx.direction = 'ltr'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = label.numberColor
    ctx.fillText(label.number, badgeX + badgeWidth / 2, centerY + numberFontSize * 0.02)
  }
  ctx.restore()
}

/** Draws the captured chips over an already-composited WebGL frame. */
export function drawPlayerLabelSnapshots(
  ctx: CanvasRenderingContext2D,
  labels: readonly PlayerLabelSnapshot[],
): void {
  for (const label of labels) drawLabel(ctx, label)
}
