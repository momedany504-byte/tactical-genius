import type { ISODateString } from './common.js'

export const BRAND_KIT_NAME_MAX = 120
export const BRAND_KIT_COACH_MAX = 120
/** Downscaled 256×256 PNG Data URLs are small; cap the serialized value defensively. */
export const MAX_BRAND_LOGO_DATA_URL = 600_000

export const BRAND_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export const BRAND_LOGO_MAX_SOURCE_BYTES = 10 * 1024 * 1024
export const BRAND_LOGO_MAX_DIMENSION = 256

export interface ClubBrandKit {
  teamName: string
  primaryColor: string
  secondaryColor: string
  coachName?: string
  /** Always a Canvas-downscaled PNG Data URL — raw SVG is never stored. */
  logoDataUrl?: string | null
  updatedAt: ISODateString
}

const HEX = /^#[0-9a-f]{6}$/i
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/

export function isBrandHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value)
}

/** Only PNG Data URLs (never SVG, remote URLs or HTML) may be persisted. */
export function isBrandLogoDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_BRAND_LOGO_DATA_URL && PNG_DATA_URL.test(value)
}

/** Runtime boundary for the Settings form and project import. */
export function isValidBrandKit(value: unknown): value is ClubBrandKit {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const kit = value as Record<string, unknown>
  if (typeof kit.teamName !== 'string' || kit.teamName.trim().length === 0 || kit.teamName.length > BRAND_KIT_NAME_MAX) return false
  if (!isBrandHexColor(kit.primaryColor) || !isBrandHexColor(kit.secondaryColor)) return false
  if (kit.coachName !== undefined && (typeof kit.coachName !== 'string' || kit.coachName.length > BRAND_KIT_COACH_MAX)) return false
  if (kit.logoDataUrl !== undefined && kit.logoDataUrl !== null && !isBrandLogoDataUrl(kit.logoDataUrl)) return false
  if (typeof kit.updatedAt !== 'string' || !Number.isFinite(Date.parse(kit.updatedAt))) return false
  return true
}

export function emptyBrandKit(now: ISODateString = new Date().toISOString()): ClubBrandKit {
  return { teamName: '', primaryColor: '#2FBF7A', secondaryColor: '#0B1F16', coachName: '', logoDataUrl: null, updatedAt: now }
}
