import { easeInOutCubic } from '@/domain'
import type { SimulationEvent, SimulationFrame } from '@/domain/simulation'
import { collectPlayerLabelSnapshots, drawPlayerLabelSnapshots } from './videoLabels'
import type { PlayerLabelSnapshot } from './videoLabels'
import {
  estimateReelFocusFromBall,
  reelCropRect,
  stepReelCamera,
  REEL_DEFAULT_SMOOTHING,
  REEL_DEFAULT_ZOOM,
} from './reelCamera'
import { coverFitRect } from '@/services/export/framing'
import type { ReelCameraState, ReelFocusSample, ReelPoint } from './reelCamera'

export const SIMULATION_VIDEO_SECONDS = 30
export const VIDEO_EXPORT_FPS = 60

export type VideoAspect = '16:9' | '9:16'
export type VideoResolution = '1080p' | '720p'

export const VIDEO_ASPECT_OPTIONS: readonly { value: VideoAspect; label: string }[] = [
  { value: '16:9', label: '16:9 Landscape' },
  { value: '9:16', label: '9:16 Reel' },
]

export const VIDEO_RESOLUTION_OPTIONS: readonly { value: VideoResolution; label: string }[] = [
  { value: '1080p', label: '1080p Full HD' },
  { value: '720p', label: '720p Lite' },
]

export interface VideoExportConfig {
  aspect: VideoAspect
  resolution: VideoResolution
  /** 9:16 only: gentle 0.5× slowdown around the decisive attacking moment. */
  slowMotion: boolean
  /** 9:16 only: clean broadcast-style title bar at the top of the Reel. */
  titleBar: boolean
  title: string
}

export const DEFAULT_VIDEO_EXPORT_CONFIG: VideoExportConfig = {
  aspect: '16:9',
  resolution: '1080p',
  slowMotion: false,
  titleBar: false,
  title: '',
}

export interface VideoEncodingConfig {
  aspect: VideoAspect
  resolution: VideoResolution
  width: number
  height: number
  fps: number
  bitrate: number
  mimeType: string
  formatLabel: string
  extension: 'mp4' | 'webm'
}

/** Pixel dimensions for each supported export aspect and resolution. */
export function videoExportDimensions(aspect: VideoAspect, resolution: VideoResolution): { width: number; height: number } {
  if (aspect === '9:16') return resolution === '1080p' ? { width: 1080, height: 1920 } : { width: 720, height: 1280 }
  return resolution === '1080p' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 }
}

/** Encoding bitrate: 8–12 Mbps at 1080p, 4–6 Mbps at the lighter 720p option. */
export function videoExportBitrate(aspect: VideoAspect, resolution: VideoResolution): number {
  if (resolution === '720p') return aspect === '9:16' ? 4_500_000 : 5_000_000
  return aspect === '9:16' ? 9_000_000 : 10_000_000
}

export function videoFormatLabel(mimeType: string): string {
  const mime = mimeType.toLowerCase()
  if (mime.includes('mp4')) {
    if (mime.includes('avc1') || mime.includes('h264')) return 'MP4 · H.264'
    return 'MP4'
  }
  if (mime.includes('av01')) return 'WebM · AV1'
  if (mime.includes('vp9') || mime.includes('vp09')) return 'WebM · VP9'
  if (mime.includes('vp8')) return 'WebM · VP8'
  return 'WebM'
}

/** Builds the complete, testable encoder configuration for one export. */
export function selectVideoEncodingConfig(
  options: Partial<Pick<VideoEncodingConfig, 'aspect' | 'resolution'>> = {},
  isSupported: (mime: string) => boolean = (mime) => (
    typeof MediaRecorder !== 'undefined'
    && typeof MediaRecorder.isTypeSupported === 'function'
    && MediaRecorder.isTypeSupported(mime)
  ),
): VideoEncodingConfig | null {
  const aspect = options.aspect === '9:16' ? '9:16' : '16:9'
  const resolution = options.resolution === '720p' ? '720p' : '1080p'
  const mimeType = selectVideoMimeType(isSupported)
  if (!mimeType) return null
  const dimensions = videoExportDimensions(aspect, resolution)
  return {
    aspect,
    resolution,
    ...dimensions,
    fps: VIDEO_EXPORT_FPS,
    bitrate: videoExportBitrate(aspect, resolution),
    mimeType,
    formatLabel: videoFormatLabel(mimeType),
    extension: mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm',
  }
}

