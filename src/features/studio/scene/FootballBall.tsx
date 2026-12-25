import { useEffect, useMemo } from 'react'
import { ballContactShadow } from './ballGeometry3d'
import { createFootballTextureSet } from './footballTexture'
import type { FootballTextureSet } from './footballTexture'

export interface FootballBallProps {
  /** Ball radius in metres after the format and slider scale have been applied. */
  radius: number
  /** Ball centre in world space; at rest this is exactly one radius above the pitch. */
  position: readonly [number, number, number]
  /** Height of the pitch plane used for the soft contact shadow. */
  groundY: number
  /** Additional height above the resting position (airborne ball). */
  elevation?: number
  shadows?: boolean
  /** Optional shared texture set; when omitted the ball builds and disposes its own. */
  textures?: FootballTextureSet | null
  textureAnisotropy?: number
}

const DEFAULT_BALL_ROTATION: readonly [number, number, number] = [0.22, 0.55, 0.12]

/**
 * The shared realistic football used by Tactical Studio, Match Simulator,
 * Performance Analysis and the Live Lecture studio: a procedural 32-panel
 * leather texture set over a high-segment sphere plus a filled, soft radial
 * contact shadow. The shadow grows and fades with `elevation`, so the same
 * ball works for grounded and airborne poses.
 */
export function FootballBall({
  radius,
  position,
  groundY,
  elevation = 0,
  shadows = true,
  textures,
  textureAnisotropy = 8,
}: FootballBallProps) {
  const ownedTextures = useMemo(
    () =>
      textures === undefined
        ? createFootballTextureSet({ anisotropy: textureAnisotropy })
        : null,
    [textures, textureAnisotropy],
  )
  useEffect(() => () => ownedTextures?.dispose(), [ownedTextures])

  const surface = textures ?? ownedTextures
  const shadow = ballContactShadow(radius, elevation)
  const ballPosition: [number, number, number] = [
    position[0],
    position[1] + elevation,
    position[2],
  ]

  return (
    <group name="football">
      <mesh position={ballPosition} rotation={[...DEFAULT_BALL_ROTATION]} castShadow={shadows}>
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
          position={[position[0], groundY, position[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={2}
        >
          <planeGeometry args={[shadow.diameter, shadow.diameter]} />
          <meshBasicMaterial
            map={surface.contactShadowMap}
            transparent
            opacity={shadow.opacity}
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
