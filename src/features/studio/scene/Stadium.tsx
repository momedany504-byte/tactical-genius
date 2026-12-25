import { useMemo } from 'react'
import type { PitchPlan } from '@/domain'
import { getScenePalette } from './scenePalette'
import { buildStadiumStructureLayout } from './stadiumLayout'

interface StadiumProps {
  plan: PitchPlan
}

/**
 * Free-standing floodlight masts only.
 *
 * The dark bowl, stand tiers, perimeter walls, seat blocks, advertising boards
 * and futsal roof trusses were removed so every format shows the clean, open
 * pitch, apron, goals, ball and player tokens without a structure cutting
 * across the playing surface. Lighting, horizon fog and bokeh stay untouched
 * in the shared lights and `StadiumAtmosphere` layer.
 */
export function Stadium({ plan }: StadiumProps) {
  const palette = getScenePalette(plan.format)
  const layout = useMemo(
    () => buildStadiumStructureLayout(plan, palette.venue === 'indoor'),
    [plan, palette.venue],
  )

  if (layout.floodlights.length === 0) return null

  return (
    <group name="stadium-floodlights">
      {layout.floodlights.map((light) => (
        <group key={light.id} name="floodlight-mast" position={light.position}>
          <mesh position={[0, light.pole.y, 0]}>
            <cylinderGeometry
              args={[light.pole.topRadius, light.pole.bottomRadius, light.pole.height, 6]}
            />
            <meshStandardMaterial color={palette.standShadow} roughness={0.72} metalness={0.35} />
          </mesh>
          <mesh position={light.head.position}>
            <boxGeometry args={light.head.size} />
            <meshStandardMaterial
              color={palette.floodlightWarm}
              emissive={palette.floodlightWarm}
              emissiveIntensity={1.15}
              roughness={0.4}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}