export interface VideoExportPlan {
  targetSeconds: number
  sourceDurationSeconds: number
  /** >1 compresses a longer run smoothly into the 30-second clip; 1 keeps real timing. */
  playbackRate: number
  loop: boolean
  cycles: number
}

export function planSimulationVideo(sourceDurationSeconds: number, targetSeconds = SIMULATION_VIDEO_SECONDS): VideoExportPlan {
  const source = Number.isFinite(sourceDurationSeconds) && sourceDurationSeconds > 0 ? sourceDurationSeconds : 0.1
  if (source > targetSeconds) {
    return { targetSeconds, sourceDurationSeconds: source, playbackRate: source / targetSeconds, loop: false, cycles: 1 }
  }
  return {
    targetSeconds, sourceDurationSeconds: source, playbackRate: 1,
    loop: source < targetSeconds, cycles: Math.max(1, Math.ceil(targetSeconds / source - 0.000001)),
  }
}

export function frameIndexForTime(frameTimes: readonly number[], timeSeconds: number): number {
  if (!frameTimes.length) return 0
  let index = 0
  for (let i = 0; i < frameTimes.length; i += 1) {
    if (frameTimes[i]! <= timeSeconds + 0.000001) index = i
    else break
  }
  return Math.min(frameTimes.length - 1, Math.max(0, index))
}

/** Warps a base source time so a small passage is played at `factor` speed while the end stays aligned. */
export function slowMotionSourceTime(
  timeSeconds: number,
  sourceDurationSeconds: number,
  decisiveTimeSeconds: number | null | undefined,
  factor = 0.5,
  windowSeconds = 2.4,
): number {
  const duration = Math.max(0, sourceDurationSeconds)
  if (decisiveTimeSeconds === null || decisiveTimeSeconds === undefined || !Number.isFinite(decisiveTimeSeconds)) return timeSeconds
  if (duration <= 0 || timeSeconds <= 0) return Math.max(0, timeSeconds)
  const safeFactor = Math.min(1, Math.max(0.25, Number.isFinite(factor) ? factor : 0.5))
  const half = Math.max(0.1, Math.min(duration / 2, Number.isFinite(windowSeconds) ? windowSeconds / 2 : 1.2))
  const start = Math.max(0, Math.min(duration - half, decisiveTimeSeconds - half))
  const end = Math.min(duration, start + half * 2)
  if (timeSeconds <= start || timeSeconds >= end) {
    // After the slow window, advance slightly faster to reach the original end on time.
    if (timeSeconds <= end) return timeSeconds
    const slowedEnd = start + (end - start) * safeFactor
    const remainingSource = Math.max(0, duration - slowedEnd)
    const remainingBase = Math.max(1e-6, duration - end)
    return Math.min(duration, slowedEnd + (timeSeconds - end) * (remainingSource / remainingBase))
  }
  return Math.min(duration, start + (timeSeconds - start) * safeFactor)
}

export interface VideoFrameOptions {
  slowMotion?: boolean
  decisiveTimeSeconds?: number | null
  slowMotionFactor?: number
  slowMotionWindowSeconds?: number
}

/** Returns the interpolated "instant" of a source frame: the frame index and exact source time. */
export function videoMomentAtElapsed(
  frameTimes: readonly number[],
  elapsedSeconds: number,
  plan: VideoExportPlan,
  options: VideoFrameOptions = {},
): { frameIndex: number; sourceTime: number } {
  if (!frameTimes.length) return { frameIndex: 0, sourceTime: 0 }
  const elapsed = Math.min(Math.max(0, elapsedSeconds), plan.targetSeconds)
  let sourceTime = plan.loop
    ? (elapsed * plan.playbackRate) % plan.sourceDurationSeconds
    : Math.min(Math.max(0, plan.sourceDurationSeconds - 0.0001), elapsed * plan.playbackRate)
  if (options.slowMotion && options.decisiveTimeSeconds !== null && options.decisiveTimeSeconds !== undefined) {
    sourceTime = slowMotionSourceTime(
      sourceTime,
      plan.sourceDurationSeconds,
      options.decisiveTimeSeconds,
      options.slowMotionFactor ?? 0.5,
      options.slowMotionWindowSeconds ?? 2.4,
    )
  }
  return { frameIndex: frameIndexForTime(frameTimes, sourceTime), sourceTime }
}

