/** Pure export sizing and file-naming for the telestrator snapshot. No DOM APIs. */

export const FALLBACK_SNAPSHOT_WIDTH = 1280
export const FALLBACK_SNAPSHOT_HEIGHT = 720
export const SNAPSHOT_MIME_TYPE = 'image/png'

export interface SnapshotSourceSize {
  readonly width: number
  readonly height: number
}

export interface SnapshotExportPlan {
  readonly width: number
  readonly height: number
  /** True when usable intrinsic dimensions were unavailable and the 1280×720 fallback is used. */
  readonly fallback: boolean
  readonly mimeType: typeof SNAPSHOT_MIME_TYPE
}

function isUsableDimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
}

/**
 * Chooses the PNG dimensions for a snapshot from the loaded media's intrinsic
 * size (videoWidth/Height or naturalWidth/Height). Any missing or invalid
 * dimension pair falls back to 1280×720 rather than stretching the frame.
 */
export function planSnapshotExport(
  source?: Partial<SnapshotSourceSize> | null,
): SnapshotExportPlan {
  const width = source?.width
  const height = source?.height
  if (isUsableDimension(width) && isUsableDimension(height)) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      fallback: false,
      mimeType: SNAPSHOT_MIME_TYPE,
    }
  }
  return {
    width: FALLBACK_SNAPSHOT_WIDTH,
    height: FALLBACK_SNAPSHOT_HEIGHT,
    fallback: true,
    mimeType: SNAPSHOT_MIME_TYPE,
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Builds a readable, filesystem-safe PNG name from the source file name.
 * Letters and digits in any script are kept; punctuation becomes one dash.
 * `date` is injected so the name is deterministic in tests.
 */
export function snapshotFilename(sourceName: string, date: Date = new Date()): string {
  const withoutExtension = sourceName.replace(/\.[^./\\]+$/, '')
  const safeBase = withoutExtension
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  const stamp = [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate()),
    '-',
    pad2(date.getHours()),
    pad2(date.getMinutes()),
    pad2(date.getSeconds()),
  ].join('')
  return `${safeBase || 'telestrator'}-snapshot-${stamp}.png`
}
