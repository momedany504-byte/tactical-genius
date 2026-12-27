import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  initialVideoExportState,
  isSimulationVideoSupported,
  planSimulationVideo,
  recordSimulationVideo,
  selectVideoMimeType,
  SimulationVideoError,
  videoExportReducer,
  videoFrameAtElapsed,
} from '../videoExport'

describe('30-second simulation video planning', () => {
  it('loops shorter runs and smoothly compresses longer runs to fit 30 seconds', () => {
    expect(planSimulationVideo(15)).toEqual({ targetSeconds: 30, sourceDurationSeconds: 15, playbackRate: 1, loop: true, cycles: 2 })
    expect(planSimulationVideo(5)).toMatchObject({ loop: true, cycles: 6, playbackRate: 1 })
    expect(planSimulationVideo(30)).toMatchObject({ loop: false, cycles: 1, playbackRate: 1 })
    expect(planSimulationVideo(60)).toEqual({ targetSeconds: 30, sourceDurationSeconds: 60, playbackRate: 2, loop: false, cycles: 1 })
    expect(planSimulationVideo(Number.NaN).sourceDurationSeconds).toBe(0.1)
  })

  it('maps export elapsed time to source frames for loops and compressed runs', () => {
    const loopPlan = planSimulationVideo(2)
    const loopTimes = [0, 0.5, 1, 1.5]
    expect(videoFrameAtElapsed(loopTimes, 0, loopPlan)).toBe(0)
    expect(videoFrameAtElapsed(loopTimes, 2, loopPlan)).toBe(0)
    expect(videoFrameAtElapsed(loopTimes, 2.75, loopPlan)).toBe(1)
    expect(videoFrameAtElapsed(loopTimes, 30, loopPlan)).toBe(0)

    const compressed = planSimulationVideo(60)
    const times = [0, 20, 40, 60]
    expect(videoFrameAtElapsed(times, 0, compressed)).toBe(0)
    expect(videoFrameAtElapsed(times, 10, compressed)).toBe(1)
    expect(videoFrameAtElapsed(times, 15, compressed)).toBe(1)
    expect(videoFrameAtElapsed(times, 29.9, compressed)).toBe(2)
    expect(videoFrameAtElapsed(times, 30, compressed)).toBe(2)
    expect(videoFrameAtElapsed([], 10, compressed)).toBe(0)
  })

  it('chooses the highest-quality supported MediaRecorder MIME type: H.264 MP4 then WebM', () => {
    expect(selectVideoMimeType(() => true)).toBe('video/mp4;codecs=avc1.640033')
    expect(selectVideoMimeType((mime) => !mime.startsWith('video/mp4'))).toBe('video/webm;codecs=vp9')
    expect(selectVideoMimeType((mime) => mime === 'video/webm;codecs=av01.0.08M.08')).toBe('video/webm;codecs=av01.0.08M.08')
    expect(selectVideoMimeType((mime) => mime === 'video/webm;codecs=vp9')).toBe('video/webm;codecs=vp9')
    expect(selectVideoMimeType((mime) => mime === 'video/webm;codecs=vp8')).toBe('video/webm;codecs=vp8')
    expect(selectVideoMimeType((mime) => mime === 'video/webm')).toBe('video/webm')
    expect(selectVideoMimeType((mime) => mime === 'video/mp4')).toBe('video/mp4')
    expect(selectVideoMimeType(() => false)).toBeNull()
  })
})

describe('video export trigger state', () => {
  it('transitions idle → exporting → done with bounded progress', () => {
    let state = videoExportReducer(initialVideoExportState, { type: 'start', runId: 'run-1' })
    expect(state).toEqual({ status: 'exporting', runId: 'run-1', progress: 0 })
    state = videoExportReducer(state, { type: 'progress', progress: 0.4 })
    expect(state).toMatchObject({ status: 'exporting', progress: 0.4 })
    state = videoExportReducer(state, { type: 'progress', progress: 2 })
    expect(state).toMatchObject({ progress: 1 })
    // Starting a second export while one is active is ignored.
    expect(videoExportReducer(state, { type: 'start', runId: 'run-2' })).toBe(state)
    state = videoExportReducer(state, { type: 'finish', filename: 'run-1-30s.webm' })
    expect(state).toEqual({ status: 'done', runId: 'run-1', filename: 'run-1-30s.webm' })
    expect(videoExportReducer(state, { type: 'fail', reason: 'unsupported' })).toBe(state)
  })

  it('reports unsupported and failed states, and resets back to idle', () => {
    let state = videoExportReducer(videoExportReducer(initialVideoExportState, { type: 'start', runId: 'run-1' }), { type: 'fail', reason: 'unsupported' })
    expect(state).toEqual({ status: 'error', runId: 'run-1', reason: 'unsupported' })
    expect(videoExportReducer(state, { type: 'progress', progress: 0.5 })).toBe(state)
    expect(videoExportReducer(state, { type: 'reset' })).toEqual({ status: 'idle' })
    state = videoExportReducer(videoExportReducer(initialVideoExportState, { type: 'start', runId: 'run-2' }), { type: 'fail', reason: 'recording-failed' })
    expect(state).toEqual({ status: 'error', runId: 'run-2', reason: 'recording-failed' })
  })

  afterEach(() => { vi.unstubAllGlobals() })

  it('rejects with a bilingual-ready unsupported code when MediaRecorder/captureStream are unavailable', async () => {
    expect(typeof window).toBe('undefined')
    expect(isSimulationVideoSupported()).toBe(false)
    await expect(recordSimulationVideo({
      canvas: {} as HTMLCanvasElement, frameTimes: [0, 1], sourceDurationSeconds: 10, onFrame: vi.fn(),
    })).rejects.toMatchObject({ code: 'unsupported' })
    await expect(recordSimulationVideo({
      canvas: {} as HTMLCanvasElement, frameTimes: [0, 1], sourceDurationSeconds: 10, onFrame: vi.fn(),
    })).rejects.toBeInstanceOf(SimulationVideoError)
  })
})
