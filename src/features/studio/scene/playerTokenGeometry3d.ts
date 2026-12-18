import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Vertex-coloured Three.js geometry builders for the player tokens. Every
 * figure (base disc, shorts, shirt, shoulders, head) is merged into a single
 * BufferGeometry so each token costs one draw call in the scene.
 */

const TWO_PI = Math.PI * 2
const HEAD_COLOR = '#e8c4a2'
const CAPTAIN_GOLD = '#f2c14e'

function paint(geometry: BufferGeometry, colorHex: string): BufferGeometry {
  const color = new Color(colorHex)
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index += 1) {
    colors[index * 3] = color.r
    colors[index * 3 + 1] = color.g
    colors[index * 3 + 2] = color.b
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

function translate(geometry: BufferGeometry, x: number, y: number, z: number): BufferGeometry {
  geometry.translate(x, y, z)
  return geometry
}

/**
 * Low-poly stylised player figure: shorts-coloured base and lower body,
 * shirt-coloured torso and rounded shoulders, neutral head. Total height is
 * about 2.05 m before the floating DOM label.
 */
export function createPlayerFigureGeometry(shirtColor: string, shortsColor: string): BufferGeometry {
  const base = paint(translate(new CylinderGeometry(0.6, 0.72, 0.15, 14), 0, 0.075, 0), shortsColor)
  const shorts = paint(translate(new CylinderGeometry(0.32, 0.47, 0.52, 12), 0, 0.41, 0), shortsColor)
  const torso = paint(translate(new CylinderGeometry(0.42, 0.33, 0.82, 12), 0, 1.01, 0), shirtColor)
  const shoulders = paint(new SphereGeometry(0.42, 12, 5, 0, TWO_PI, 0, Math.PI / 2), shirtColor)
  shoulders.scale(1, 0.56, 1)
  translate(shoulders, 0, 1.4, 0)
  const head = paint(translate(new SphereGeometry(0.27, 12, 8), 0, 1.8, 0), HEAD_COLOR)

  const merged = mergeGeometries([base, shorts, torso, shoulders, head], false)
  for (const part of [base, shorts, torso, shoulders, head]) part.dispose()
  if (!merged) throw new Error('Unable to build the player token geometry.')
  merged.computeBoundingSphere()
  return merged
}

/** Gold armband torus wrapped around the torso for a team captain. */
export function createCaptainBandGeometry(): BufferGeometry {
  const band = new TorusGeometry(0.44, 0.055, 8, 20)
  band.rotateX(Math.PI / 2)
  band.translate(0, 1.1, 0)
  band.computeBoundingSphere()
  return band
}

/** Flat ground ring (selection / hover / empty slot highlight) lying on y = 0.035. */
export function createGroundRingGeometry(innerRadius: number, outerRadius: number): BufferGeometry {
  const ring = new RingGeometry(innerRadius, outerRadius, 40)
  ring.rotateX(-Math.PI / 2)
  ring.translate(0, 0.035, 0)
  ring.computeBoundingSphere()
  return ring
}

export { CAPTAIN_GOLD }
