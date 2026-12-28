import { brandKitLogoSource, isBrandLogoDataUrl, isBrandLogoUrl, isValidBrandKit } from '@/domain'
import type { ClubBrandKit } from '@/domain'

/** Chrome-only club identity. It is never applied to player kit colours. */
export interface PackBranding {
  source: 'club' | 'default'
  teamName: string
  coachName: string | null
  primaryColor: string
  secondaryColor: string
  /** Inline Data URL (local fallback) or the R2 public URL. */
  logoDataUrl: string | null
  /** Free exports carry a small product watermark; Pro exports never do. */
  watermark: boolean
}

export const DEFAULT_PACK_BRANDING: PackBranding = {
  source: 'default',
  teamName: 'Tactical Genius',
  coachName: null,
  primaryColor: '#0B2419',
  secondaryColor: '#E8C468',
  logoDataUrl: null,
  watermark: false,
}

/**
 * Accepts the persisted brand-kit value rather than trusting its shape. An
 * invalid or missing kit always falls back to the Tactical Genius document
 * chrome, including when older data or a partial import is encountered.
 */
export function resolvePackBranding(
  brandKit: unknown,
  options: { pro?: boolean } = {},
): PackBranding {
  // UI/export callers pass the server-verified entitlement. The permissive
  // default preserves the original document-model API for older callers.
  const pro = options.pro !== false
  if (!pro) return { ...DEFAULT_PACK_BRANDING, watermark: true }
  if (!isValidBrandKit(brandKit)) return { ...DEFAULT_PACK_BRANDING, watermark: false }
  const kit: ClubBrandKit = brandKit
  return {
    source: 'club',
    teamName: kit.teamName.trim(),
    coachName: kit.coachName?.trim() || null,
    primaryColor: kit.primaryColor,
    secondaryColor: kit.secondaryColor,
    logoDataUrl: brandKitLogoSource(kit),
    watermark: false,
  }
}

/** Short monogram used when there is no readable logo. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return 'TG'
  if (words.length >= 2) {
    const first = Array.from(words[0]!)[0] ?? ''
    const second = Array.from(words[1]!)[0] ?? ''
    return `${first}${second}`.toUpperCase()
  }
  return Array.from(words[0]!).slice(0, 2).join('').toUpperCase()
}

const logoCache = new Map<string, Promise<HTMLImageElement | null>>()

function decodeLogo(source: string, crossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    if (crossOrigin) image.crossOrigin = 'anonymous'
    image.src = source
  })
}

/**
 * Browser-only. Decodes a validated PNG data URL and resolves to the image,
 * or to `null` for an absent/unsafe/unreadable logo so callers can draw a
 * monogram instead without failing the export.
 */
export function loadBrandLogoImage(source: string | null | undefined): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null)
  const inline = isBrandLogoDataUrl(source)
  const remote = isBrandLogoUrl(source)
  if (!inline && !remote) return Promise.resolve(null)
  const cached = logoCache.get(source!)
  if (cached) return cached
  const pending = decodeLogo(source!, remote)
  logoCache.set(source!, pending)
  return pending
}
