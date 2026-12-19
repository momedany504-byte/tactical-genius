import { useEffect, useMemo } from 'react'
import type { PitchPlan } from '@/domain'
import {
  createApronGeometry,
  createBandedSurfaceGeometry,
  createRibbonGeometry,
  createSurfaceTexture,
} from './pitchGeometry3d'
import { buildFieldBands, getScenePalette } from './scenePalette'

interface PitchProps {
  plan: PitchPlan
  textureAnisotropy: number
}

/**
 * The playing environment: outer ground / arena floor, run-off apron, striped
 * playing surface and all regulation markings. Every layer is a single merged
 * mesh so the whole pitch costs five draw calls.
 */
export function Pitch({ plan, textureAnisotropy }: PitchProps) {
  const palette = getScenePalette(plan.format)
  const texture = useMemo(
    () => createSurfaceTexture(plan.format === '5-a-side', textureAnisotropy),
    [plan.format, textureAnisotropy],
  )

  const geometries = useMemo(() => {
    const { dimensions } = plan
    const bands = buildFieldBands(plan.format, dimensions.length)
    const field = createBandedSurfaceGeometry(dimensions, bands, 0)
    const apron = createApronGeometry(dimensions, plan.runOff, -0.02)
    const lines = createRibbonGeometry(plan.lines, plan.marks, plan.lineWidth, dimensions, 0.02)
    const accentWidth = Math.max(0.1, plan.lineWidth * 1.5)
    const accent =
      plan.accentLines.length > 0
        ? createRibbonGeometry(plan.accentLines, [], accentWidth, dimensions, 0.022)
        : null
    return { field, apron, lines, accent }
  }, [plan])

  useEffect(
    () => () => {
      geometries.field.dispose()
      geometries.apron.dispose()
      geometries.lines.dispose()
      geometries.accent?.dispose()
      texture?.dispose()
    },
    [geometries, texture],
  )

  const groundSize = Math.max(560, Math.round(plan.dimensions.length * 4))

  return (
    <group name="pitch">
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.06, 0]} receiveShadow>
        <planeGeometry args={[groundSize, groundSize]} />
        <meshStandardMaterial color={palette.ground} roughness={1} metalness={0} />
      </mesh>

      <mesh geometry={geometries.apron} receiveShadow>
        <meshStandardMaterial color={palette.apron} roughness={1} metalness={0} />
      </mesh>

      <mesh geometry={geometries.field} receiveShadow>
        <meshStandardMaterial vertexColors map={texture ?? undefined} roughness={plan.format === '5-a-side' ? 0.72 : 0.92} metalness={0} />
      </mesh>

      <mesh geometry={geometries.lines} receiveShadow>
        <meshStandardMaterial
          color={palette.line}
          roughness={0.72}
          metalness={0}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {geometries.accent ? (
        <mesh geometry={geometries.accent}>
          <meshStandardMaterial
            color={palette.accent}
            roughness={0.6}
            metalness={0}
            polygonOffset
            polygonOffsetFactor={-3}
            polygonOffsetUnits={-3}
          />
        </mesh>
      ) : null}
    </group>
  )
}
