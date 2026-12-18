import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type { RenderMetrics } from './sceneTelemetry'

interface SceneMetricsProps {
  onMetrics?: (metrics: RenderMetrics) => void
}

/**
 * Reports renderer draw calls, triangle count and a once-per-second FPS
 * estimate. Lives inside the Canvas so it can read `gl.info` after rendering.
 */
export function SceneMetrics({ onMetrics }: SceneMetricsProps) {
  const gl = useThree((state) => state.gl)
  const callbackRef = useRef(onMetrics)
  const statsRef = useRef({ frames: 0, elapsed: 0, last: 0 })

  useEffect(() => {
    callbackRef.current = onMetrics
  }, [onMetrics])

  useFrame(() => {
    const now = performance.now()
    const stats = statsRef.current
    if (stats.last === 0) {
      stats.last = now
      return
    }
    stats.frames += 1
    stats.elapsed += now - stats.last
    stats.last = now
    if (stats.elapsed >= 1000) {
      const fps = Math.round((stats.frames * 1000) / stats.elapsed)
      stats.frames = 0
      stats.elapsed = 0
      // gl.info.render reflects the most recently completed frame.
      callbackRef.current?.({
        fps,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
      })
    }
  })

  return null
}
