import { collectPlayerLabelSnapshots, drawPlayerLabelSnapshots } from './videoLabels'

export const SIMULATION_VIDEO_SECONDS = 30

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

/** Frame rendered at `elapsedSeconds` of the 30-second export. */
export function videoFrameAtElapsed(frameTimes: readonly number[], elapsedSeconds: number, plan: VideoExportPlan): number {
  if (!frameTimes.length) return 0
  const elapsed = Math.min(Math.max(0, elapsedSeconds), plan.targetSeconds)
  const sourceTime = plan.loop
    ? (elapsed * plan.playbackRate) % plan.sourceDurationSeconds
    : Math.min(Math.max(0, plan.sourceDurationSeconds - 0.0001), elapsed * plan.playbackRate)
  return frameIndexForTime(frameTimes, sourceTime)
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

export function selectVideoMimeType(isSupported: (mime: string) => boolean = (mime) => (
  typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)
)): string | null {
  for (const candidate of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4']) {
    if (isSupported(candidate)) return candidate
  }
  return null
}

function videoFilename(scenarioName: string | undefined, mimeType: string): string {
  const slug = (scenarioName ?? 'simulation').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'simulation'
  const extension = mimeType.includes('mp4') ? 'mp4' : 'webm'
  return `${slug}-30s.${extension}`
}

export interface RecordSimulationVideoOptions {
  canvas: HTMLCanvasElement
  frameTimes: readonly number[]
  sourceDurationSeconds: number
  targetSeconds?: number
  scenarioName?: string
  onFrame: (index: number) => void
  onProgress?: (progress: number) => void
  signal?: AbortSignal
  /** DOM subtree containing the active player label chips; defaults to the canvas parent. */
  labelsRoot?: ParentNode | null
}

/**
 * Records the live simulation canvas for 30 seconds using captureStream and
 * MediaRecorder. Shorter runs loop; longer runs play faster to fit exactly.
 * Returns the finished recording; the caller triggers the automatic download.
 */
export async function recordSimulationVideo(options: RecordSimulationVideoOptions): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const { canvas } = options
  if (!isSimulationVideoSupported() || typeof canvas.captureStream !== 'function') {
    throw new SimulationVideoError('unsupported', 'This browser does not support in-browser video recording (MediaRecorder / canvas.captureStream).')
  }
  const mimeType = selectVideoMimeType()
  if (!mimeType) throw new SimulationVideoError('unsupported', 'No supported video recording format is available in this browser.')
  if (!options.frameTimes.length) throw new SimulationVideoError('recording-failed', 'The saved run has no frames to record.')
  const plan = planSimulationVideo(options.sourceDurationSeconds, options.targetSeconds ?? SIMULATION_VIDEO_SECONDS)
  if (typeof document === 'undefined') throw new SimulationVideoError('unsupported', 'This browser cannot composite player labels onto the video.')
  const composite = document.createElement('canvas')
  composite.width = canvas.width
  composite.height = canvas.height
  const context = composite.getContext('2d', { alpha: false })
  if (!context) {
    throw new SimulationVideoError('unsupported', 'This browser cannot composite player labels onto the video.')
  }
  const labelsRoot = options.labelsRoot ?? canvas.parentElement
  const drawComposite = () => {
    if (composite.width !== canvas.width || composite.height !== canvas.height) {
      composite.width = canvas.width
      composite.height = canvas.height
    }
    context.fillStyle = '#07100c'
    context.fillRect(0, 0, composite.width, composite.height)
    context.drawImage(canvas, 0, 0, composite.width, composite.height)
    drawPlayerLabelSnapshots(context, collectPlayerLabelSnapshots(canvas, labelsRoot))
  }
  const stream = composite.captureStream(30)
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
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
  let lastFrame = -1
  return await new Promise((resolve, reject) => {
    let raf = 0
    let settled = false
    const cleanup = () => {
      cancelAnimationFrame(raf)
      options.signal?.removeEventListener('abort', onAbort)
      stream.getTracks().forEach((track) => track.stop())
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
      const elapsed = Math.min(plan.targetSeconds, (performance.now() - startedAt) / 1000)
      const frame = videoFrameAtElapsed(options.frameTimes, elapsed, plan)
      if (frame !== lastFrame) {
        lastFrame = frame
        options.onFrame(frame)
      }
      try { drawComposite() } catch {
        fail(new SimulationVideoError('recording-failed', 'The video frame could not be composited with its player labels.'))
        return
      }
      options.onProgress?.(Math.min(1, elapsed / plan.targetSeconds))
      if (elapsed >= plan.targetSeconds) {
        try { recorder.stop() } catch { fail(new SimulationVideoError('recording-failed', 'The recording could not be finished.')); return }
        cleanup()
        void stopped.then(() => {
          if (settled) return
          settled = true
          const blob = new Blob(chunks, { type: mimeType })
          if (!blob.size) reject(new SimulationVideoError('recording-failed', 'The browser returned an empty video recording.'))
          else resolve({ blob, filename: videoFilename(options.scenarioName, mimeType), mimeType })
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
      drawComposite()
      recorder.start(250)
    } catch { fail(new SimulationVideoError('recording-failed', 'The recorder could not start.')); return }
    raf = requestAnimationFrame(tick)
  })
}
