import { useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import type { PitchPlan } from '@/domain'
import { createCornerFlagClothGeometry, createCornerFlagPolesGeometry } from './pitchGeometry3d'
import { getScenePalette } from './scenePalette'

interface CornerFlagsProps {
  plan: PitchPlan
}

/** Four corner flags for outdoor pitches; renders nothing for the indoor futsal court. */
export function CornerFlags({ plan }: CornerFlagsProps) {
  const palette = getScenePalette(plan.format)
  const { poles, cloth } = useMemo(
    () => ({
      poles: createCornerFlagPolesGeometry(plan),
      cloth: createCornerFlagClothGeometry(plan),
    }),
    [plan],
  )

  useEffect(
    () => () => {
      poles?.dispose()
      cloth?.dispose()
    },
    [poles, cloth],
  )

  if (!poles || !cloth || plan.cornerFlags.length === 0) return null

  return (
    <group name="corner-flags">
      <mesh geometry={poles}>
        <meshStandardMaterial color={palette.flagPole} roughness={0.5} metalness={0.1} />
      </mesh>
      <mesh geometry={cloth}>
        <meshStandardMaterial color={palette.flagCloth} roughness={0.75} side={DoubleSide} />
      </mesh>
    </group>
  )
}
