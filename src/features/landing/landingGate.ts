/**
 * Root-level deep-link normalisation.
 *
 * Tactical Genius is local-first: every ordinary visit to `/` opens the local
 * Dashboard directly, with no landing gate, login redirect or onboarding step.
 * Only links that explicitly target an in-app screen are normalised here.
 */
export const DEEP_LINK_QUERY_KEYS = ['invite', 'tactic', 'share'] as const

/** True when the URL carries a link that belongs to a specific in-app screen. */
export function hasDeepLinkParams(search: string): boolean {
  const params = new URLSearchParams(search)
  return DEEP_LINK_QUERY_KEYS.some((key) => params.has(key))
}

/**
 * Normalises a shared link that landed on the site root into the screen it
 * targets. Returns `null` for ordinary root traffic, which opens the Dashboard.
 *
 * - `?invite=`    -> the workspace invitation acceptance
 * - `?tactic=` or `?share=` -> the Tactical Studio, query intact
 */
export function resolveRootDeepLink(search: string, hash = ''): string | null {
  const params = new URLSearchParams(search)
  const invite = params.get('invite')
  if (invite) return `/workspace?invite=${encodeURIComponent(invite)}`
  if (params.has('tactic') || params.has('share')) return `/studio${search}${hash}`
  return null
}

/** Dedicated legal pages that stand alone outside the workspace shell. */
export function isLegalPath(pathname: string): boolean {
  return pathname === '/privacy' || pathname === '/terms' || pathname === '/refund'
}

/** The marketing page lives at /welcome and never gates the workspace root. */
export const LANDING_PATH = '/welcome'
