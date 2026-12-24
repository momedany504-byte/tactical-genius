import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_PLAYBACK_SPEED, isPlaybackSpeed } from '@/config/studio'
import type { PlaybackSpeed } from '@/config/studio'
import type { SimulationFrame, SimulationRun } from '@/domain/simulation'

/** Frame index for a playhead time given sorted frame start times. */
export function frameAtTime(frameStartTimes: readonly number[], timeSeconds: number, frameCount = frameStartTimes.length): number {
  if (!frameCount) return 0
  let index = 0
  for (let i = 0; i < frameCount; i += 1) {
    if ((frameStartTimes[i] ?? 0) <= timeSeconds + 0.000001) index = i
    else break
  }
  return Math.min(frameCount - 1, Math.max(0, index))
}

export function runFrameStartTimes(run: Pick<SimulationRun, 'frames'> | null | undefined): number[] {
  return run?.frames.map((frame) => frame.time) ?? []
}

/** Total playback seconds for engine frames (scenario duration when available). */
export function runDurationSeconds(
  run: (Pick<SimulationRun, 'frames'> & { durationSeconds?: number }) | null | undefined,
  scenarioDuration?: number,
): number {
  const explicit = run?.durationSeconds
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) return explicit
  if (!run?.frames.length) return 0
  if (typeof scenarioDuration === 'number' && Number.isFinite(scenarioDuration) && scenarioDuration > 0) return scenarioDuration
  const frames = run.frames
  const last = frames[frames.length - 1]!.time
  const step = frames.length > 1 ? frames[1]!.time - frames[0]!.time : 1
  return Math.max(last, last + Math.max(0.01, step))
}

export function formatPlaybackSpeed(speed: number): string {
  return `${speed}×`
}

export interface PlaybackClockOptions {
  frameCount: number
  frameStartTimes: readonly number[]
  totalDurationSeconds: number
  playing: boolean
  speed: number
  loop: boolean
  frameIndex: number
  onPlayingChange: (playing: boolean) => void
  onFrameChange: (index: number) => void
}

/**
 * Shared requestAnimationFrame clock used by Match Simulator, Performance
 * Analysis and Simulation Mode. It owns only the playhead position; callers
 * decide how a frame/time maps to rendered 3D geometry.
 */
