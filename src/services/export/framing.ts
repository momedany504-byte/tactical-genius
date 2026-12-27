/**
 * Shared export framing helpers for Studio PNG snapshots and Drill Cards.
 *
 * The live WebGL canvas can be any CSS size and device pixel ratio. Snapshots
 * are rendered offscreen at a target aspect-preserving resolution, so the
 * captured pitch fills the image rather than being padded into a dark void.
 */

export const SNAPSHOT_MIN_WIDTH = 1920
export const SNAPSHOT_MIN_HEIGHT = 1080
/** A4 at 300 dpi; used for print-ready Drill Card PNG/PDF output. */
export const DRILL_CARD_WIDTH = 2480
export const DRILL_CARD_HEIGHT = 3508

export interface ExportDimensions {
  width: number
  height: number
}

export interface ExportRect extends ExportDimensions {
  left: number
  top: number
}

function evenCeil(value: number): number {
  return Math.max(2, Math.ceil(value / 2) * 2)
}

/** Smallest clean pixel size matching the source aspect and meeting Full HD minimums. */
export function snapshotDimensions(sourceWidth: number, sourceHeight: number): ExportDimensions {
  const safeWidth = Number.isFinite(sourceWidth) && sourceWidth > 0 ? sourceWidth : 16
  const safeHeight = Number.isFinite(sourceHeight) && sourceHeight > 0 ? sourceHeight : 9
  const aspect = Math.min(4, Math.max(0.45, safeWidth / safeHeight))
  let width = Math.max(SNAPSHOT_MIN_WIDTH, SNAPSHOT_MIN_HEIGHT * aspect)
  let height = width / aspect
  if (height < SNAPSHOT_MIN_HEIGHT) {
    height = SNAPSHOT_MIN_HEIGHT
    width = height * aspect
  }
  return { width: evenCeil(width), height: evenCeil(height) }
}

/** Destination rect that crops coverage (no stretching) into an export frame. */
export function coverFitRect(
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
): ExportRect {
  const sw = Math.max(0, Number.isFinite(sourceWidth) ? sourceWidth : 0)
  const sh = Math.max(0, Number.isFinite(sourceHeight) ? sourceHeight : 0)
  const ow = Math.max(0, Number.isFinite(outputWidth) ? outputWidth : 0)
  const oh = Math.max(0, Number.isFinite(outputHeight) ? outputHeight : 0)
  if (sw <= 0 || sh <= 0 || ow <= 0 || oh <= 0) return { left: 0, top: 0, width: ow, height: oh }
  const scale = Math.max(ow / sw, oh / sh)
  const width = sw * scale
  const height = sh * scale
  return { left: (ow - width) / 2, top: (oh - height) / 2, width, height }
}

/** Destination rect that contains the whole source without cropping or stretching. */
export function containFitRect(
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
): ExportRect {
  const sw = Math.max(0, Number.isFinite(sourceWidth) ? sourceWidth : 0)
  const sh = Math.max(0, Number.isFinite(sourceHeight) ? sourceHeight : 0)
  const ow = Math.max(0, Number.isFinite(outputWidth) ? outputWidth : 0)
  const oh = Math.max(0, Number.isFinite(outputHeight) ? outputHeight : 0)
  if (sw <= 0 || sh <= 0 || ow <= 0 || oh <= 0) return { left: 0, top: 0, width: ow, height: oh }
  const scale = Math.min(ow / sw, oh / sh)
  const width = sw * scale
  const height = sh * scale
  return { left: (ow - width) / 2, top: (oh - height) / 2, width, height }
}
