import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PlaybackSpeed } from '@/config/studio'
import {
  applyPoseToWorkspace,
  compileSimulationTimeline,
  resolvedWorkspaceBall,
  sampleCompiledTimeline,
  timelineDurationSeconds,
} from '@/domain'
import type { CompiledSimulationTimeline, SessionWorkspace, SimulationKeyframe } from '@/domain'
import { useStudioStore } from '@/store'
import { applyLivePose, createLiveSimulationState } from './liveSimulation'
import type { LiveSimulationRef, LiveSimulationState } from './liveSimulation'

/** How often (ms) timeline HUD subscribers are notified while the playhead is running. */
const UI_TIME_NOTIFY_INTERVAL_MS = 80

function clampIndex(index: number, length: number): number {
  return Math.min(Math.max(0, Math.round(index)), Math.max(0, length - 1))
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * Connects Simulation Mode keyframes to a ref-driven requestAnimationFrame
 * playback loop. Every tick samples the compiled timeline into a mutable
 * `liveRef` that Three.js layers consume inside `useFrame`, so playback never
 * re-renders React per frame. React state only advances on seeks, frame
 * boundaries and play/pause transitions (keeping the timeline bar and the
 * inspector's paused workspace snapshot in sync).
 */
export function useStudioSimulation(workspace: SessionWorkspace) {
  const simulationMode = useStudioStore((state) => state.simulationMode)
  const simulationPlaying = useStudioStore((state) => state.simulationPlaying)
  const simulationFrameIndex = useStudioStore((state) => state.simulationFrameIndex)
  const simulationSpeed = useStudioStore((state) => state.simulationSpeed)
  const simulationLoop = useStudioStore((state) => state.simulationLoop)
  const frames = useMemo<readonly SimulationKeyframe[]>(() => workspace.simulation?.frames ?? [], [workspace.simulation])
  const totalDurationSeconds = useMemo(() => timelineDurationSeconds(frames), [frames])
  const compiled = useMemo<CompiledSimulationTimeline | null>(
    () => (simulationMode && frames.length ? compileSimulationTimeline(frames, workspace, workspace.pitch.dimensions) : null),
    [simulationMode, frames, workspace],
  )

  /** Shared mutable frame consumed by Three.js scene layers. */
  const liveRef = useRef<LiveSimulationState>(createLiveSimulationState())
  const compiledRef = useRef<CompiledSimulationTimeline | null>(compiled)
  const timeRef = useRef(0)
  const notifiedTimeRef = useRef(0)
  const lastTickRef = useRef<number | null>(null)
  const lastNotifyRef = useRef(0)
  const listenersRef = useRef(new Set<() => void>())
  const previousFrameIndexRef = useRef(simulationFrameIndex)
  const frameChangeFromPlaybackRef = useRef(false)

  /** React-visible playhead time: updated on seek, pause, end of play and frame boundaries. */
  const [uiTime, setUiTime] = useState(0)

  const playing = simulationMode && simulationPlaying && frames.length > 0

  const notifyListeners = useCallback((time: number) => {
    notifiedTimeRef.current = time
    lastNotifyRef.current = nowMs()
    for (const listener of listenersRef.current) listener()
  }, [])

  const publishPose = useCallback((target: CompiledSimulationTimeline | null, time: number) => {
    const sample = target ? sampleCompiledTimeline(target, time) : null
    applyLivePose(liveRef.current, target !== null, sample?.pose ?? null, target?.dimensions ?? null)
    return sample
  }, [])

  /** Notifies timeline HUD subscribers, throttled while playing and immediate on seeks/frame changes. */
  const emitTime = useCallback((time: number, force: boolean) => {
    if (!force && nowMs() - lastNotifyRef.current < UI_TIME_NOTIFY_INTERVAL_MS) return
    notifyListeners(time)
  }, [notifyListeners])

  // Keep the compiled timeline ref current synchronously during render so the
  // rAF loop never samples a stale snapshot after an edit.
  useLayoutEffect(() => {
    compiledRef.current = compiled
  }, [compiled])

  useLayoutEffect(() => {
    const frameChanged = previousFrameIndexRef.current !== simulationFrameIndex
    previousFrameIndexRef.current = simulationFrameIndex
    const fromPlayback = frameChangeFromPlaybackRef.current
    frameChangeFromPlaybackRef.current = false

    if (!compiled) {
      // Leaving Simulation Mode (or the last keyframe was removed): scene falls back to workspace props.
      applyLivePose(liveRef.current, false, null, null)
      timeRef.current = 0
      if (notifiedTimeRef.current !== 0) notifyListeners(0)
      // eslint-disable-next-line react/set-state-in-effect -- reset the paused HUD when simulation data is removed
      if (uiTime !== 0) setUiTime(0)
      return
    }

    let nextTime = timeRef.current
    if (!playing && frameChanged && !fromPlayback) {
      // An external frame selection (store action, shortcut) snaps the playhead to that keyframe's start.
      nextTime = compiled.times[clampIndex(simulationFrameIndex, compiled.frames.length)] ?? 0
    } else {
      nextTime = Math.min(Math.max(0, nextTime), Math.max(0, compiled.totalDurationSeconds))
    }
    timeRef.current = nextTime
    publishPose(compiled, nextTime)
    if (nextTime !== notifiedTimeRef.current) notifyListeners(nextTime)
    if (nextTime !== uiTime && (frameChanged || !playing)) setUiTime(nextTime)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uiTime is intentionally read only to avoid redundant state updates
  }, [compiled, simulationFrameIndex, playing, publishPose, notifyListeners])

  // Ref-driven playback loop: samples the compiled timeline every animation frame.
  useEffect(() => {
    if (!playing) {
      lastTickRef.current = null
      return
    }
    let raf = 0
    const tick = (now: number) => {
      const target = compiledRef.current
      if (!target) return
      const previous = lastTickRef.current
      lastTickRef.current = now
      const delta = previous === null ? 0 : Math.min(0.25, Math.max(0, (now - previous) / 1000))
      const store = useStudioStore.getState()
      const speed = Math.max(0.1, store.simulationSpeed)
      let next = timeRef.current + delta * speed

      if (next >= target.totalDurationSeconds) {
        if (store.simulationLoop && target.totalDurationSeconds > 0) {
          next %= target.totalDurationSeconds
        } else {
          next = target.totalDurationSeconds
          timeRef.current = next
          publishPose(target, next)
          notifyListeners(next)
          setUiTime(next)
          const lastIndex = Math.max(0, target.frames.length - 1)
          if (lastIndex !== store.simulationFrameIndex) {
            frameChangeFromPlaybackRef.current = true
            store.advanceSimulationFrame(lastIndex)
          }
          store.setSimulationPlaying(false)
          return
        }
      }

      timeRef.current = next
      const sample = publishPose(target, next)
      emitTime(next, false)
      const index = sample?.frameIndex ?? 0
      if (index !== store.simulationFrameIndex) {
        // Crossing a keyframe boundary: commit one React update so the timeline bar and inspector follow.
        frameChangeFromPlaybackRef.current = true
        store.advanceSimulationFrame(index)
        setUiTime(next)
      }
      raf = requestAnimationFrame(tick)
    }
    lastTickRef.current = null
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, emitTime, notifyListeners, publishPose])

  const getTime = useCallback(() => notifiedTimeRef.current, [])
  const subscribeTime = useCallback((listener: () => void) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  // Paused workspace snapshot (also used by the inspector and as the scene
  // fallback the moment Simulation Mode is left). Only recomputed when the
  // committed UI time, timeline or workspace changes — never per playback frame.
  const poseForUi = useMemo(
    () => (compiled ? sampleCompiledTimeline(compiled, uiTime) : null),
    [compiled, uiTime],
  )
  const displayWorkspace = useMemo(() => {
    if (!compiled || !poseForUi) {
      const ball = resolvedWorkspaceBall(workspace)
      return { ...workspace, ball }
    }
    return applyPoseToWorkspace(workspace, poseForUi.pose)
  }, [compiled, poseForUi, workspace])

  const activeFrame = frames[clampIndex(simulationFrameIndex, frames.length)] ?? null

  const seekToTime = useCallback((seconds: number) => {
    const target = compiledRef.current
    if (!target) return
    const store = useStudioStore.getState()
    if (store.simulationPlaying) store.setSimulationPlaying(false)
    const clamped = Math.min(Math.max(0, seconds), Math.max(0, target.totalDurationSeconds))
    timeRef.current = clamped
    const sample = publishPose(target, clamped)
    notifyListeners(clamped)
    setUiTime(clamped)
    const index = sample?.frameIndex ?? 0
    if (index !== store.simulationFrameIndex) {
      frameChangeFromPlaybackRef.current = true
      store.advanceSimulationFrame(index)
    }
  }, [notifyListeners, publishPose])

  const seekFrame = useCallback((index: number) => {
    const target = compiledRef.current
    const store = useStudioStore.getState()
    const clamped = clampIndex(index, (target?.frames.length ?? frames.length))
    const start = target?.times[clamped] ?? 0
    timeRef.current = start
    publishPose(target, start)
    notifyListeners(start)
    setUiTime(start)
    if (clamped !== store.simulationFrameIndex) {
      // Frame selection via the store pauses playback and updates the active keyframe.
      frameChangeFromPlaybackRef.current = true
      store.setSimulationFrameIndex(clamped)
    } else if (store.simulationPlaying) {
      store.setSimulationPlaying(false)
    }
  }, [frames.length, notifyListeners, publishPose])

  const selectFrame = seekFrame

  const togglePlay = useCallback(() => {
    const store = useStudioStore.getState()
    const target = compiledRef.current
    if (!target || !target.frames.length) return
    if (store.simulationPlaying) {
      store.setSimulationPlaying(false)
      // Freeze the timeline HUD and paused workspace snapshot at the exact pause time.
      const paused = timeRef.current
      notifyListeners(paused)
      setUiTime(paused)
      const index = sampleCompiledTimeline(target, paused)?.frameIndex ?? store.simulationFrameIndex
      if (index !== store.simulationFrameIndex) {
        frameChangeFromPlaybackRef.current = true
        store.advanceSimulationFrame(index)
      }
      return
    }
    if (!store.simulationLoop && timeRef.current >= target.totalDurationSeconds - 0.001) {
      // Replay from the start when the playhead already reached the end.
      timeRef.current = 0
      publishPose(target, 0)
      notifyListeners(0)
      setUiTime(0)
      if (store.simulationFrameIndex !== 0) {
        frameChangeFromPlaybackRef.current = true
        store.advanceSimulationFrame(0)
      }
    }
    lastTickRef.current = null
    store.setSimulationPlaying(true)
  }, [notifyListeners, publishPose])

  const restart = useCallback(() => {
    const target = compiledRef.current
    const store = useStudioStore.getState()
    if (store.simulationPlaying) store.setSimulationPlaying(false)
    timeRef.current = 0
    publishPose(target, 0)
    notifyListeners(0)
    setUiTime(0)
    if (store.simulationFrameIndex !== 0) {
      frameChangeFromPlaybackRef.current = true
      store.advanceSimulationFrame(0)
    }
  }, [notifyListeners, publishPose])

  const setSpeed = useCallback((speed: PlaybackSpeed) => useStudioStore.getState().setSimulationSpeed(speed), [])
  const setLoop = useCallback((loop: boolean) => useStudioStore.getState().setSimulationLoop(loop), [])
  const editing = simulationMode && !simulationPlaying && frames.length > 0

  return {
    simulationMode, frames, frameIndex: simulationFrameIndex, activeFrame,
    positionSeconds: uiTime, totalDurationSeconds,
    playing, speed: simulationSpeed, loop: simulationLoop,
    displayWorkspace, hiddenDrawingIds: poseForUi?.pose.hiddenDrawings ?? [],
    locked: playing, editing,
    liveRef: liveRef as LiveSimulationRef,
    subscribeTime, getTime,
    selectFrame, seekFrame, seekToTime, togglePlay, restart, setSpeed, setLoop,
  }
}
