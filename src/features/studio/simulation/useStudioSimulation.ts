import { useCallback, useMemo } from 'react'
import type { PlaybackSpeed } from '@/config/studio'
import { applyPoseToWorkspace, frameStartTimes, poseAtTimelineTime, resolvedWorkspaceBall, timelineDurationSeconds } from '@/domain'
import type { SessionWorkspace, SimulationKeyframe } from '@/domain'
import { useStudioStore } from '@/store'
import { usePlaybackClock } from '@/features/simulator/playback'

/**
 * Connects Simulation Mode keyframes to the shared playback clock and derives
 * the interpolated board shown in the 3D scene. Editing actions stay in the
 * store and route to the active keyframe only while paused.
 */
export function useStudioSimulation(workspace: SessionWorkspace) {
  const simulationMode = useStudioStore((state) => state.simulationMode)
  const simulationPlaying = useStudioStore((state) => state.simulationPlaying)
  const simulationFrameIndex = useStudioStore((state) => state.simulationFrameIndex)
  const simulationSpeed = useStudioStore((state) => state.simulationSpeed)
  const simulationLoop = useStudioStore((state) => state.simulationLoop)
  const frames = useMemo<readonly SimulationKeyframe[]>(() => workspace.simulation?.frames ?? [], [workspace.simulation])
  const times = useMemo(() => frameStartTimes(frames), [frames])
  const totalDurationSeconds = useMemo(() => timelineDurationSeconds(frames), [frames])
  const onPlayingChange = useCallback((next: boolean) => useStudioStore.getState().setSimulationPlaying(next), [])
  const onFrameChange = useCallback((next: number) => useStudioStore.getState().advanceSimulationFrame(next), [])
  const playing = simulationMode && simulationPlaying
  const clock = usePlaybackClock({
    frameCount: frames.length,
    frameStartTimes: times,
    totalDurationSeconds,
    playing,
    speed: simulationSpeed,
    loop: simulationLoop,
    frameIndex: simulationFrameIndex,
    onPlayingChange,
    onFrameChange,
  })

  const pose = useMemo(() => {
    if (!simulationMode || !frames.length) return null
    return poseAtTimelineTime(frames, clock.positionSeconds, workspace, workspace.pitch.dimensions)
  }, [simulationMode, frames, clock.positionSeconds, workspace])

  const displayWorkspace = useMemo(() => {
    if (!simulationMode || !frames.length) {
      const ball = resolvedWorkspaceBall(workspace)
      return { ...workspace, ball }
    }
    const atTime = poseAtTimelineTime(frames, clock.positionSeconds, workspace, workspace.pitch.dimensions)
    return atTime ? applyPoseToWorkspace(workspace, atTime.pose) : workspace
  }, [simulationMode, frames, workspace, clock.positionSeconds])

  const activeFrame = frames[Math.min(Math.max(0, simulationFrameIndex), Math.max(0, frames.length - 1))] ?? null

  const selectFrame = useCallback((index: number) => {
    useStudioStore.getState().setSimulationFrameIndex(index)
    clock.seekFrame(index)
  }, [clock])
  const seekToTime = useCallback((seconds: number) => {
    useStudioStore.getState().setSimulationPlaying(false)
    clock.seek(seconds)
  }, [clock])
  const seekFrame = useCallback((index: number) => {
    useStudioStore.getState().setSimulationFrameIndex(index)
    clock.seekFrame(index)
  }, [clock])
  const togglePlay = useCallback(() => {
    const store = useStudioStore.getState()
    if (!frames.length) return
    if (store.simulationPlaying) {
      store.setSimulationPlaying(false)
      return
    }
    if (!store.simulationLoop && clock.positionSeconds >= totalDurationSeconds - 0.001) {
      store.setSimulationFrameIndex(0)
      clock.seekFrame(0)
    }
    store.setSimulationPlaying(true)
  }, [clock, frames.length, totalDurationSeconds])
  const restart = useCallback(() => {
    const store = useStudioStore.getState()
    store.setSimulationPlaying(false)
    store.setSimulationFrameIndex(0)
    clock.seekFrame(0)
  }, [clock])
  const setSpeed = useCallback((speed: PlaybackSpeed) => useStudioStore.getState().setSimulationSpeed(speed), [])
  const setLoop = useCallback((loop: boolean) => useStudioStore.getState().setSimulationLoop(loop), [])
  const editing = simulationMode && !simulationPlaying && frames.length > 0

  return {
    simulationMode, frames, frameIndex: simulationFrameIndex, activeFrame,
    positionSeconds: clock.positionSeconds, totalDurationSeconds,
    playing, speed: simulationSpeed, loop: simulationLoop,
    displayWorkspace, hiddenDrawingIds: pose?.pose.hiddenDrawings ?? [],
    locked: playing, editing,
    selectFrame, seekFrame, seekToTime, togglePlay, restart, setSpeed, setLoop,
  }
}
