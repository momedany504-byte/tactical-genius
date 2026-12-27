import type { PackLanguage } from './copy'

export interface RgbColor {
  r: number
  g: number
  b: number
}

/** Parses a six-digit hex colour; returns `null` for anything else. */
export function parseHexColor(value: string): RgbColor | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value.trim())
  if (!match) return null
  return {
    r: Number.parseInt(match[1]!, 16),
    g: Number.parseInt(match[2]!, 16),
    b: Number.parseInt(match[3]!, 16),
  }
}

export function withAlpha(hex: string, alpha: number): string {
  const color = parseHexColor(hex)
  if (!color) return `rgba(255, 255, 255, ${Math.min(1, Math.max(0, alpha))})`
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Math.min(1, Math.max(0, alpha))})`
}

function channelLuminance(channel: number): number {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(hex: string): number {
  const color = parseHexColor(hex)
  if (!color) return 0
  return 0.2126 * channelLuminance(color.r) + 0.7152 * channelLuminance(color.g) + 0.0722 * channelLuminance(color.b)
}

export function contrastRatio(a: string, b: string): number {
  const light = Math.max(relativeLuminance(a), relativeLuminance(b))
  const dark = Math.min(relativeLuminance(a), relativeLuminance(b))
  return (light + 0.05) / (dark + 0.05)
}

/** Chooses dark or light ink for legible text on an arbitrary brand/kit colour. */
export function readableInk(background: string, dark = '#07110C', light = '#F6FAF7'): string {
  return contrastRatio(background, light) >= contrastRatio(background, dark) ? light : dark
}

/** Blends two hex colours by `amount` (0 = a, 1 = b). Invalid input returns `a`. */
export function mixHex(a: string, b: string, amount: number): string {
  const first = parseHexColor(a)
  const second = parseHexColor(b)
  if (!first || !second) return a
  const t = Math.min(1, Math.max(0, amount))
  const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0')
  return `#${hex(first.r + (second.r - first.r) * t)}${hex(first.g + (second.g - first.g) * t)}${hex(first.b + (second.b - first.b) * t)}`
}

export function fontString(weight: number, size: number, language: PackLanguage, mono = false): string {
  const family = mono
    ? '"JetBrains Mono", ui-monospace, monospace'
    : language === 'ar'
      ? '"Noto Sans Arabic", "Manrope", sans-serif'
      : '"Manrope", "Noto Sans Arabic", sans-serif'
  return `${weight} ${size}px ${family}`
}

export function setTextDirection(ctx: CanvasRenderingContext2D, language: PackLanguage): void {
  ctx.direction = language === 'ar' ? 'rtl' : 'ltr'
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

export function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string,
): void {
  ctx.fillStyle = fill
  roundedRectPath(ctx, x, y, width, height, radius)
  ctx.fill()
}

export function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  stroke: string,
  lineWidth = 2,
): void {
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineWidth
  roundedRectPath(ctx, x, y, width, height, radius)
  ctx.stroke()
}

/** Shortens a line with an ellipsis until it fits `maxWidth`. */
export function ellipsizeLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return ''
  if (ctx.measureText(text).width <= maxWidth) return text
  let candidate = text
  while (candidate.length > 0 && ctx.measureText(`${candidate}…`).width > maxWidth) {
    candidate = candidate.slice(0, -1).trimEnd()
  }
  return candidate ? `${candidate}…` : ''
}

/**
 * Word-wraps text using the supplied 2D context, honoring the text direction
 * set on the context. The final line is ellipsized when content is cut off.
 */
export function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  direction: 'ltr' | 'rtl',
): string[] {
  const clean = text.replace(/\r/g, '').trim()
  if (!clean || maxWidth <= 0 || maxLines <= 0) return []
  ctx.direction = direction
  const words = clean.split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let current = ''
  let stopped = false
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
      continue
    }
    if (current) {
      lines.push(current)
      current = ''
      if (lines.length >= maxLines) {
        stopped = true
        break
      }
    }
    // A single word can be wider than the line. Keep it; `ellipsizeLine` below
    // constrains it without inventing spaces or dropping surrounding words.
    current = word
  }
  if (!stopped && current && lines.length < maxLines) lines.push(current)
  if (stopped || lines.length >= maxLines) {
    const visibleWords = lines.join(' ').split(/\s+/).filter(Boolean).length
    if (visibleWords < words.length) {
      const index = Math.min(lines.length, maxLines) - 1
      const last = lines[index] ?? ''
      lines[index] = ellipsizeLine(ctx, `${last} `, maxWidth).trimEnd()
      if (!lines[index]!.endsWith('…')) lines[index] = `${last}…`
    }
  }
  return lines.slice(0, maxLines).map((line) => ellipsizeLine(ctx, line, maxWidth))
}

/** Splits a block into editable bullet lines; keeps non-empty trimmed entries. */
export function textLines(text: string): string[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  color: string,
  lineWidth: number,
  headSize: number,
): void {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 0.5) return
  const angle = Math.atan2(dy, dx)
  const head = Math.min(headSize, length * 0.55)
  const shaftEndX = to.x - Math.cos(angle) * head * 0.75
  const shaftEndY = to.y - Math.sin(angle) * head * 0.75
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(shaftEndX, shaftEndY)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(to.x, to.y)
  ctx.lineTo(to.x - Math.cos(angle - Math.PI / 7) * head, to.y - Math.sin(angle - Math.PI / 7) * head)
  ctx.lineTo(to.x - Math.cos(angle + Math.PI / 7) * head, to.y - Math.sin(angle + Math.PI / 7) * head)
  ctx.closePath()
  ctx.fill()
}

/** Best-effort pixel size for any CanvasImageSource without assuming a DOM image class. */
export function imageSourceSize(source: CanvasImageSource): { width: number; height: number } {
  const record = source as unknown as Record<string, unknown>
  const width = typeof record.naturalWidth === 'number'
    ? record.naturalWidth
    : typeof record.videoWidth === 'number'
      ? record.videoWidth
      : typeof record.width === 'number'
        ? record.width
        : 0
  const height = typeof record.naturalHeight === 'number'
    ? record.naturalHeight
    : typeof record.videoHeight === 'number'
      ? record.videoHeight
      : typeof record.height === 'number'
        ? record.height
        : 0
  return { width: width > 0 ? width : 1, height: height > 0 ? height : 1 }
}

/** Encodes a canvas as a PNG blob, rejecting when the browser cannot encode it. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png')
  })
}