/** Frame rendered at `elapsedSeconds` of the 30-second export. */
export function videoFrameAtElapsed(
  frameTimes: readonly number[],
  elapsedSeconds: number,
  plan: VideoExportPlan,
  options: VideoFrameOptions = {},
): number {
  return videoMomentAtElapsed(frameTimes, elapsedSeconds, plan, options).frameIndex
}

/**
 * Picks a decisive attacking passage for Reel slow motion: a final-third
 * entry or pass event when available, otherwise the largest ball movement
 * (the clearest shooting/passing action in a saved Studio run).
 */
export function findDecisiveMoment(
  frames: readonly Pick<SimulationFrame, 'time' | 'ball'>[],
  events: readonly Pick<SimulationEvent, 'time' | 'kind'>[] = [],
): number | null {
  const zone = events.find((event) => event.kind === 'final-third-entry')
  if (zone && Number.isFinite(zone.time)) return Math.max(0, zone.time)
  const pass = [...events].reverse().find((event) => event.kind === 'pass')
  if (pass && Number.isFinite(pass.time)) return Math.max(0, pass.time)
  let bestDistance = 0
  let bestTime: number | null = null
  for (let index = 0; index + 1 < frames.length; index += 1) {
    const from = frames[index]!
    const to = frames[index + 1]!
    const distance = Math.hypot(to.ball.x - from.ball.x, to.ball.y - from.ball.y)
    if (distance > bestDistance && Number.isFinite(to.time)) {
      bestDistance = distance
      bestTime = Math.max(0, to.time)
    }
  }
  return bestDistance > 0.25 ? bestTime : null
}

/** Smooth sub-frame sampling used by the 60 fps encoder between saved simulation frames. */
export function interpolateSimulationFrameAtTime(
  frames: readonly SimulationFrame[],
  sourceTimeSeconds: number,
): SimulationFrame | null {
  if (!frames.length) return null
  const time = Math.max(frames[0]!.time, Math.min(frames[frames.length - 1]!.time, sourceTimeSeconds))
  let index = frameIndexForTime(frames.map((frame) => frame.time), time)
  if (index >= frames.length - 1) return frames[frames.length - 1] ?? null
  const from = frames[index]!
  const to = frames[index + 1]!
  if (!to || to.time <= from.time) return from
  const linear = Math.min(1, Math.max(0, (time - from.time) / (to.time - from.time)))
  const eased = easeInOutCubic(linear)
  const playerById = new Map(to.players.map((player) => [player.id, player]))
  const players = from.players.map((player) => {
    const target = playerById.get(player.id)
    if (!target) return player
    return {
      ...player,
      x: player.x + (target.x - player.x) * eased,
      y: player.y + (target.y - player.y) * eased,
    }
  })
  // Include players that only exist in the next sampled frame.
  const seen = new Set(players.map((player) => player.id))
  for (const player of to.players) if (!seen.has(player.id)) players.push(player)

  let equipment: SimulationFrame['equipment']
  if (from.equipment || to.equipment) {
    equipment = {}
    for (const id of new Set([...Object.keys(from.equipment ?? {}), ...Object.keys(to.equipment ?? {})])) {
      const a = from.equipment?.[id]
      const b = to.equipment?.[id]
      if (!a || !b) {
        const chosen = a ?? b
        if (chosen) equipment[id] = [...chosen] as [number, number, number]
        continue
      }
      const rotationDelta = ((b[2] - a[2] + 540) % 360) - 180
      equipment[id] = [
        a[0] + (b[0] - a[0]) * eased,
        a[1] + (b[1] - a[1]) * eased,
        ((a[2] + rotationDelta * eased) % 360 + 360) % 360,
      ]
    }
  }

  const nearest = linear < 0.5 ? from : to
  return {
    ...nearest,
    tick: nearest.tick,
    time,
    ball: {
      x: from.ball.x + (to.ball.x - from.ball.x) * eased,
      y: from.ball.y + (to.ball.y - from.ball.y) * eased,
    },
    players,
    ...(equipment ? { equipment } : {}),
    hiddenDrawings: linear < 0.5 ? from.hiddenDrawings : to.hiddenDrawings,
  }
}

