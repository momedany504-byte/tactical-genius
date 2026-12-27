/** Result of a one-off WebGL capability probe performed before mounting the 3D canvas. */
export interface WebGLSupport {
  supported: boolean
  reason: string | null
}

/**
 * Feature-detects WebGL by creating a throwaway context and releasing it again.
 * Avoids mounting the React Three Fiber canvas (and any Three.js console
 * errors) on browsers or devices where WebGL is disabled.
 */
export function detectWebGLSupport(): WebGLSupport {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, reason: 'The 3D viewport can only run in a browser.' }
  }
  try {
    const canvas = document.createElement('canvas')
    const attributes: WebGLContextAttributes = {
      failIfMajorPerformanceCaveat: false,
      powerPreference: 'high-performance',
    }
    const context =
      canvas.getContext('webgl2', attributes) ??
      canvas.getContext('webgl', attributes) ??
      canvas.getContext('experimental-webgl', attributes)
    if (!context) {
      return {
        supported: false,
        reason:
          'The 3D view is unavailable in this browser. Enable hardware acceleration in your browser settings and reload to see the pitch.',
      }
    }
    const loseContext = (context as WebGLRenderingContext).getExtension('WEBGL_lose_context')
    loseContext?.loseContext()
    return { supported: true, reason: null }
  } catch (error) {
    if (import.meta.env.DEV) console.error('[studio-3d] capability check failed', error)
    return {
      supported: false,
      reason: 'The 3D view could not start in this browser. Reload and try again.',
    }
  }
}
