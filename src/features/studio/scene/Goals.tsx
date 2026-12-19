import { useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import type { PitchPlan } from '@/domain'
import {
  createGoalFrameGeometry,
  createGoalNetGeometry,
  createNetTexture,
} from './pitchGeometry3d'
import { getScenePalette } from './scenePalette'

interface GoalsProps {
  plan: PitchPlan
  shadows: boolean
  textureAnisotropy: number
}

/**
 * Both goals: merged posts, crossbars, back stanchions and rails as one mesh,
 * plus net panels drawn with a procedurally tiled grid texture.
 */
export function Goals({ plan, shadows, textureAnisotropy }: GoalsProps) {
  const palette = getScenePalette(plan.format)
  const { frame, net, netTexture } = useMemo(
    () => ({
      frame: createGoalFrameGeometry(plan),
      net: createGoalNetGeometry(plan),
      netTexture: createNetTexture(textureAnisotropy),
    }),
    [plan, textureAnisotropy],
  )

  useEffect(
    () => () => {
      frame.dispose()
      net.dispose()
      netTexture?.dispose()
    },
    [frame, net, netTexture],
  )

  return (
    <group name="goals">
      <mesh geometry={frame} castShadow={shadows} receiveShadow={shadows}>
        <meshStandardMaterial color={palette.goalFrame} roughness={0.29} metalness={0.34} />
      </mesh>
      <mesh geometry={net} renderOrder={1}>
        <meshBasicMaterial
          color={palette.net}
          map={netTexture ?? undefined}
          transparent
          opacity={0.86}
          alphaTest={0.06}
          side={DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}
