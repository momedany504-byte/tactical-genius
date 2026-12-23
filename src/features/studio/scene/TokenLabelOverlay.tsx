import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { Group } from 'three'

interface TokenLabelOverlayProps {
  position: [number, number, number]
  /** Hovered/selected chips sit above neighbouring labels. */
  elevated?: boolean
  children: ReactNode
}

/**
 * Screen-sized DOM labels projected from the scene without per-frame React state.
 * Drei Html synchronously unmounts a DOM root during R3F's React commit, which
 * produces React 19 errors when lineup slots disappear. Remove the host at once
 * and defer its root disposal until the current commit completes. Each effect
 * owns a fresh host, including StrictMode's setup/cleanup/setup cycle.
 */
export function TokenLabelOverlay({ position, elevated = false, children }: TokenLabelOverlayProps) {
  const gl = useThree((state) => state.gl)
  const groupRef = useRef<Group | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<Root | null>(null)
  const projected = useRef(new Vector3())

  useEffect(() => {
    const parent = gl.domElement.parentElement
    if (!parent) return
    const host = document.createElement('div')
    host.className = 'tg-token-label'
    Object.assign(host.style, {
      position: 'absolute', top: '0', left: '0', pointerEvents: 'none',
      zIndex: '20', visibility: 'hidden', willChange: 'transform',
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
    group.updateWorldMatrix(true, false)
    const point = projected.current.setFromMatrixPosition(group.matrixWorld).project(camera)
    host.style.visibility = point.z < -1 || point.z > 1 ? 'hidden' : 'visible'
    host.style.transform = `translate3d(${(point.x + 1) * size.width / 2}px,${(1 - point.y) * size.height / 2}px,0) translate(-50%,-50%)`
  })

  return <group ref={groupRef} position={position} />
}
