import { useEffect, useMemo } from 'react'
import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  LinearFilter,
  SRGBColorSpace,
} from 'three'
import type { PitchPlan } from '@/domain'
import { getScenePalette } from './scenePalette'

const SKY_RADIUS = 620

const SKY_VERTEX_SHADER = `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SKY_FRAGMENT_SHADER = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  float blend = smoothstep(-0.04, 0.6, direction.y);
  vec3 colour = mix(uHorizon, uZenith, blend);
  float horizonBand = exp(-abs(direction.y) * 9.0);
  colour += uGlow * horizonBand * 0.28;
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

function createGlowTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const centre = size / 2
    const gradient = context.createRadialGradient(centre, centre, 0, centre, centre, centre)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
    gradient.addColorStop(0.16, 'rgba(255, 255, 255, 0.82)')
    gradient.addColorStop(0.38, 'rgba(255, 255, 255, 0.3)')
    gradient.addColorStop(0.68, 'rgba(255, 255, 255, 0.08)')
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

function createBokehGeometry(palette: ReturnType<typeof getScenePalette>, plan: PitchPlan): BufferGeometry {
  const indoor = palette.venue === 'indoor'
  const count = indoor ? 34 : 68
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const cool = new Color(palette.floodlightGlow)
  const warm = new Color(palette.floodlightWarm)
  const halfLength = plan.dimensions.length / 2 + plan.runOff
  const halfWidth = plan.dimensions.width / 2 + plan.runOff
  let seed = 0x9e3779b9
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x100000000
  }
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2
    const spread = indoor ? 10 : 34
    const xRadius = halfLength + 20 + random() * spread
    const zRadius = halfWidth + 20 + random() * spread
    positions[index * 3] = Math.cos(angle) * xRadius
    positions[index * 3 + 1] = 8 + random() * (indoor ? 11 : 28)
    positions[index * 3 + 2] = Math.sin(angle) * zRadius
    const tint = random() < 0.28 ? warm : cool
    const brightness = 0.26 + random() * 0.42
    colors[index * 3] = tint.r * brightness
    colors[index * 3 + 1] = tint.g * brightness
    colors[index * 3 + 2] = tint.b * brightness
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

/**
 * Atmospheric backdrop far beyond the pitch: a horizon gradient dome, soft
 * floodlight glow sprites and a low-poly bokeh ring of distant stadium lights.
 * All of it is fog-exempt so the gradient still reads behind the fogged bowl.
 */
export function StadiumAtmosphere({ plan }: { plan: PitchPlan }) {
  const palette = getScenePalette(plan.format)
  const indoor = palette.venue === 'indoor'
  const glowTexture = useMemo(() => createGlowTexture(), [])
  const bokehGeometry = useMemo(() => createBokehGeometry(palette, plan), [palette, plan])
  const skyUniforms = useMemo(
    () => ({
      uZenith: { value: new Color(palette.skyZenith) },
      uHorizon: { value: new Color(palette.skyHorizon) },
      uGlow: { value: new Color(palette.floodlightGlow) },
    }),
    [palette],
  )
  const floodlights = useMemo(() => {
    const halfLength = plan.dimensions.length / 2 + plan.runOff
    const halfWidth = plan.dimensions.width / 2 + plan.runOff
    if (indoor) {
      return [
        [-halfLength * 0.62, 17, -halfWidth * 0.56],
        [halfLength * 0.62, 17, -halfWidth * 0.56],
        [-halfLength * 0.62, 17, halfWidth * 0.56],
        [halfLength * 0.62, 17, halfWidth * 0.56],
      ] as const
    }
    return [
      [-halfLength - 10.5, 24.6, -halfWidth - 10.5],
      [halfLength + 10.5, 24.6, -halfWidth - 10.5],
      [-halfLength - 10.5, 24.6, halfWidth + 10.5],
      [halfLength + 10.5, 24.6, halfWidth + 10.5],
    ] as const
  }, [indoor, plan.dimensions.length, plan.dimensions.width, plan.runOff])

  useEffect(() => () => glowTexture?.dispose(), [glowTexture])
  useEffect(() => () => bokehGeometry.dispose(), [bokehGeometry])

  return (
    <group name="stadium-atmosphere">
      <mesh renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[SKY_RADIUS, 32, 16]} />
        <shaderMaterial
          vertexShader={SKY_VERTEX_SHADER}
          fragmentShader={SKY_FRAGMENT_SHADER}
          uniforms={skyUniforms}
          side={BackSide}
          depthWrite={false}
          fog={false}
          toneMapped={false}
        />
      </mesh>

      {glowTexture
        ? floodlights.map((position, index) => (
            <group key={index} position={[position[0], position[1], position[2]]}>
              <sprite scale={[indoor ? 13 : 22, indoor ? 13 : 22, 1]}>
                <spriteMaterial
                  map={glowTexture}
                  color={palette.floodlightGlow}
                  transparent
                  opacity={0.34}
                  blending={AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </sprite>
              <sprite scale={[indoor ? 4 : 6.5, indoor ? 4 : 6.5, 1]}>
                <spriteMaterial
                  map={glowTexture}
                  color={palette.floodlightWarm}
                  transparent
                  opacity={0.7}
                  blending={AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </sprite>
            </group>
          ))
        : null}

      {glowTexture ? (
        <points geometry={bokehGeometry} frustumCulled={false}>
          <pointsMaterial
            map={glowTexture}
            size={indoor ? 5.5 : 7.5}
            sizeAttenuation
            transparent
            opacity={0.5}
            vertexColors
            blending={AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      ) : null}
    </group>
  )
}
