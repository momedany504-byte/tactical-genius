import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useThree } from '@react-three/fiber'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { EntityId, NormalizedPoint, PitchDimensions, TeamSide } from '@/domain'
import { worldToLineupPoint } from './playerTokens3d'
import { useStudioStore } from '@/store'

interface UseTokenDragOptions {
  controlsRef: RefObject<OrbitControlsImpl | null>
  dimensions: PitchDimensions
  onMoveSlot: (side: TeamSide, slotId: EntityId, point: NormalizedPoint) => void
}

export interface TokenDragController {
  /** Begins a ground-plane drag for a token; disables orbit controls immediately. */
  startDrag: (side: TeamSide, slotId: EntityId, event: PointerEvent) => void
  /** True while a token drag is active (used to keep hover cursor handling quiet). */
  draggingRef: RefObject<boolean>
}

/**
 * Pointer-driven slot dragging on the pitch plane (y = 0). OrbitControls is
 * disabled synchronously on pointer down through the shared controls ref, slot
 * updates are throttled to one per animation frame, and the final point is
 * flushed on pointer up / cancel. Listeners live on `window`, so pointer moves
 * outside the canvas keep dragging cleanly.
 */
export function useTokenDrag({
  controlsRef,
  dimensions,
  onMoveSlot,
}: UseTokenDragOptions): TokenDragController {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const draggingRef = useRef(false)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupRef.current?.(), [])

  const startDrag = useCallback(
    (side: TeamSide, slotId: EntityId, native: PointerEvent) => {
      cleanupRef.current?.()
      useStudioStore.getState().beginEditGroup()
      const controls = controlsRef.current
      if (controls) controls.enabled = false
      draggingRef.current = true
      const dom = gl.domElement
      try {
        dom.setPointerCapture(native.pointerId)
      } catch {
        // Synthetic events may not support pointer capture; window listeners still work.
      }

      const raycaster = new Raycaster()
      const groundPlane = new Plane(new Vector3(0, 1, 0), 0)
      const pointer = new Vector2()
      const hit = new Vector3()
      let frame = 0
      let pending: NormalizedPoint | null = null

      const pointFromClient = (clientX: number, clientY: number): NormalizedPoint | null => {
        const rect = dom.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) return null
        pointer.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1,
        )
        raycaster.setFromCamera(pointer, camera)
        const intersection = raycaster.ray.intersectPlane(groundPlane, hit)
        if (!intersection) return null
        return worldToLineupPoint({ x: intersection.x, y: 0, z: intersection.z }, side, dimensions)
      }

      const flush = () => {
        frame = 0
        if (!pending) return
        const point = pending
        pending = null
        onMoveSlot(side, slotId, point)
      }

      const handleMove = (event: PointerEvent) => {
        if (event.pointerId !== native.pointerId) return
        const point = pointFromClient(event.clientX, event.clientY)
        if (!point) return
        pending = point
        if (frame === 0) frame = requestAnimationFrame(flush)
      }

      let cancelled = false
      const handleBlur = () => { cancelled = true; finish() }
      const handleKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopImmediatePropagation()
        cancelled = true
        finish()
      }

      const finish = (event?: PointerEvent) => {
        if (event && event.pointerId !== native.pointerId) return
        if (frame !== 0) {
          cancelAnimationFrame(frame)
          frame = 0
        }
        if (event?.type === 'pointercancel') cancelled = true
        if (pending && !cancelled) {
          const point = pending
          pending = null
          onMoveSlot(side, slotId, point)
        }
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', finish)
        window.removeEventListener('pointercancel', finish)
        window.removeEventListener('blur', handleBlur)
        window.removeEventListener('keydown', handleKey, true)
        try {
          dom.releasePointerCapture(native.pointerId)
        } catch {
          // Capture may already have been released by the browser.
        }
        if (cancelled) useStudioStore.getState().cancelEditGroup()
        else useStudioStore.getState().endEditGroup()
        if (controls) controls.enabled = useStudioStore.getState().editorTool === 'select'
        draggingRef.current = false
        cleanupRef.current = null
      }

      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', finish)
      window.addEventListener('pointercancel', finish)
      window.addEventListener('blur', handleBlur)
      window.addEventListener('keydown', handleKey, true)
      cleanupRef.current = () => {
        if (frame !== 0) cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', finish)
        window.removeEventListener('pointercancel', finish)
        window.removeEventListener('blur', handleBlur)
        window.removeEventListener('keydown', handleKey, true)
        useStudioStore.getState().cancelEditGroup()
        if (dom.hasPointerCapture(native.pointerId)) dom.releasePointerCapture(native.pointerId)
        if (controls) controls.enabled = useStudioStore.getState().editorTool === 'select'
        draggingRef.current = false
      }
    },
    [camera, controlsRef, dimensions, gl, onMoveSlot],
  )

  return { startDrag, draggingRef }
}
