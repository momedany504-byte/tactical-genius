import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Shape, ShapeGeometry, Vector3 } from 'three'
import type { PitchDimensions, TacticalDrawing } from '@/domain'
import { isZoneDrawing } from '@/domain'
import { arrowHead } from '@/domain/drawingGeometry'

/** Ribbon segments, dashes and arrowheads in physical pitch metres. */
export function drawingStrokeGeometry(drawing: TacticalDrawing, dimensions: PitchDimensions, hitWidth?: number): BufferGeometry {
  let points = drawing.points.map((p) => ({ x: (p.x - 0.5) * dimensions.length, y: (p.y - 0.5) * dimensions.width }))
  if (drawing.kind === 'run' && points.length > 2) {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(p.x, 0, p.y)), false, 'centripetal')
    points = curve.getPoints(Math.min(256, points.length * 12)).map((p) => ({ x: p.x, y: p.z }))
  }
  const vertices: number[] = []
  const halfWidth = (hitWidth ?? drawing.style.lineWidthMeters) / 2
  const path = isZoneDrawing(drawing.kind) && points.length > 2 ? [...points, points[0]!] : points
  let travelled = 0
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!
    const b = path[i]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length < 1e-8) continue
    const dx = (b.x - a.x) / length
    const dy = (b.y - a.y) / length
    const dashed = drawing.style.dashed && !hitWidth
    let offset = 0
    while (offset < length) {
      const phase = (travelled + offset) % 1.6
      const step = dashed ? Math.min(length - offset, (phase < 1 ? 1 : 1.6) - phase + 1e-8) : length
      if (!dashed || phase < 1) {
        const start = { x: a.x + dx * offset, y: a.y + dy * offset }
        const end = { x: a.x + dx * (offset + step), y: a.y + dy * (offset + step) }
        const corners = [
          [start.x - dy * halfWidth, start.y + dx * halfWidth],
          [start.x + dy * halfWidth, start.y - dx * halfWidth],
          [end.x + dy * halfWidth, end.y - dx * halfWidth],
          [end.x - dy * halfWidth, end.y + dx * halfWidth],
        ]
        for (const index of [0, 1, 2, 0, 2, 3]) vertices.push(corners[index]![0]!, 0.12, corners[index]![1]!)
      }
      offset += Math.max(step, 1e-7)
    }
    travelled += length
  }
  if ((drawing.kind === 'pass' || drawing.kind === 'movement' || drawing.kind === 'run') && points.length >= 2) {
    const arrow = arrowHead(points.at(-2)!, points.at(-1)!, Math.max(1.1, halfWidth * 7))
    for (const point of arrow) vertices.push(point.x, 0.13, point.y)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function drawingFillGeometry(drawing: TacticalDrawing, dimensions: PitchDimensions): ShapeGeometry | null {
  if (!isZoneDrawing(drawing.kind) || drawing.points.length < 3) return null
  const shape = new Shape()
  drawing.points.forEach((point, index) => {
    const x = (point.x - 0.5) * dimensions.length
    const y = (point.y - 0.5) * dimensions.width
    if (index === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  const geometry = new ShapeGeometry(shape)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, 0.09, 0)
  return geometry
}
