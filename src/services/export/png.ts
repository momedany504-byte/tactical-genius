import { downloadBlob } from './download'
import { snapshotDimensions } from './framing'
import { loadBrandLogoImage, resolvePackBranding } from '@/services/matchDayPack/branding'
import { drawPngBrandingStrip } from './watermark'
import {
  collectPlayerLabelSnapshots,
  drawPlayerLabelSnapshots,
} from '@/services/performance/videoLabels'

export interface StudioSnapshot {
  canvas: HTMLCanvasElement
  width: number
  height: number
  /** Original on-screen WebGL canvas, kept for diagnostics / callers that need it. */
  source: HTMLCanvasElement
  viewport: HTMLElement
}

function studioViewport(root: ParentNode = document): { viewport: HTMLElement; canvas: HTMLCanvasElement } {
  const viewport = root instanceof HTMLElement && root.matches('[data-studio-viewport]')
    ? root
    : root.querySelector<HTMLElement>('[data-studio-viewport]')
  const canvas = viewport?.querySelector<HTMLCanvasElement>('canvas')
  if (!viewport || !canvas) throw new Error('Open a working 3D viewport before exporting an image.')
  return { viewport, canvas }
}

/**
 * Captures the live stadium/pitch view at a print-ready resolution.
 *
 * The snapshot keeps the active camera pose, lights, grass, shadows and tone
 * mapping by asking the live renderer to draw one synchronously sized frame.
 * DOM chips are read at their projected locations and re-drawn with the shared
 * BiDi-safe label renderer; no black framing or decorative bokeh is added.
 */
export async function captureStudioSnapshot(root: ParentNode = document): Promise<StudioSnapshot> {
  const { viewport, canvas: source } = studioViewport(root)
  if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready
  if (!source.width || !source.height) throw new Error('The 3D viewport is still loading. Please try again in a moment.')

  const dimensions = snapshotDimensions(source.width, source.height)
  const canvas = document.createElement('canvas')
  canvas.width = dimensions.width
  canvas.height = dimensions.height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('This browser cannot create an export image.')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'

  // Snapshot DOM chip coordinates in the source canvas's backing-pixel space
  // before the renderer temporarily changes size.
  const labels = collectPlayerLabelSnapshots(source, viewport)
  const labelScale = canvas.width / source.width
  let captured = false
  const paint = (rendered: HTMLCanvasElement) => {
    captured = true
    context.fillStyle = '#07100c'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(rendered, 0, 0, canvas.width, canvas.height)
    drawPlayerLabelSnapshots(context, labels, { transform: { scale: labelScale } })
  }

  try {
    source.dispatchEvent(new CustomEvent('tg-snapshot', {
      detail: { width: canvas.width, height: canvas.height, capture: paint },
    }))
  } catch (error) {
    throw new Error('The 3D pitch could not be captured. Please try again.', { cause: error })
  }

  // Graceful fallback for a detached renderer or a preview host without the
  // snapshot bridge: use the latest preserved WebGL frame.
  if (!captured) {
    context.fillStyle = '#07100c'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    drawPlayerLabelSnapshots(context, labels, { transform: { scale: labelScale } })
  }

  return { canvas, width: canvas.width, height: canvas.height, source, viewport }
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG encoding failed.')), 'image/png')
  })
}

export function safeExportFilename(title: string, fallback = 'tactical-session'): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return slug || fallback
}

/** Clean pitch snapshot only — the Drill Card adds a page layout around this image. */
export async function exportStudioPng(
  title: string,
  format: string,
  options: { brandKit?: unknown; isPro?: boolean; language?: 'en' | 'ar' } = {},
): Promise<void> {
  const snapshot = await captureStudioSnapshot()
  const branding = resolvePackBranding(options.brandKit, { pro: options.isPro === true })
  const logo = await loadBrandLogoImage(branding.logoDataUrl)
  const branded = drawPngBrandingStrip(snapshot.canvas, branding, { logo, language: options.language })
  const blob = await canvasToPngBlob(branded)
  downloadBlob(blob, `${safeExportFilename(title)}-${format}-${Date.now()}.png`)
}