export type VideoExportErrorReason = 'unsupported' | 'recording-failed' | 'cancelled'
export type VideoExportState =
  | { status: 'idle' }
  | { status: 'exporting'; runId: string; progress: number }
  | { status: 'done'; runId: string; filename: string }
  | { status: 'error'; runId: string; reason: VideoExportErrorReason }

export type VideoExportAction =
  | { type: 'start'; runId: string }
  | { type: 'progress'; progress: number }
  | { type: 'finish'; filename: string }
  | { type: 'fail'; reason: VideoExportErrorReason }
  | { type: 'reset' }

export const initialVideoExportState: VideoExportState = { status: 'idle' }

/** Pure export trigger state used by the Performance Analysis UI and its tests. */
export function videoExportReducer(state: VideoExportState, action: VideoExportAction): VideoExportState {
  switch (action.type) {
    case 'start':
      if (state.status === 'exporting') return state
      return { status: 'exporting', runId: action.runId, progress: 0 }
    case 'progress':
      if (state.status !== 'exporting') return state
      return { ...state, progress: Math.min(1, Math.max(0, action.progress)) }
    case 'finish':
      if (state.status !== 'exporting') return state
      return { status: 'done', runId: state.runId, filename: action.filename }
    case 'fail':
      if (state.status !== 'exporting') return state
      return { status: 'error', runId: state.runId, reason: action.reason }
    case 'reset':
      return initialVideoExportState
    default:
      return state
  }
}

export class SimulationVideoError extends Error {
  readonly code: VideoExportErrorReason
  constructor(code: VideoExportErrorReason, message: string) {
    super(message)
    this.name = 'SimulationVideoError'
    this.code = code
  }
}

export function isSimulationVideoSupported(): boolean {
  return typeof window !== 'undefined'
    && typeof document !== 'undefined'
    && typeof MediaRecorder !== 'undefined'
    && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
}

/** Highest-quality supported codec: MP4/H.264, then WebM AV1/VP9, then VP8/default WebM. */
export function selectVideoMimeType(isSupported: (mime: string) => boolean = (mime) => (
  typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)
)): string | null {
  for (const candidate of [
    'video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1.4D402A', 'video/mp4;codecs=avc1', 'video/mp4',
    'video/webm;codecs=vp9', 'video/webm;codecs=av01.0.08M.08', 'video/webm;codecs=av01',
    'video/webm;codecs=vp8', 'video/webm',
  ]) {
    if (isSupported(candidate)) return candidate
  }
  return null
}

function safeVideoSlug(scenarioName: string | undefined): string {
  return (scenarioName ?? 'simulation').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'simulation'
}

export interface RecordSimulationVideoOptions {
  canvas: HTMLCanvasElement
  frameTimes: readonly number[]
  sourceDurationSeconds: number
  targetSeconds?: number
  scenarioName?: string
  /** 60 fps paced encoder step: `(frameIndex, exact interpolated sourceTime)`. */
  onFrame: (index: number, sourceTime?: number) => void
  onProgress?: (progress: number) => void
  signal?: AbortSignal
  /** DOM subtree containing the active player label chips; defaults to the canvas parent. */
  labelsRoot?: ParentNode | null
  aspect?: VideoAspect
  resolution?: VideoResolution
  /** 9:16 Reel extras. Ignored for 16:9 landscape exports. */
  slowMotion?: boolean
  decisiveTimeSeconds?: number | null
  titleBar?: boolean
  title?: string
  /** Supplies the ball and nearby screen-space player samples for smart Reel framing. */
  reelFocus?: (frameIndex: number) => { ball: ReelPoint | null; samples: readonly ReelFocusSample[]; fallback?: ReelPoint | null } | null
}

export interface RecordSimulationVideoResult {
  blob: Blob
  filename: string
  mimeType: string
  width: number
  height: number
  fps: number
  bitrate: number
  formatLabel: string
}

function drawReelTitleBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  title: string,
  arabic: boolean,
): void {
  const barHeight = Math.round(width * 0.12)
  const gradient = ctx.createLinearGradient(0, 0, 0, barHeight)
  gradient.addColorStop(0, 'rgba(4, 15, 11, 0.92)')
  gradient.addColorStop(1, 'rgba(4, 15, 11, 0)')
  ctx.save()
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, barHeight)
  ctx.fillStyle = '#E8C468'
  ctx.fillRect(arabic ? width - width * 0.1 - 5 : width * 0.05, barHeight * 0.47, 5, width * 0.055)
  ctx.font = `800 ${Math.round(width * 0.041)}px ${arabic ? '"Noto Sans Arabic", ' : ''}"Manrope", "Noto Sans Arabic", sans-serif`
  ctx.direction = arabic ? 'rtl' : 'ltr'
  ctx.textAlign = arabic ? 'right' : 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#F4FAF6'
  const text = (title || 'Tactical Genius').slice(0, 64)
  const x = arabic ? width - width * 0.1 : width * 0.075
  ctx.fillText(text, x, barHeight * 0.34, width * 0.82)
  ctx.restore()
}

/**
 * Records a paced 60 fps simulation video with deterministic frame-step timing,
 * high bitrate, codec selection, shared BiDi-safe badges and optional 9:16 Reel
 * smart framing / slow motion / title bar. The caller downloads the returned blob.
 */
