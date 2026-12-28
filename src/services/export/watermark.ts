import { fontString, withAlpha } from '@/services/matchDayPack/canvas'
import type { PackBranding } from '@/services/matchDayPack/branding'

/**
 * Small, ink-friendly product mark reserved for Free exports. Renderers put it
 * in their footer/corner chrome — never over the centre of the pitch.
 */
export function drawExportWatermark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  language: 'en' | 'ar' = 'en',
  options: { color?: string; alpha?: number; align?: CanvasTextAlign; size?: number } = {},
): void {
  ctx.save()
  ctx.direction = language === 'ar' ? 'rtl' : 'ltr'
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = options.align ?? (language === 'ar' ? 'left' : 'right')
  ctx.font = fontString(700, options.size ?? 22, language, true)
  ctx.fillStyle = withAlpha(options.color ?? '#FFFFFF', options.alpha ?? 0.5)
  ctx.fillText('TACTICAL GENIUS', x, y)
  ctx.restore()
}

/**
 * Draws the exporter footer strip for the clean PNG save. Free output gets the
 * corner watermark; Pro gets the saved club crest/name/accent instead. Returns
 * a fresh canvas so branding can never cover players or the centre circle.
 */
export function drawPngBrandingStrip(
  source: HTMLCanvasElement,
  branding: PackBranding,
  options: { logo?: CanvasImageSource | null; language?: 'en' | 'ar' } = {},
): HTMLCanvasElement {
  const needsStrip = branding.watermark || branding.source === 'club'
  if (!needsStrip) return source
  const stripHeight = 68
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height + stripHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return source
  ctx.drawImage(source, 0, 0)
  ctx.fillStyle = '#07120d'
  ctx.fillRect(0, source.height, canvas.width, stripHeight)
  ctx.fillStyle = withAlpha(branding.primaryColor, 0.95)
  ctx.fillRect(0, source.height, canvas.width, 3)

  const rtl = options.language === 'ar'
  const language = options.language ?? 'en'
  const margin = Math.round(canvas.width * 0.022)
  const baseline = source.height + 43
  if (branding.watermark) {
    drawExportWatermark(ctx, rtl ? margin : canvas.width - margin, baseline, language, {
      color: '#D7EADF',
      alpha: 0.62,
      align: rtl ? 'left' : 'right',
      size: Math.max(17, Math.round(canvas.width / 95)),
    })
    ctx.fillStyle = '#2FBF7A'
    ctx.beginPath()
    ctx.arc(rtl ? canvas.width - margin - 8 : margin + 8, baseline - 7, 5, 0, Math.PI * 2)
    ctx.fill()
    return canvas
  }

  const startX = rtl ? canvas.width - margin : margin
  const logoSize = 42
  const logoX = rtl ? startX - logoSize : startX
  if (options.logo) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(logoX + logoSize / 2, source.height + 33, logoSize / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(options.logo, logoX, source.height + 12, logoSize, logoSize)
    ctx.restore()
  } else {
    ctx.fillStyle = withAlpha(branding.primaryColor, 0.9)
    ctx.beginPath()
    ctx.arc(logoX + logoSize / 2, source.height + 33, logoSize / 2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textAlign = rtl ? 'right' : 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#EEF7F1'
  ctx.font = fontString(700, Math.max(17, Math.round(canvas.width / 98)), language)
  const textX = rtl ? logoX - 14 : logoX + logoSize + 14
  ctx.fillText(branding.teamName, textX, source.height + 38, canvas.width * 0.5)
  ctx.fillStyle = '#92AB9B'
  ctx.font = fontString(600, Math.max(12, Math.round(canvas.width / 140)), language, true)
  if (branding.coachName) ctx.fillText(branding.coachName, textX, source.height + 56, canvas.width * 0.5)
  ctx.fillStyle = branding.secondaryColor
  ctx.fillRect(rtl ? 0 : canvas.width - margin - 64, source.height + 26, 64, 8)
  return canvas
}
