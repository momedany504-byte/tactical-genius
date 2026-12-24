import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useThree } from '@react-three/fiber'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { clampToPitch } from '@/domain'
import type { NormalizedPoint, PitchDimensions } from '@/domain'
import { useStudioStore } from '@/store'

interface UseBallDragOptions {
  controlsRef: RefObject<OrbitControlsImpl | null>
  dimensions: PitchDimensions
}

/** Ground-plane dragging for the editable football; one gesture is one undoable history group. */
export function useBallDrag({ controlsRef, dimensions }: UseBallDragOptions) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupRef.current?.(), [])

  const startDrag = useCallback((native: PointerEvent) => {
    cleanupRef.current?.()
    // A new pointer gesture always starts with a clean suppression/anchor state.
    useStudioStore.getState().clearBallSnapTarget()
    useStudioStore.getState().beginEditGroup()
    const controls = controlsRef.current
    if (controls) controls.enabled = false
    const dom = gl.domElement
    try { dom.setPointerCapture(native.pointerId) } catch { /* Synthetic pointers may not support capture. */ }

    const raycaster = new Raycaster()
    const groundPlane = new Plane(new Vector3(0, 1, 0), 0)
    const pointer = new Vector2()
    const hit = new Vector3()
    let frame = 0
    let pending: NormalizedPoint | null = null
    let lastPoint: NormalizedPoint | null = null

    const pointFromClient = (clientX: number, clientY: number): NormalizedPoint | null => {
      const rect = dom.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const intersection = raycaster.ray.intersectPlane(groundPlane, hit)
      if (!intersection) return null
      return clampToPitch({ x: intersection.x / dimensions.length + 0.5, y: intersection.z / dimensions.width + 0.5 })
    }

    const flush = () => {
      frame = 0
      if (!pending) return
      const point = pending
      pending = null
      useStudioStore.getState().setBallPosition(point)
    }

    const handleMove = (event: PointerEvent) => {
      if (event.pointerId !== native.pointerId) return
      const point = pointFromClient(event.clientX, event.clientY)
      if (!point) return
      lastPoint = point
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
      if (pending) {
        const point = pending
        pending = null
        if (!cancelled) useStudioStore.getState().setBallPosition(point)
      }
      if (!cancelled && lastPoint) useStudioStore.getState().releaseBallSnap(lastPoint)
      else useStudioStore.getState().clearBallSnapTarget()
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', handleBlur)
      window.removeEventListener('keydown', handleKey, true)
      try { dom.releasePointerCapture(native.pointerId) } catch { /* Capture may already be released. */ }
      if (cancelled) useStudioStore.getState().cancelEditGroup()
      else useStudioStore.getState().endEditGroup()
      if (controls) controls.enabled = useStudioStore.getState().editorTool === 'select'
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
      useStudioStore.getState().clearBallSnapTarget()
      try { if (dom.hasPointerCapture(native.pointerId)) dom.releasePointerCapture(native.pointerId) } catch { /* ignore */ }
      if (controls) controls.enabled = useStudioStore.getState().editorTool === 'select'
    }
  }, [camera, controlsRef, dimensions, gl])

  return { startDrag }
}
