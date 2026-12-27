import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useThree } from '@react-three/fiber'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { clampToPitch } from '@/domain'
import type { EntityId, NormalizedPoint, PitchDimensions } from '@/domain'
import { useStudioStore } from '@/store'

interface UseEquipmentDragOptions {
  controlsRef: RefObject<OrbitControlsImpl | null>
  dimensions: PitchDimensions
  /** Optional override used by Simulation Mode keyframe editing. */
  onMove?: (equipmentId: EntityId, point: NormalizedPoint) => void
}

export interface EquipmentDragController {
  startDrag: (equipmentId: EntityId, event: PointerEvent) => void
  draggingRef: RefObject<boolean>
}

/**
 * Ground-plane dragging for placed training equipment. Mirrors the player
 * token drag contract: orbit controls pause immediately, moves are throttled
 * to animation frames and each gesture is one undoable history group.
 */
export function useEquipmentDrag({ controlsRef, dimensions, onMove }: UseEquipmentDragOptions): EquipmentDragController {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const move = useCallback((id: EntityId, point: NormalizedPoint) => {
    if (onMove) onMove(id, point)
    else useStudioStore.getState().moveEquipment(id, point)
  }, [onMove])
  const draggingRef = useRef(false)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupRef.current?.(), [])

  const startDrag = useCallback((equipmentId: EntityId, native: PointerEvent) => {
    cleanupRef.current?.()
    const store = useStudioStore.getState()
    store.clearEquipmentSnapTarget()
    store.beginEditGroup()
    store.selectEquipment(equipmentId)
    const controls = controlsRef.current
    if (controls) controls.enabled = false
    draggingRef.current = true
    const dom = gl.domElement
    try {
      dom.setPointerCapture(native.pointerId)
    } catch {
      // Synthetic or coarse pointers may not support capture; window listeners still work.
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
      pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const intersection = raycaster.ray.intersectPlane(groundPlane, hit)
      if (!intersection) return null
      return clampToPitch({ x: hit.x / dimensions.length + 0.5, y: hit.z / dimensions.width + 0.5 })
    }

    const flush = () => {
      frame = 0
      if (!pending) return
      const point = pending
      pending = null
      move(equipmentId, point)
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
        move(equipmentId, point)
      }
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', handleBlur)
      window.removeEventListener('keydown', handleKey, true)
      try { dom.releasePointerCapture(native.pointerId) } catch { /* Capture may already be released. */ }
      if (cancelled) useStudioStore.getState().cancelEditGroup()
      else useStudioStore.getState().endEditGroup()
      useStudioStore.getState().clearEquipmentSnapTarget()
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
      useStudioStore.getState().clearEquipmentSnapTarget()
      try { if (dom.hasPointerCapture(native.pointerId)) dom.releasePointerCapture(native.pointerId) } catch { /* ignore */ }
      if (controls) controls.enabled = useStudioStore.getState().editorTool === 'select'
      draggingRef.current = false
    }
  }, [camera, controlsRef, dimensions, gl, move])

  return { startDrag, draggingRef }
}
