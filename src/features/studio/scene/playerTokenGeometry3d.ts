import {
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Vertex-coloured Three.js geometry builders for the player tokens. Every
 * figure (base disc, shorts, shirt, shoulders, head) is merged into a single
 * BufferGeometry so each token costs one draw call in the scene.
 */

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

function limb(
  start: Vector3,
  end: Vector3,
  startRadius: number,
  endRadius: number,
  color: string,
): BufferGeometry {
  const direction = new Vector3().subVectors(end, start)
  const geometry = new CylinderGeometry(endRadius, startRadius, direction.length(), 8, 1)
  const midpoint = new Vector3().addVectors(start, end).multiplyScalar(0.5)
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize())
  geometry.applyMatrix4(new Matrix4().compose(midpoint, rotation, new Vector3(1, 1, 1)))
  return paint(geometry, color)
}

/**
 * Shared low-poly footballer: tapered shirt, separate shorts and limbs, boots,
 * and a small head. All body parts merge into one kit-coloured draw call.
 */
export function createPlayerFigureGeometry(
  shirtColor: string,
  shortsColor: string,
  options: { sleeveColor?: string } = {},
): BufferGeometry {
  const sleeveColor = options.sleeveColor ?? shirtColor
  const base = paint(translate(new CylinderGeometry(0.25, 0.31, 0.065, 10), 0, 0.04, 0), shortsColor)
  const shorts = paint(translate(new CylinderGeometry(0.225, 0.275, 0.27, 10), 0, 0.82, 0), shortsColor)
  const torso = paint(translate(new CylinderGeometry(0.19, 0.27, 0.59, 10), 0, 1.245, 0), shirtColor)
  const shoulderShape = new SphereGeometry(1, 10, 7)
  shoulderShape.scale(0.29, 0.17, 0.205)
  const shoulders = paint(translate(shoulderShape, 0, 1.48, 0), shirtColor)
  const neck = paint(translate(new CylinderGeometry(0.075, 0.085, 0.12, 8), 0, 1.59, 0), HEAD_COLOR)
  const head = paint(translate(new SphereGeometry(0.19, 10, 7), 0, 1.79, 0), HEAD_COLOR)
  const parts: BufferGeometry[] = [base, shorts, torso, shoulders, neck, head]

  for (const sign of [-1, 1]) {
    const hip = new Vector3(sign * 0.12, 0.7, 0)
    const knee = new Vector3(sign * 0.145, 0.39, 0.015)
    const ankle = new Vector3(sign * 0.17, 0.12, 0.025)
    parts.push(limb(hip, knee, 0.095, 0.075, shortsColor))
    parts.push(limb(knee, ankle, 0.075, 0.055, HEAD_COLOR))
    const bootShape = new SphereGeometry(1, 8, 6)
    bootShape.scale(0.12, 0.065, 0.17)
    parts.push(paint(translate(bootShape, sign * 0.17, 0.07, 0.095), shortsColor))

    const shoulder = new Vector3(sign * 0.23, 1.43, 0)
    const elbow = new Vector3(sign * 0.34, 1.18, 0.015)
    const wrist = new Vector3(sign * 0.32, 0.94, 0.08)
    parts.push(limb(shoulder, elbow, 0.105, 0.08, sleeveColor))
    parts.push(limb(elbow, wrist, 0.075, 0.055, HEAD_COLOR))
  }

  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Unable to build the player token geometry.')
  merged.computeBoundingSphere()
  return merged
}

/** Open textured jersey shell laid over the base figure; UVs wrap around the torso. */
export function createJerseyShellGeometry(): BufferGeometry {
  const shell = new CylinderGeometry(0.205, 0.284, 0.64, 32, 1, true)
  shell.translate(0, 1.247, 0)
  shell.computeBoundingSphere()
  return shell
}

/** Low-profile flat marker geometry used by the Discs representation. */
export function createDiscTokenGeometry(): { body: BufferGeometry; top: BufferGeometry } {
  const body = new CylinderGeometry(0.63, 0.69, 0.065, 48, 1, false)
  body.translate(0, 0.035, 0)
  body.computeBoundingSphere()
  const top = new CircleGeometry(0.61, 48)
  top.rotateX(-Math.PI / 2)
  top.translate(0, 0.071, 0)
  top.computeBoundingSphere()
  return { body, top }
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
