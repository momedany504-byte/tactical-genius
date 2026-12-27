import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { Group } from 'three'
import {
  TOKEN_LABEL_ELEVATION_LIFT,
  computeTokenLabelPlacement,
  projectTokenLabelBounds,
} from '@/lib/tokenLabelLayout'
import { liveWorldFromNormalized } from '../simulation/liveSimulation'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

interface TokenLabelOverlayProps {
  /** World-space anchor of the token base (ground y = 0). */
  position: [number, number, number]
  /** Hovered/selected chips sit above neighbouring labels and lift slightly. */
  elevated?: boolean
  /** Shrinks chips more aggressively in dense views such as 11-a-side. */
  compact?: boolean
  /** Height of the token silhouette in metres (figure head top or marker height). */
  figureHeight?: number
  /** Half horizontal extent of the token silhouette in metres. */
  figureRadius?: number
  /** Ref-driven simulation frame; the anchor follows the live player without a React render. */
  liveSimulation?: LiveSimulationRef
  /** Player key in the compiled simulation pose (`home:<slotId>` or `away:<slotId>`). */
  livePlayerKey?: string
  children: ReactNode
}

/**
 * Screen-sized DOM labels placed above the projected 3D token silhouette
 * without per-frame React state. The chip bottom sits `8px` above the top of
 * the projected bounding box, so the label never covers the player model from
 * any camera angle or zoom.
 *
 * Drei Html synchronously unmounts a DOM root during R3F's React commit, which
 * produces React 19 errors when lineup slots disappear. Remove the host at once
 * and defer its root disposal until the current commit completes. Each effect
 * owns a fresh host, including StrictMode's setup/cleanup/setup cycle.
 */
export function TokenLabelOverlay({
  position,
  elevated = false,
  compact = false,
  figureHeight = 2.05,
  figureRadius = 0.45,
  liveSimulation,
  livePlayerKey,
  children,
}: TokenLabelOverlayProps) {
  const gl = useThree((state) => state.gl)
  const groupRef = useRef<Group | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<Root | null>(null)
  const projected = useRef(new Vector3())
  const declaredPosition = useRef(position)
  useLayoutEffect(() => {
    declaredPosition.current = position
  }, [position])

  useEffect(() => {
    const parent = gl.domElement.parentElement
    if (!parent) return
    const host = document.createElement('div')
    host.className = 'tg-token-label'
    Object.assign(host.style, {
      position: 'absolute', top: '0', left: '0', pointerEvents: 'none',
      zIndex: '20', visibility: 'hidden', willChange: 'transform',
      transformOrigin: '50% 100%',
    })
    parent.appendChild(host)
    const root = createRoot(host)
    hostRef.current = host
    rootRef.current = root
    return () => {
      hostRef.current = null
      rootRef.current = null
      host.remove()
      queueMicrotask(() => root.unmount())
    }
  }, [gl])

  useEffect(() => {
    if (hostRef.current) hostRef.current.style.zIndex = elevated ? '35' : '20'
  }, [elevated])

  useEffect(() => {
    rootRef.current?.render(children)
  }, [children, gl])

  useFrame(({ camera, size }) => {
    const group = groupRef.current
    const host = hostRef.current
    if (!group || !host) return
    const live = liveSimulation?.current
    if (live?.active && live.pose && live.dimensions && livePlayerKey) {
      const point = live.pose.players[livePlayerKey]
      if (point) {
        const world = liveWorldFromNormalized(point, live.dimensions)
        group.position.set(world.x, 0, world.z)
      } else group.position.set(...declaredPosition.current)
    } else group.position.set(...declaredPosition.current)
    group.updateWorldMatrix(true, false)
    const matrix = group.matrixWorld.elements
    const worldX = matrix[12]!
    const groundY = matrix[13]!
    const worldZ = matrix[14]!
    const viewport = { width: size.width, height: size.height }
    const bounds = projectTokenLabelBounds(
      {
        x: worldX,
        z: worldZ,
        groundY,
        height: figureHeight + (elevated ? TOKEN_LABEL_ELEVATION_LIFT : 0),
        radius: figureRadius,
      },
      (x, y, z) => {
        const vector = projected.current.set(x, y, z).project(camera)
        if (vector.z < -1 || vector.z > 1) return null
        return {
          x: ((vector.x + 1) * size.width) / 2,
          y: ((1 - vector.y) * size.height) / 2,
        }
      },
      viewport,
    )
    if (!bounds) {
      host.style.visibility = 'hidden'
      return
    }
    const placement = computeTokenLabelPlacement(bounds, { compact, elevated, viewport })
    if (!placement.visible) {
      host.style.visibility = 'hidden'
      return
    }
    host.style.visibility = 'visible'
    host.style.transform = `translate3d(${placement.anchorX}px,${placement.anchorY}px,0) translate(-50%,-100%)`
    host.style.setProperty('--tg-label-scale', String(placement.scale))
    host.dataset.anchorX = placement.anchorX.toFixed(2)
    host.dataset.anchorY = placement.anchorY.toFixed(2)
    host.dataset.projectedRadius = placement.projectedRadiusPx.toFixed(2)
    host.dataset.labelScale = placement.scale.toFixed(3)
  })

  return <group ref={groupRef} position={position} />
}
