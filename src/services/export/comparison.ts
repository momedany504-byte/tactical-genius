import { brandKitLogoSource, isValidBrandKit } from '@/domain'
import type { ClubBrandKit } from '@/domain'
import { loadBrandLogoImage, resolvePackBranding } from '@/services/matchDayPack/branding'
import type { PackBranding } from '@/services/matchDayPack/branding'
import { initialsOf } from '@/services/matchDayPack/branding'
import { canvasToPngBlob, safeExportFilename } from './png'
import { downloadBlob } from './download'
import { containFitRect } from './framing'

export interface ComparisonExportInput {
  /** The two already-captured high-resolution Studio snapshots. */
  planA: HTMLCanvasElement
  planB: HTMLCanvasElement
  planALabel: string
  planBLabel: string
  title: string
  formatLabel: string
  brandKit?: ClubBrandKit | null
  /** Server-verified Pro output access; Free exports carry the watermark. */
  isPro?: boolean
  language?: 'en' | 'ar'
}

export interface ComparisonLayout {
  width: number
  height: number
  margin: number
  gap: number
  panelWidth: number
  panelTop: number
  panelHeight: number
  labelTop: number
  titleTop: number
}

/** Pure side-by-side layout (left Plan A, right Plan B) used by the canvas renderer. */
export function comparisonLayout(planAWidth: number, planAHeight: number, planBWidth: number, planBHeight: number): ComparisonLayout {
  const margin = 56
  const gap = 36
  const targetHeight = 1080
  const panelHeight = Math.max(720, targetHeight)
  const panelWidth = Math.max(1280, Math.round(panelHeight * Math.max(planAWidth / Math.max(1, planAHeight), planBWidth / Math.max(1, planBHeight))))
  const titleTop = 44
  const labelTop = 150
  const panelTop = 224
  return {
    width: margin * 2 + gap + panelWidth * 2,
    height: panelTop + panelHeight + margin,
    margin,
    gap,
    panelWidth,
    panelTop,
    panelHeight,
    labelTop,
    titleTop,
  }
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + r, y)
  context.arcTo(x + width, y, x + width, y + height, r)
  context.arcTo(x + width, y + height, x, y + height, r)
  context.arcTo(x, y + height, x, y, r)
  context.arcTo(x, y, x + width, y, r)
  context.closePath()
}

/**
 * Renders both snapshots into one clean comparison sheet. Club Identity is
 * applied only to the document chrome; team kit colours inside the snapshots
 * are never altered.
 */
export async function renderComparisonCanvas(
  input: ComparisonExportInput,
): Promise<HTMLCanvasElement> {
  const layout = comparisonLayout(input.planA.width, input.planA.height, input.planB.width, input.planB.height)
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('This browser cannot create the comparison image.')
  const rtl = input.language === 'ar'
  const kit = isValidBrandKit(input.brandKit) ? input.brandKit : null
  const branding: PackBranding = resolvePackBranding(kit, { pro: input.isPro !== false })
  const logoSource = kit ? brandKitLogoSource(kit) : null
  const logo = logoSource ? await loadBrandLogoImage(logoSource) : null

  context.fillStyle = '#07100c'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = branding.primaryColor
  context.fillRect(0, 0, canvas.width, 12)
  context.fillStyle = branding.secondaryColor
  context.fillRect(0, 12, canvas.width, 3)

  context.direction = rtl ? 'rtl' : 'ltr'
  context.textBaseline = 'middle'
  context.fillStyle = '#eef8f1'
  context.textAlign = rtl ? 'right' : 'left'
  context.font = '700 54px Manrope, Arial, sans-serif'
  context.fillText(input.title, layout.margin, layout.titleTop + 42)
  context.fillStyle = '#a7bbaf'
  context.font = '600 25px Manrope, Arial, sans-serif'
  const identity = branding.source === 'club'
    ? [branding.teamName, branding.coachName, input.formatLabel].filter(Boolean).join('  ·  ')
    : ['Tactical Genius', input.formatLabel].join('  ·  ')
  context.fillText(identity, layout.margin, layout.titleTop + 94)

  const logoX = rtl ? layout.margin : canvas.width - layout.margin - 86
  if (logo) {
    context.save()
    roundedRect(context, logoX, layout.titleTop, 86, 86, 20)
    context.clip()
    context.drawImage(logo, logoX, layout.titleTop, 86, 86)
    context.restore()
  } else if (branding.source === 'club') {
    context.fillStyle = branding.primaryColor
    roundedRect(context, logoX, layout.titleTop, 86, 86, 20)
    context.fill()
    context.fillStyle = '#ffffff'
    context.textAlign = 'center'
    context.font = '800 30px Manrope, Arial, sans-serif'
    context.fillText(initialsOf(branding.teamName), logoX + 43, layout.titleTop + 44)
  }

  const plans = [
    { canvas: input.planA, label: input.planALabel, x: layout.margin },
    { canvas: input.planB, label: input.planBLabel, x: layout.margin + layout.panelWidth + layout.gap },
  ] as const
  for (const [index, plan] of plans.entries()) {
    context.direction = rtl ? 'rtl' : 'ltr'
    context.textAlign = 'left'
    context.fillStyle = '#3fc884'
    context.font = '700 22px "JetBrains Mono", monospace'
    context.fillText(index === 0 ? 'A' : 'B', plan.x, layout.labelTop + 20)
    context.fillStyle = '#eef8f1'
    context.font = '700 34px Manrope, Arial, sans-serif'
    context.fillText(plan.label || (index === 0 ? 'Plan A' : 'Plan B'), plan.x + 42, layout.labelTop + 20)
    context.fillStyle = '#0e1b14'
    roundedRect(context, plan.x, layout.panelTop - 10, layout.panelWidth + 20, layout.panelHeight + 20, 28)
    context.fill()
    context.save()
    roundedRect(context, plan.x, layout.panelTop, layout.panelWidth, layout.panelHeight, 20)
    context.clip()
    const fit = containFitRect(plan.canvas.width, plan.canvas.height, layout.panelWidth, layout.panelHeight)
    context.fillStyle = '#07100c'
    context.fillRect(plan.x, layout.panelTop, layout.panelWidth, layout.panelHeight)
    context.drawImage(plan.canvas, plan.x + fit.left, layout.panelTop + fit.top, fit.width, fit.height)
    context.restore()
  }

  context.direction = rtl ? 'rtl' : 'ltr'
  context.textAlign = rtl ? 'right' : 'left'
  context.fillStyle = '#83978b'
  context.font = '500 19px Manrope, Arial, sans-serif'
  context.fillText(branding.source === 'club' ? branding.teamName : 'Tactical Genius', layout.margin, layout.panelTop + layout.panelHeight + 32)
  if (branding.watermark) {
    // Free exports only: subtle corner mark, never over the pitch panels.
    context.save()
    context.globalAlpha = 0.42
    context.textAlign = rtl ? 'left' : 'right'
    context.fillStyle = '#d6e8dc'
    context.font = '700 17px Manrope, Arial, sans-serif'
    context.fillText('Tactical Genius', rtl ? layout.margin : layout.width - layout.margin, layout.panelTop + layout.panelHeight + 32)
    context.restore()
  }
  return canvas
}

export async function exportComparisonPng(
  input: ComparisonExportInput,
  filenameBase = 'tactical-comparison',
): Promise<void> {
  const canvas = await renderComparisonCanvas(input)
  const blob = await canvasToPngBlob(canvas)
  downloadBlob(blob, `${safeExportFilename(filenameBase)}-${Date.now()}.png`)
}
