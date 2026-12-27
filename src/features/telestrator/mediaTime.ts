/** Pure time helpers for stepping and displaying video positions. */

/** One frame step at 30 fps. The UI clamping keeps seeks inside the clip duration. */
export const FRAME_STEP_SECONDS = 1 / 30

export function clampMediaTime(seconds: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0
  if (!Number.isFinite(seconds)) return 0
  return Math.min(duration, Math.max(0, seconds))
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** Formats seconds as m:ss.hh (or h:mm:ss.hh for long clips). */
export function formatMediaTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const totalHundredths = Math.max(0, Math.round(safe * 100))
  const hundredths = totalHundredths % 100
  const totalSeconds = Math.floor(totalHundredths / 100)
  const secs = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const mins = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)
  const base = hours > 0 ? `${hours}:${pad2(mins)}:${pad2(secs)}` : `${mins}:${pad2(secs)}`
  return `${base}.${pad2(hundredths)}`
}
