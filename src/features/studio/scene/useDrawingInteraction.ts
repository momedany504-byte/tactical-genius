import { useEffect, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { NormalizedPoint, PitchDimensions, TacticalDrawing } from '@/domain'
import { clampToPitch, isZoneDrawing } from '@/domain'
import { defaultDrawingStyle, MAX_DRAWING_POINTS, MAX_ZONE_POINTS } from '@/domain/drawing'
import { pointDistance, simplifyPath } from '@/domain/drawingGeometry'
import { useStudioStore } from '@/store'

/** Captures drawing gestures before OrbitControls; all committed points are global 0–1. */
export function useDrawingInteraction(dimensions: PitchDimensions): TacticalDrawing | null {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const tool = useStudioStore((state) => state.editorTool)
  const format = useStudioStore((state) => state.session.activeFormat)
  const [preview, setPreview] = useState<TacticalDrawing | null>(null)

  useEffect(() => {
    const canvas = gl.domElement
    if (tool === 'select') return
    const raycaster = new Raycaster()
    const plane = new Plane(new Vector3(0, 1, 0), 0)
    const pointer = new Vector2()
    const hit = new Vector3()
    let points: NormalizedPoint[] = []
    let down: NormalizedPoint | null = null
    let pointerId: number | null = null
    const zone = isZoneDrawing(tool)
    const multi = zone || tool === 'run'
    const project = (event: PointerEvent): NormalizedPoint | null => {
      const rect = canvas.getBoundingClientRect()
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      if (!raycaster.ray.intersectPlane(plane, hit)) return null
      return clampToPitch({ x: hit.x / dimensions.length + 0.5, y: hit.z / dimensions.width + 0.5 })
    }
    const show = (hover?: NormalizedPoint) => {
      const visible = hover && tool !== 'freehand' ? [...points, hover] : points
      setPreview(visible.length ? { id: 'preview', kind: tool, points: visible, style: defaultDrawingStyle(tool, null), label: null, team: null, createdAt: '' } : null)
    }
    const commit = (next: NormalizedPoint[]) => {
      if (useStudioStore.getState().addDrawing({ kind: tool, points: next })) {
        points = []
        setPreview(null)
      }
    }
    const release = () => {
      if (pointerId !== null && canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId)
      down = null
      pointerId = null
    }
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || pointerId !== null) return
      event.preventDefault()
      event.stopImmediatePropagation()
      const point = project(event)
      if (!point) return
      down = point
      pointerId = event.pointerId
      canvas.setPointerCapture(event.pointerId)
      if (tool === 'freehand') { points = [point]; show() }
      else if (tool !== 'note' && !multi && points.length === 0) show(point)
    }
    const onMove = (event: PointerEvent) => {
      if (pointerId !== null && event.pointerId !== pointerId) return
      const point = project(event)
      if (!point) return
      if (tool === 'freehand') {
        if (down && points.length < MAX_DRAWING_POINTS && pointDistance(points.at(-1)!, point) > 0.0015) { points.push(point); show() }
      } else if (points.length) show(point)
      else if (down && !multi && tool !== 'note') {
        points = [down]
        show(point)
      }
    }
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId || !down) return
      event.preventDefault()
      event.stopImmediatePropagation()
      const point = project(event)
      const start = down
      release()
      if (!point) return
      if (tool === 'note') { useStudioStore.getState().setPendingNote(point); return }
      if (tool === 'freehand') { commit(simplifyPath(points)); return }
      if (multi) {
        if (zone && points.length >= 3 && pointDistance(point, points[0]!) < 0.025) { commit(points); return }
        if (!points.length || pointDistance(point, points.at(-1)!) > 0.003) points.push(point)
        if (points.length >= (zone ? MAX_ZONE_POINTS : MAX_DRAWING_POINTS)) commit(points)
        else show()
      } else if (pointDistance(start, point) > 0.004) commit([points[0] ?? start, point])
      else if (points.length && pointDistance(points[0]!, point) > 0.004) commit([points[0]!, point])
      else { points = [point]; show() }
    }
    const onDoubleClick = (event: MouseEvent) => { if (multi) { event.preventDefault(); event.stopImmediatePropagation(); commit(points) } }
    const cancel = () => { release(); points = []; setPreview(null) }
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]')) return
      if (event.key === 'Enter' && multi) { event.preventDefault(); commit(points) }
      if (event.key === 'Escape') cancel()
    }
    canvas.style.setProperty('cursor', 'crosshair')
    canvas.addEventListener('pointerdown', onDown, true)
    canvas.addEventListener('pointermove', onMove, true)
    canvas.addEventListener('pointerup', onUp, true)
    canvas.addEventListener('pointercancel', cancel)
    canvas.addEventListener('dblclick', onDoubleClick, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', cancel)
    return () => {
      release()
      canvas.style.removeProperty('cursor')
      canvas.removeEventListener('pointerdown', onDown, true)
      canvas.removeEventListener('pointermove', onMove, true)
      canvas.removeEventListener('pointerup', onUp, true)
      canvas.removeEventListener('pointercancel', cancel)
      canvas.removeEventListener('dblclick', onDoubleClick, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', cancel)
    }
  }, [tool, format, dimensions, camera, gl])
  // A tool/format change immediately hides the old preview, without effect-driven state updates.
  return tool === 'select' || preview?.kind !== tool ? null : preview
}
