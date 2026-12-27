import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { Euler, Quaternion, Vector3 } from 'three'
import type { Group, Mesh, MeshBasicMaterial } from 'three'
import { BALL_CONTACT_SHADOW_DIAMETER_RATIO, ballContactShadow } from './ballGeometry3d'
import { createFootballTextureSet } from './footballTexture'
import type { FootballTextureSet } from './footballTexture'

/** Per-frame transform for a football, expressed in the parent group's local space. */
export interface FootballBallTransform {
  /** Resting centre ground coordinates in the parent's local space. */
  x: number
  z: number
  /** Resting centre height above the parent's origin (usually the ball radius). */
  centerY: number
  /** Additional height above the resting centre in metres (0 while grounded). */
  elevation: number
  /** Accumulated rolling angle in radians. */
  roll: number
  /** Ground-plane rolling axis components around local +X and +Z. */
  axisX: number
  axisZ: number
}

/** Imperative handle used by ref-driven playback so balls move and spin without React renders. */
export interface FootballBallRuntime {
  setTransform(transform: FootballBallTransform): void
}

export interface FootballBallProps {
  /** Ball radius in metres after the format and slider scale have been applied. */
  radius: number
  /** Ball centre in the parent's local space; at rest this is exactly one radius above the pitch. */
  position: readonly [number, number, number]
  /** Height of the pitch plane used for the soft contact shadow, in the parent's local space. */
  groundY: number
  /** Additional height above the resting position (airborne ball). */
  elevation?: number
  /** Accumulated rolling angle in radians (ball spin). */
  roll?: number
  /** Ground-plane rolling axis components (around +X and +Z). */
  rollAxis?: readonly [number, number]
  shadows?: boolean
  /** Optional shared texture set; when omitted the ball builds and disposes its own. */
  textures?: FootballTextureSet | null
  textureAnisotropy?: number
  /** Imperative runtime handle for per-frame playback transforms. */
  runtimeRef?: RefObject<FootballBallRuntime | null>
}

const DEFAULT_BALL_ROTATION: readonly [number, number, number] = [0.22, 0.55, 0.12]

/**
 * The shared realistic football used by Tactical Studio, Match Simulator,
 * Performance Analysis and the Live Lecture studio: a procedural 32-panel
 * leather texture set over a high-segment sphere plus a filled, soft radial
 * contact shadow. The shadow grows and fades with `elevation`, and `roll`
 * spins the sphere around its ground travel axis, so the same ball works for
 * grounded, rolling and airborne poses. Extra balls reuse this exact component
 * so they are indistinguishable from the primary match ball.
 */
export function FootballBall({
  radius,
  position,
  groundY,
  elevation = 0,
  roll = 0,
  rollAxis,
  shadows = true,
  textures,
  textureAnisotropy = 8,
  runtimeRef,
}: FootballBallProps) {
  const ownedTextures = useMemo(
    () =>
      textures === undefined
        ? createFootballTextureSet({ anisotropy: textureAnisotropy })
        : null,
    [textures, textureAnisotropy],
  )
  useEffect(() => () => ownedTextures?.dispose(), [ownedTextures])

  const rootRef = useRef<Group | null>(null)
  const spinRef = useRef<Mesh | null>(null)
  const shadowRef = useRef<Mesh | null>(null)
  const shadowMaterialRef = useRef<MeshBasicMaterial | null>(null)
  const baseQuaternion = useMemo(() => new Quaternion().setFromEuler(new Euler(...DEFAULT_BALL_ROTATION)), [])
  const axisVector = useMemo(() => new Vector3(), [])
  const rollQuaternion = useMemo(() => new Quaternion(), [])

  const tuned = useRef({ radius, groundY, baseQuaternion })
  useLayoutEffect(() => {
    tuned.current = { radius, groundY, baseQuaternion }
  }, [radius, groundY, baseQuaternion])

  const runtime = useMemo<FootballBallRuntime>(() => ({
    setTransform(transform) {
      const root = rootRef.current
      const spin = spinRef.current
      if (!root || !spin) return
      const params = tuned.current
      const safeRadius = Number.isFinite(params.radius) && params.radius > 0 ? params.radius : 0
      const safeElevation = Number.isFinite(transform.elevation) ? Math.max(0, transform.elevation) : 0
      root.position.set(transform.x, transform.centerY, transform.z)
      spin.position.y = safeElevation

      const rollAngle = Number.isFinite(transform.roll) ? transform.roll : 0
      axisVector.set(Number.isFinite(transform.axisX) ? transform.axisX : 0, 0, Number.isFinite(transform.axisZ) ? transform.axisZ : -1)
      if (Math.abs(rollAngle) > 1e-6 && axisVector.lengthSq() > 1e-8) {
        axisVector.normalize()
        rollQuaternion.setFromAxisAngle(axisVector, rollAngle)
        spin.quaternion.copy(rollQuaternion).multiply(params.baseQuaternion)
      } else if (Math.abs(rollAngle) <= 1e-6) {
        spin.quaternion.copy(params.baseQuaternion)
      }

      const shadow = ballContactShadow(safeRadius, safeElevation)
      const shadowMesh = shadowRef.current
      if (shadowMesh) {
        shadowMesh.position.set(0, params.groundY - transform.centerY, 0)
        const restDiameter = safeRadius * BALL_CONTACT_SHADOW_DIAMETER_RATIO
        const shadowScale = restDiameter > 0 ? shadow.diameter / restDiameter : 1
        shadowMesh.scale.set(shadowScale, shadowScale, 1)
      }
      if (shadowMaterialRef.current) shadowMaterialRef.current.opacity = shadow.opacity
    },
  }), [axisVector, rollQuaternion])

  useEffect(() => {
    if (!runtimeRef) return
    runtimeRef.current = runtime
    return () => {
      if (runtimeRef.current === runtime) runtimeRef.current = null
    }
  }, [runtime, runtimeRef])

  // Declarative render path: props drive the transform whenever playback is not overriding it.
  const positionX = position[0]
  const positionY = position[1]
  const positionZ = position[2]
  const axisX = rollAxis?.[0] ?? 0
  const axisZ = rollAxis?.[1] ?? -1
  useLayoutEffect(() => {
    // Runtime-driven balls (the live match ball and every extra ball) are
    // updated inside useFrame; skip the declarative reset so a React re-render
    // at a keyframe boundary cannot briefly reset their rolling spin.
    if (runtimeRef) return
    runtime.setTransform({
      x: positionX,
      z: positionZ,
      centerY: positionY,
      elevation,
      roll,
      axisX,
      axisZ,
    })
  }, [runtime, runtimeRef, positionX, positionY, positionZ, elevation, roll, axisX, axisZ, radius, groundY])

  const surface = textures ?? ownedTextures

  return (
    <group name="football" ref={rootRef}>
      <mesh ref={spinRef} castShadow={shadows}>
        <sphereGeometry args={[radius, 36, 24]} />
        {surface ? (
          <meshStandardMaterial
            map={surface.map}
            bumpMap={surface.bumpMap}
            bumpScale={0.55}
            roughness={1}
            roughnessMap={surface.roughnessMap}
            metalness={0}
          />
        ) : (
          <meshStandardMaterial color="#f3f1e8" roughness={0.52} metalness={0} />
        )}
      </mesh>
      {surface ? (
        <mesh
          ref={shadowRef}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={2}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={shadowMaterialRef}
            map={surface.contactShadowMap}
            transparent
            opacity={0.48}
            color="#020608"
            depthWrite={false}
            toneMapped={false}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      ) : null}
    </group>
  )
}
