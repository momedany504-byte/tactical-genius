import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPresetId } from '@/config/studio'
import type { PitchDimensions } from '@/domain'
import { useStudioStore } from '@/store'
import { computeCameraPose } from './cameraPoses'
import type { CameraTelemetry } from './sceneTelemetry'

const POSE_ANIMATION_MS = 650
const REPORT_INTERVAL_MS = 45
const MIN_POLAR_ANGLE = 0.05
const MAX_POLAR_ANGLE = Math.PI / 2 - 0.05

interface PoseAnimation {
  fromPosition: Vector3
  fromTarget: Vector3
  toPosition: Vector3
  toTarget: Vector3
  start: number
  duration: number
}

interface CameraRigProps {
  preset: CameraPresetId
  /** Incremented by the store to request a refit even when the preset is unchanged. */
  resetNonce: number
  dimensions: PitchDimensions
  runOff: number
  goalHeight: number
  /** Shared with the player tokens so token drags can pause orbit controls. */
  controlsRef: RefObject<OrbitControlsImpl | null>
  onCameraChange?: (telemetry: CameraTelemetry) => void
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Perspective camera controller: constrained OrbitControls (rotate, zoom, pan,
 * touch) plus smooth ease-out animation between the Broadcast, Tactical, Low
 * touchline, End-to-end and half-pitch presets. Half-pitch views follow the
 * active team's attacking direction. User interaction cancels any running
 * animation; container resizes refit the framing while the view is untouched.
 */
export function CameraRig({
  preset,
  resetNonce,
  dimensions,
  runOff,
  goalHeight,
  controlsRef,
  onCameraChange,
}: CameraRigProps) {
  const camera = useThree((state) => state.camera)
  const drawing = useStudioStore((state) => state.editorTool !== 'select')
  const activeTeamSide = useStudioStore((state) => state.activeTeamSide)
  const attackingDirection: 1 | -1 = activeTeamSide === 'away' ? -1 : 1
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height))

  const animationRef = useRef<PoseAnimation | null>(null)
  const touchedRef = useRef(false)
  const appliedRef = useRef(false)
  const lastReportRef = useRef(0)
  const lastAspectRef = useRef(aspect)

  const latest = useRef({ preset, dimensions, runOff, goalHeight, aspect, attackingDirection, onCameraChange })
  useEffect(() => {
    latest.current = { preset, dimensions, runOff, goalHeight, aspect, attackingDirection, onCameraChange }
  }, [preset, dimensions, runOff, goalHeight, aspect, attackingDirection, onCameraChange])

  const report = (force: boolean) => {
    const controls = controlsRef.current
    if (!controls) return
    const now = performance.now()
    if (!force && now - lastReportRef.current < REPORT_INTERVAL_MS) return
    lastReportRef.current = now
    const { preset: currentPreset, onCameraChange: callback } = latest.current
    callback?.({
      preset: currentPreset,
      state: touchedRef.current ? 'custom' : 'preset',
      position: [
        Number(camera.position.x.toFixed(2)),
        Number(camera.position.y.toFixed(2)),
        Number(camera.position.z.toFixed(2)),
      ],
    })
  }

  const applyPose = (animate: boolean) => {
    const controls = controlsRef.current
    if (!controls) return
    const current = latest.current
    const pose = computeCameraPose(current.preset, current.dimensions, current.runOff, current.aspect, {
      height: current.goalHeight,
      attackingDirection: current.attackingDirection,
    })
    const toPosition = new Vector3(pose.position[0], pose.position[1], pose.position[2])
    const toTarget = new Vector3(pose.target[0], pose.target[1], pose.target[2])
    const reach = toPosition.distanceTo(toTarget)
    controls.minDistance = reach * 0.24
    controls.maxDistance = reach * 3.4
    touchedRef.current = false
    appliedRef.current = true

    if (animate && !prefersReducedMotion()) {
      animationRef.current = {
        fromPosition: camera.position.clone(),
        fromTarget: controls.target.clone(),
        toPosition,
        toTarget,
        start: performance.now(),
        duration: POSE_ANIMATION_MS,
      }
      return
    }

    animationRef.current = null
    camera.position.copy(toPosition)
    controls.target.copy(toTarget)
    controls.update()
    report(true)
  }

  // Refit whenever the preset, reset request, format dimensions or runoff change.
  useEffect(() => {
    if (!controlsRef.current) return
    applyPose(appliedRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pose inputs are listed individually
  }, [preset, resetNonce, dimensions.length, dimensions.width, runOff, goalHeight, attackingDirection])

  // Keep the pitch framed when the viewport aspect changes, unless the user has moved the camera.
  useEffect(() => {
    if (lastAspectRef.current === aspect) return
    lastAspectRef.current = aspect
    if (!appliedRef.current || touchedRef.current) return
    applyPose(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only aspect changes trigger a resize refit
  }, [aspect])

  useFrame(() => {
    const animation = animationRef.current
    const controls = controlsRef.current
    if (!animation || !controls) return
    const progress = Math.min(1, (performance.now() - animation.start) / animation.duration)
    const eased = 1 - Math.pow(1 - progress, 3)
    camera.position.lerpVectors(animation.fromPosition, animation.toPosition, eased)
    controls.target.lerpVectors(animation.fromTarget, animation.toTarget, eased)
    controls.update()
    if (progress >= 1) {
      animationRef.current = null
      camera.position.copy(animation.toPosition)
      controls.target.copy(animation.toTarget)
      controls.update()
      report(true)
    }
  })

  const handleStart = () => {
    animationRef.current = null
    touchedRef.current = true
  }

  const handleChange = () => {
    // Programmatic animation frames report once at the end; user moves report live.
    if (animationRef.current) return
    report(false)
  }

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={!drawing}
      makeDefault
      enableDamping
      dampingFactor={0.09}
      rotateSpeed={0.65}
      zoomSpeed={0.85}
      panSpeed={0.8}
      minPolarAngle={MIN_POLAR_ANGLE}
      maxPolarAngle={MAX_POLAR_ANGLE}
      onStart={handleStart}
      onChange={handleChange}
    />
  )
}
