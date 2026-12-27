import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { Vector2 } from 'three'
import type { PerspectiveCamera } from 'three'

interface SnapshotRequest {
  width: number
  height: number
  /** Called synchronously with the high-resolution canvas before the live view is restored. */
  capture: (canvas: HTMLCanvasElement) => void
}

/**
 * A synchronous offscreen-size render captures a Full-HD-or-better Studio
 * snapshot with the live scene, camera, lighting and tone mapping, then restores
 * the interactive viewport without changing R3F's responsive size state.
 */
export function SnapshotBridge() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    const render = (event: Event) => {
      const request = (event as CustomEvent<SnapshotRequest | undefined>).detail
      if (!request || !Number.isFinite(request.width) || !Number.isFinite(request.height)
        || request.width < 2 || request.height < 2 || typeof request.capture !== 'function') {
        gl.render(scene, camera)
        return
      }
      const previousPixelRatio = gl.getPixelRatio()
      const previousSize = gl.getSize(new Vector2())
      const perspective = camera as PerspectiveCamera
      const hasAspect = typeof perspective.aspect === 'number'
      const previousAspect = perspective.aspect
      try {
        gl.setPixelRatio(1)
        gl.setSize(Math.round(request.width), Math.round(request.height), false)
        if (hasAspect) {
          perspective.aspect = request.width / request.height
          perspective.updateProjectionMatrix()
        }
        gl.render(scene, camera)
        request.capture(gl.domElement)
      } finally {
        if (hasAspect) {
          perspective.aspect = previousAspect
          perspective.updateProjectionMatrix()
        }
        gl.setPixelRatio(previousPixelRatio)
        gl.setSize(previousSize.x, previousSize.y, false)
        gl.render(scene, camera)
      }
    }
    gl.domElement.addEventListener('tg-snapshot', render)
    return () => gl.domElement.removeEventListener('tg-snapshot', render)
  }, [gl, scene, camera])
  return null
}
