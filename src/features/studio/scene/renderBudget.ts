import type { DisplayQuality } from '@/config/studio'

export interface RenderDeviceProfile {
  pixelRatio: number
  mobile: boolean
  deviceMemory?: number
  hardwareConcurrency?: number
}

export interface SceneRenderBudget {
  pixelRatio: number
  shadows: boolean
  shadowMapSize: number
  textureAnisotropy: number
}

/** Detects conservative device hints without creating a second WebGL context. */
export function detectRenderDeviceProfile(): RenderDeviceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { pixelRatio: 1, mobile: false }
  }
  const nav = navigator as Navigator & { deviceMemory?: number }
  const shortSide = Math.min(window.innerWidth, window.innerHeight)
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
  return {
    pixelRatio: window.devicePixelRatio || 1,
    mobile: coarsePointer || (navigator.maxTouchPoints > 0 && shortSide <= 900),
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
  }
}

/** Keeps manual quality selection while applying safe rendering caps to weaker devices. */
export function getSceneRenderBudget(
  quality: DisplayQuality,
  device: RenderDeviceProfile,
): SceneRenderBudget {
  const constrained = device.mobile || (device.deviceMemory !== undefined && device.deviceMemory <= 4) ||
    (device.hardwareConcurrency !== undefined && device.hardwareConcurrency <= 4)
  if (quality === 'performance') {
    return { pixelRatio: 1, shadows: false, shadowMapSize: 0, textureAnisotropy: 1 }
  }
  if (constrained) {
    return {
      pixelRatio: Math.min(device.pixelRatio, device.mobile ? 1.25 : 1.35),
      shadows: false,
      shadowMapSize: 0,
      textureAnisotropy: 2,
    }
  }
  return {
    pixelRatio: Math.min(device.pixelRatio, 1.75),
    shadows: true,
    shadowMapSize: 1536,
    textureAnisotropy: 8,
  }
}
