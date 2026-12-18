import { describe, expect, it } from 'vitest'
import { detectWebGLSupport } from '../webgl'

describe('WebGL detection', () => {
  it('reports an honest fallback outside a browser instead of throwing', () => {
    const support = detectWebGLSupport()
    expect(support.supported).toBe(false)
    expect(support.reason).toContain('browser')
  })
})