export function usePlaybackClock({
  frameCount, frameStartTimes, totalDurationSeconds, playing, speed, loop, frameIndex, onPlayingChange, onFrameChange,
}: PlaybackClockOptions): { positionSeconds: number; seek: (seconds: number) => void; seekFrame: (index: number) => void } {
  const [positionSeconds, setPositionSeconds] = useState(0)
  const positionRef = useRef(0)
  const lastRef = useRef<number | null>(null)

  useEffect(() => {
    if (playing) return
    const start = frameStartTimes[Math.min(Math.max(0, frameIndex), Math.max(0, frameCount - 1))] ?? 0
    positionRef.current = start
    // This is a controlled clock: playhead position mirrors external frame/selection changes.
    // eslint-disable-next-line react/set-state-in-effect
    setPositionSeconds(start)
  }, [playing, frameIndex, frameStartTimes, frameCount])

  useEffect(() => {
    if (!playing) lastRef.current = null
  }, [playing])

  useEffect(() => {
    if (!playing || frameCount === 0 || totalDurationSeconds <= 0) return
    let raf = 0
    const tick = (now: number) => {
      if (lastRef.current === null) lastRef.current = now
      const delta = Math.min(0.25, Math.max(0, (now - lastRef.current) / 1000))
      lastRef.current = now
      let next = positionRef.current + delta * Math.max(0.1, speed)
      if (next >= totalDurationSeconds) {
        if (loop) {
          next = next % totalDurationSeconds
        } else {
          positionRef.current = totalDurationSeconds
          setPositionSeconds(totalDurationSeconds)
          const last = Math.max(0, frameCount - 1)
          if (last !== frameIndex) onFrameChange(last)
          onPlayingChange(false)
          return
        }
      }
      positionRef.current = next
      setPositionSeconds(next)
      const index = frameAtTime(frameStartTimes, next, frameCount)
      if (index !== frameIndex) onFrameChange(index)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, loop, frameCount, totalDurationSeconds, frameStartTimes, frameIndex, onFrameChange, onPlayingChange])

  const seek = useCallback((seconds: number) => {
    const duration = Math.max(0, totalDurationSeconds)
    const clamped = Math.min(Math.max(0, seconds), duration)
    positionRef.current = clamped
    setPositionSeconds(clamped)
    const index = frameAtTime(frameStartTimes, clamped, frameCount)
    if (index !== frameIndex) onFrameChange(index)
  }, [frameStartTimes, frameCount, frameIndex, onFrameChange, totalDurationSeconds])

  const seekFrame = useCallback((index: number) => {
    const clamped = Math.min(Math.max(0, Math.round(index)), Math.max(0, frameCount - 1))
    onFrameChange(clamped)
    seek(frameStartTimes[clamped] ?? 0)
  }, [frameCount, frameStartTimes, onFrameChange, seek])

  return { positionSeconds, seek, seekFrame }
}

export interface SimulationPlayerOptions {
  frameStartTimes: readonly number[]
  totalDurationSeconds: number
  initialSpeed?: PlaybackSpeed
  initialLoop?: boolean
  /** Changing this key resets playback to frame 0 (e.g. when a different saved run opens). */
  resetKey?: string
}

export function useSimulationPlayer({
  frameStartTimes, totalDurationSeconds, initialSpeed = DEFAULT_PLAYBACK_SPEED, initialLoop = false, resetKey = '',
}: SimulationPlayerOptions) {
  const frameCount = frameStartTimes.length
  const [playing, setPlaying] = useState(false)
  const [frameIndex, setFrameIndex] = useState(0)
  const [speed, setSpeedState] = useState<PlaybackSpeed>(initialSpeed)
  const [loop, setLoopState] = useState(initialLoop)

  useEffect(() => {
    // Reset the local transport when a different saved run is opened.
    // eslint-disable-next-line react/set-state-in-effect
    setPlaying(false)
    setFrameIndex(0)
  }, [resetKey])

  useEffect(() => {
    if (frameCount === 0) {
      // eslint-disable-next-line react/set-state-in-effect
      setFrameIndex(0)
      setPlaying(false)
    } else if (frameIndex >= frameCount) {
      // eslint-disable-next-line react/set-state-in-effect
      setFrameIndex(frameCount - 1)
      setPlaying(false)
    }
  }, [frameCount, frameIndex])

  const onPlayingChange = useCallback((next: boolean) => setPlaying(next), [])
  const onFrameChange = useCallback((next: number) => setFrameIndex(next), [])
  const clock = usePlaybackClock({ frameCount, frameStartTimes, totalDurationSeconds, playing, speed, loop, frameIndex, onPlayingChange, onFrameChange })

  const pause = useCallback(() => setPlaying(false), [])
  const play = useCallback(() => {
    if (frameCount === 0 || totalDurationSeconds <= 0) return
    if (!loop && clock.positionSeconds >= totalDurationSeconds - 0.001) clock.seekFrame(0)
    setPlaying(true)
  }, [clock, frameCount, loop, totalDurationSeconds])
  const toggle = useCallback(() => { if (playing) pause(); else play() }, [pause, play, playing])
  const restart = useCallback(() => { setPlaying(false); setFrameIndex(0); clock.seekFrame(0) }, [clock])
  const selectFrame = useCallback((index: number) => {
    setPlaying(false)
    const clamped = Math.min(Math.max(0, Math.round(index)), Math.max(0, frameCount - 1))
    setFrameIndex(clamped)
    clock.seekFrame(clamped)
  }, [clock, frameCount])
  const nextFrame = useCallback(() => selectFrame(frameIndex + 1), [frameIndex, selectFrame])
  const previousFrame = useCallback(() => selectFrame(frameIndex - 1), [frameIndex, selectFrame])
  const setSpeed = useCallback((next: PlaybackSpeed) => { if (isPlaybackSpeed(next)) setSpeedState(next) }, [])
  const setLoop = useCallback((next: boolean) => setLoopState(next), [])

  return {
    playing, frameIndex, speed, loop, positionSeconds: clock.positionSeconds,
    progress: totalDurationSeconds > 0 ? Math.min(1, clock.positionSeconds / totalDurationSeconds) : 0,
    play, pause, toggle, restart, selectFrame, nextFrame, previousFrame, setSpeed, setLoop,
  }
}

/** Type helper for frame arrays in UI components. */
export type EngineFrame = SimulationFrame
