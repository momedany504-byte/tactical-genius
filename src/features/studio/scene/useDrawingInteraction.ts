import { useEffect, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { DrawingKind, NormalizedPoint, PitchDimensions, TacticalDrawing, TacticalLayer, TacticalLayerKind } from '@/domain'
import { clampToPitch, defaultTacticalLayerStyle, isZoneDrawing } from '@/domain'
import { defaultDrawingStyle, MAX_DRAWING_POINTS, MAX_ZONE_POINTS } from '@/domain/drawing'
import { pointDistance, simplifyPath } from '@/domain/drawingGeometry'
import { useStudioStore } from '@/store'

export interface DrawingInteractionPreview {
  drawing: TacticalDrawing | null
  layer: TacticalLayer | null
}

const EMPTY_PREVIEW: DrawingInteractionPreview = { drawing: null, layer: null }

const isLayerTool = (tool: string): tool is 'press-zone' | 'cover-shadow' => tool === 'press-zone' || tool === 'cover-shadow'

function previewLayer(kind: TacticalLayerKind, points: readonly NormalizedPoint[], extra: Partial<TacticalLayer> = {}): TacticalLayer {
  return {
    id: 'preview',
    kind,
    points: points.map((point) => ({ ...point })),
    style: defaultTacticalLayerStyle(kind),
    label: null,
    createdAt: '',
    ...extra,
  }
}

function previewCoverShadow(anchor: NormalizedPoint, target: NormalizedPoint, dimensions: PitchDimensions): TacticalLayer | null {
  const dx = (target.x - anchor.x) * dimensions.length
  const dy = (target.y - anchor.y) * dimensions.width
  const range = Math.hypot(dx, dy)
  if (range < 0.5) return null
  const directionDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
  return previewLayer('cover_shadow', [anchor], {
    anchor: { ...anchor }, directionDeg, angleDeg: 60, rangeMeters: Math.max(1, Math.min(80, range)),
  })
}

/**
 * Captures drawing/layer gestures before OrbitControls; all committed points
 * are global 0–1 coordinates. Standard drawings commit into `drawings`,
 * Press Zone and Cover Shadow commit into the separate `tacticalLayers` array.
 */
export function useDrawingInteraction(dimensions: PitchDimensions): DrawingInteractionPreview {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const tool = useStudioStore((state) => state.editorTool)
  const format = useStudioStore((state) => state.session.activeFormat)
  const [preview, setPreview] = useState<DrawingInteractionPreview>(EMPTY_PREVIEW)

  useEffect(() => {
    const canvas = gl.domElement
    if (tool === 'select') return
    const layerTool = isLayerTool(tool) ? tool : null
    const drawingKind: DrawingKind | null = layerTool ? null : tool as DrawingKind
    const zone = drawingKind ? isZoneDrawing(drawingKind) : false
    const zoneLike = zone || layerTool === 'press-zone'
    const multi = zoneLike || drawingKind === 'run'
    const raycaster = new Raycaster()
    const plane = new Plane(new Vector3(0, 1, 0), 0)
    const pointer = new Vector2()
    const hit = new Vector3()
    let points: NormalizedPoint[] = []
    let down: NormalizedPoint | null = null
    let pointerId: number | null = null
    const project = (event: PointerEvent): NormalizedPoint | null => {
      const rect = canvas.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      if (!raycaster.ray.intersectPlane(plane, hit)) return null
      return clampToPitch({ x: hit.x / dimensions.length + 0.5, y: hit.z / dimensions.width + 0.5 })
    }
    const show = (hover?: NormalizedPoint) => {
      if (layerTool === 'press-zone') {
        const visible = hover ? [...points, hover] : points
        setPreview(visible.length ? { drawing: null, layer: previewLayer('press_zone', visible) } : EMPTY_PREVIEW)
        return
      }
      if (layerTool === 'cover-shadow') {
        const anchor = down ?? points[0]
        const layer = anchor && hover ? previewCoverShadow(anchor, hover, dimensions) : null
        setPreview(layer ? { drawing: null, layer } : EMPTY_PREVIEW)
        return
      }
      const visible = hover && drawingKind !== 'freehand' ? [...points, hover] : points
      setPreview(visible.length && drawingKind
        ? { drawing: { id: 'preview', kind: drawingKind, points: visible, style: defaultDrawingStyle(drawingKind, null), label: null, team: null, createdAt: '' }, layer: null }
        : EMPTY_PREVIEW)
    }
    const commit = (next: NormalizedPoint[]) => {
      const store = useStudioStore.getState()
      let ok = false
      if (layerTool === 'press-zone') {
        ok = store.addTacticalLayer({ kind: 'press_zone', points: next })
      } else if (layerTool === 'cover-shadow') {
        const anchor = next[0]
        const end = next[next.length - 1]
        if (!anchor || !end) return
        const dx = (end.x - anchor.x) * dimensions.length
        const dy = (end.y - anchor.y) * dimensions.width
        const range = Math.hypot(dx, dy)
        if (range < 1) return
        const directionDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
        ok = store.addTacticalLayer({ kind: 'cover_shadow', points: [anchor], directionDeg, angleDeg: 60, rangeMeters: Math.max(1, Math.min(80, range)) })
      } else if (drawingKind) {
        ok = store.addDrawing({ kind: drawingKind, points: next })
      }
      if (ok) {
        points = []
        setPreview(EMPTY_PREVIEW)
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
      if (drawingKind === 'freehand') { points = [point]; show() }
      else if (drawingKind !== 'note' && !multi && points.length === 0) show(point)
    }
    const onMove = (event: PointerEvent) => {
      if (pointerId !== null && event.pointerId !== pointerId) return
      const point = project(event)
      if (!point) return
      if (drawingKind === 'freehand') {
        if (down && points.length < MAX_DRAWING_POINTS && pointDistance(points.at(-1)!, point) > 0.0015) { points.push(point); show() }
      } else if (points.length) show(point)
      else if (down && !multi && drawingKind !== 'note') {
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
      if (drawingKind === 'note') { useStudioStore.getState().setPendingNote(point); return }
      if (drawingKind === 'freehand') { commit(simplifyPath(points)); return }
      if (multi) {
        if (zoneLike && points.length >= 3 && pointDistance(point, points[0]!) < 0.025) { commit(points); return }
        if (!points.length || pointDistance(point, points.at(-1)!) > 0.003) points.push(point)
        if (points.length >= (zoneLike ? MAX_ZONE_POINTS : MAX_DRAWING_POINTS)) commit(points)
        else show()
      } else if (pointDistance(start, point) > 0.004) commit([points[0] ?? start, point])
      else if (points.length && pointDistance(points[0]!, point) > 0.004) commit([points[0]!, point])
      else { points = [point]; show() }
    }
    const onDoubleClick = (event: MouseEvent) => { if (multi) { event.preventDefault(); event.stopImmediatePropagation(); commit(points) } }
    const cancel = () => { release(); points = []; setPreview(EMPTY_PREVIEW) }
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

  if (tool === 'select') return EMPTY_PREVIEW
  if (tool === 'press-zone') return preview.layer?.kind === 'press_zone' ? preview : EMPTY_PREVIEW
  if (tool === 'cover-shadow') return preview.layer?.kind === 'cover_shadow' ? preview : EMPTY_PREVIEW
  return preview.drawing?.kind === tool ? preview : EMPTY_PREVIEW
}