export async function recordSimulationVideo(options: RecordSimulationVideoOptions): Promise<RecordSimulationVideoResult> {
  const { canvas } = options
  if (!isSimulationVideoSupported() || typeof canvas.captureStream !== 'function') {
    throw new SimulationVideoError('unsupported', 'This browser does not support in-browser video recording.')
  }
  const aspect = options.aspect === '9:16' ? '9:16' : '16:9'
  const resolution = options.resolution === '720p' ? '720p' : '1080p'
  const encoding = selectVideoEncodingConfig({ aspect, resolution })
  if (!encoding) throw new SimulationVideoError('unsupported', 'No supported video recording format is available in this browser.')
  if (!options.frameTimes.length) throw new SimulationVideoError('recording-failed', 'The saved run has no frames to record.')
  if (typeof document === 'undefined') throw new SimulationVideoError('unsupported', 'This browser cannot composite player labels onto the video.')

  const plan = planSimulationVideo(options.sourceDurationSeconds, options.targetSeconds ?? SIMULATION_VIDEO_SECONDS)
  const composite = document.createElement('canvas')
  composite.width = encoding.width
  composite.height = encoding.height
  const context = composite.getContext('2d', { alpha: false })
  if (!context) throw new SimulationVideoError('unsupported', 'This browser cannot composite player labels onto the video.')
  const labelsRoot = options.labelsRoot ?? canvas.parentElement
  const reel = aspect === '9:16'
  let reelCamera: ReelCameraState | null = null
  let lastFrame = -1

  const drawComposite = (frameIndex: number) => {
    const labels: PlayerLabelSnapshot[] = collectPlayerLabelSnapshots(canvas, labelsRoot)
    context.save()
    context.fillStyle = '#07100c'
    context.fillRect(0, 0, composite.width, composite.height)
    let labelTransform: { scale: number; offsetX: number; offsetY: number }

    if (reel) {
      const focusData = options.reelFocus?.(frameIndex)
      const focus = estimateReelFocusFromBall(focusData?.ball, focusData?.samples ?? [], focusData?.fallback)
      reelCamera = stepReelCamera(reelCamera, focus, {
        zoom: REEL_DEFAULT_ZOOM,
        smoothing: REEL_DEFAULT_SMOOTHING,
        sourceAspect: canvas.width / Math.max(1, canvas.height),
      })
      const { crop } = reelCropRect(canvas.width, canvas.height, reelCamera)
      if (crop.width > 0 && crop.height > 0) {
        context.drawImage(canvas, crop.left, crop.top, crop.width, crop.height, 0, 0, composite.width, composite.height)
      }
      const scale = composite.width / Math.max(1, crop.width)
      labelTransform = { scale, offsetX: -crop.left * scale, offsetY: -crop.top * scale }
    } else {
      const fit = coverFitRect(canvas.width, canvas.height, composite.width, composite.height)
      context.drawImage(canvas, fit.left, fit.top, fit.width, fit.height)
      const scale = fit.width / Math.max(1, canvas.width)
      labelTransform = { scale, offsetX: fit.left, offsetY: fit.top }
    }
    drawPlayerLabelSnapshots(context, labels, { transform: labelTransform })
    if (reel && options.titleBar) {
      // Keep the title inside the Reel's safe top area; it contains no watermark.
      drawReelTitleBar(context, composite.width, options.title ?? options.scenarioName ?? '', options.title ? /[\u0600-\u06FF]/.test(options.title) : false)
    }
    context.restore()
  }

  const stream = composite.captureStream(VIDEO_EXPORT_FPS)
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, { mimeType: encoding.mimeType, videoBitsPerSecond: encoding.bitrate })
  } catch {
    stream.getTracks().forEach((track) => track.stop())
    throw new SimulationVideoError('unsupported', 'This browser could not initialize video recording.')
  }
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data) }
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve()
    recorder.onerror = () => reject(new Error('MediaRecorder failed while recording the simulation.'))
  })
  const startedAt = performance.now()
  const frameOptions: VideoFrameOptions = {
    slowMotion: reel && options.slowMotion === true,
    decisiveTimeSeconds: options.decisiveTimeSeconds,
  }

  return await new Promise((resolve, reject) => {
    let raf = 0
    let settled = false
    let frameDirty = false
    // Keep the initial rendered frame in the composite before MediaRecorder starts.
    let currentMoment = videoMomentAtElapsed(options.frameTimes, 0, plan, frameOptions)
    const cleanup = () => {
      cancelAnimationFrame(raf)
      options.signal?.removeEventListener('abort', onAbort)
      stream.getTracks().forEach((track) => track.stop())
      // Best-effort release of the large backing stores; references go out of scope when this promise settles.
      composite.width = 1
      composite.height = 1
    }
    const fail = (error: SimulationVideoError) => {
      if (settled) return
      settled = true
      cleanup()
      try { if (recorder.state !== 'inactive') recorder.stop() } catch { /* Already stopped. */ }
      reject(error)
    }
    const onAbort = () => fail(new SimulationVideoError('cancelled', 'Video export was cancelled.'))
    options.signal?.addEventListener('abort', onAbort)

    const tick = () => {
      if (settled) return
      // The React/R3F scene renders on the frame after onFrame(); draw that
      // rendered frame before asking for the next instant, so video never lags.
      if (frameDirty) {
        try {
          drawComposite(lastFrame)
        } catch {
          fail(new SimulationVideoError('recording-failed', 'The video frame could not be composited with its player labels.'))
          return
        }
        frameDirty = false
      }
      const elapsed = Math.min(plan.targetSeconds, (performance.now() - startedAt) / 1000)
      const moment = videoMomentAtElapsed(options.frameTimes, elapsed, plan, frameOptions)
      currentMoment = moment
      if (moment.frameIndex !== lastFrame) {
        lastFrame = moment.frameIndex
        options.onFrame(moment.frameIndex, moment.sourceTime)
        frameDirty = true
      }
      options.onProgress?.(Math.min(1, elapsed / plan.targetSeconds))
      if (elapsed >= plan.targetSeconds) {
        if (frameDirty) {
          try { drawComposite(lastFrame) } catch { /* Final frame failure is surfaced by the empty-blob check below. */ }
          frameDirty = false
        }
        try { recorder.stop() } catch { fail(new SimulationVideoError('recording-failed', 'The recording could not be finished.')); return }
        cleanup()
        void stopped.then(() => {
          if (settled) return
          settled = true
          const blob = new Blob(chunks, { type: encoding.mimeType })
          if (!blob.size) reject(new SimulationVideoError('recording-failed', 'The browser returned an empty video recording.'))
          else resolve({
            blob,
            filename: `${safeVideoSlug(options.scenarioName)}-${aspect.replace(':', 'x')}-${resolution}-30s.${encoding.extension}`,
            mimeType: encoding.mimeType,
            width: encoding.width,
            height: encoding.height,
            fps: encoding.fps,
            bitrate: encoding.bitrate,
            formatLabel: encoding.formatLabel,
          })
        }).catch(() => {
          if (!settled) {
            settled = true
            reject(new SimulationVideoError('recording-failed', 'The video recording failed.'))
          }
        })
        return
      }
      raf = requestAnimationFrame(tick)
    }
    try {
      lastFrame = currentMoment.frameIndex
      options.onFrame(currentMoment.frameIndex, currentMoment.sourceTime)
      frameDirty = true
      recorder.start(250)
    } catch {
      fail(new SimulationVideoError('recording-failed', 'The recorder could not start.'))
      return
    }
    raf = requestAnimationFrame(tick)
  })
}
