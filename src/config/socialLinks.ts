/**
 * Single source of truth for Tactical Genius social profiles and contact
 * details. Paste the real URLs/addresses below; anything left empty is hidden
 * from the site automatically — no dead `#` links are ever rendered.
 *
 * Examples:
 *   YouTube    https://www.youtube.com/@tacticalgenius
 *   WhatsApp   https://wa.me/201234567890  (or just the digits: 201234567890)
 *   Instagram  https://www.instagram.com/tacticalgenius
 *   X          https://x.com/tacticalgenius
 */

export type SocialPlatform =
  | 'youtube'
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'x'
  | 'discord'
  | 'telegram'
  | 'reddit'

export interface LocalisedLabel {
  en: string
  ar: string
}

export interface SocialLinkConfig {
  platform: SocialPlatform
  /** Human-readable platform name used for labels and analytics. */
  name: string
  /** Full profile URL. Leave empty to hide this platform everywhere. */
  url: string
  /** Localised accessible label for the icon-only link. */
  ariaLabel: LocalisedLabel
}

export interface ContactConfig {
  /** Support email address. Leave empty to hide email links. */
  email: string
  /** Numeric WhatsApp number or a full https://wa.me/... link. Leave empty to hide WhatsApp links. */
  whatsapp: string
}

/** The nine supported platforms — LinkedIn is intentionally not part of the brand footer. */
export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  'youtube',
  'whatsapp',
  'instagram',
  'facebook',
  'tiktok',
  'x',
  'discord',
  'telegram',
  'reddit',
]

export const SOCIAL_LINKS: readonly SocialLinkConfig[] = [
  {
    platform: 'youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com/channel/UCAsn7cHQDLgEL7Mvi99TkYw',
    ariaLabel: { en: 'Tactical Genius on YouTube', ar: 'Tactical Genius على يوتيوب' },
  },
  {
    platform: 'whatsapp',
    name: 'WhatsApp',
    url: 'https://wa.me/201091796005',
    ariaLabel: { en: 'Tactical Genius on WhatsApp', ar: 'Tactical Genius على واتساب' },
  },
  {
    platform: 'instagram',
    name: 'Instagram',
    url: '',
    ariaLabel: { en: 'Tactical Genius on Instagram', ar: 'Tactical Genius على إنستغرام' },
  },
  {
    platform: 'facebook',
    name: 'Facebook',
    url: 'https://www.facebook.com/profile.php?id=61598027134517',
    ariaLabel: { en: 'Tactical Genius on Facebook', ar: 'Tactical Genius على فيسبوك' },
  },
  {
    platform: 'tiktok',
    name: 'TikTok',
    url: 'https://www.tiktok.com/@tactical__genius',
    ariaLabel: { en: 'Tactical Genius on TikTok', ar: 'Tactical Genius على تيك توك' },
  },
  {
    platform: 'x',
    name: 'X',
    url: 'https://x.com/TacticallGenius',
    ariaLabel: { en: 'Tactical Genius on X', ar: 'Tactical Genius على منصة X' },
  },
  {
    platform: 'discord',
    name: 'Discord',
    url: 'https://discord.gg/VPF33ZDBtP',
    ariaLabel: { en: 'Join Tactical Genius on Discord', ar: 'انضم إلى Tactical Genius على ديسكورد' },
  },
  {
    platform: 'telegram',
    name: 'Telegram',
    url: '',
    ariaLabel: { en: 'Tactical Genius on Telegram', ar: 'Tactical Genius على تيليجرام' },
  },
  {
    platform: 'reddit',
    name: 'Reddit',
    url: 'https://www.reddit.com/user/Tactical_Genius_/',
    ariaLabel: { en: 'Tactical Genius on Reddit', ar: 'Tactical Genius على ريديت' },
  },
]

export const CONTACT_INFO: ContactConfig = {
  email: 'momedany504@gmail.com',
  whatsapp: '201091796005',
}

export interface ActiveSocialLink extends SocialLinkConfig {
  /** Validated, display-ready URL. */
  href: string
}

export type ContactKind = 'email' | 'whatsapp'

export interface ContactLink {
  kind: ContactKind
  href: string
  /** Localisation key for the visible label. */
  label: 'Email' | 'WhatsApp'
}

/**
 * Accepts either a complete http(s) URL or a bare domain/handle path, returning
 * a safely normalised https URL. Anything else (javascript:, data:, mailto: in
 * a social slot, or an empty value) is rejected so a bad config can never turn
 * into an unsafe or dead link.
 */
export function normalizeExternalUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    if (!parsed.hostname) return null
    return parsed.toString()
  } catch {
    return null
  }
}

/** The configured, safe social links only. Empty or invalid entries stay hidden. */
export function getActiveSocialLinks(links: readonly SocialLinkConfig[] = SOCIAL_LINKS): ActiveSocialLink[] {
  const active: ActiveSocialLink[] = []
  const seen = new Set<SocialPlatform>()
  for (const link of links) {
    if (seen.has(link.platform)) continue
    const href = normalizeExternalUrl(link.url)
    if (!href) continue
    seen.add(link.platform)
    active.push({ ...link, href })
  }
  return active
}

/** Contact links derived from the central config; empty entries are omitted. */
export function getContactLinks(config: ContactConfig = CONTACT_INFO): ContactLink[] {
  const contacts: ContactLink[] = []
  const email = config.email.trim()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    contacts.push({ kind: 'email', href: `mailto:${email}`, label: 'Email' })
  }
  const whatsapp = config.whatsapp.trim()
  if (whatsapp) {
    const direct = /^[a-z][a-z0-9+.-]*:/i.test(whatsapp) ? normalizeExternalUrl(whatsapp) : null
    const digits = whatsapp.replace(/\D/g, '')
    if (direct) contacts.push({ kind: 'whatsapp', href: direct, label: 'WhatsApp' })
    else if (digits.length >= 7) contacts.push({ kind: 'whatsapp', href: `https://wa.me/${digits}`, label: 'WhatsApp' })
  }
  return contacts
}

/** WhatsApp wins for the compact "Contact Us" footer link, then email. */
export function getPrimaryContactLink(config: ContactConfig = CONTACT_INFO): ContactLink | null {
  const contacts = getContactLinks(config)
  return contacts.find((contact) => contact.kind === 'whatsapp') ?? contacts[0] ?? null
}
