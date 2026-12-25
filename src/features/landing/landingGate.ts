import { roomIdFromInput } from '@/features/live-lecture/protocol'

/**
 * Query keys that identify an incoming deep / invite link. They must always
 * bypass the marketing landing page, even for anonymous visitors.
 */
export const DEEP_LINK_QUERY_KEYS = ['live', 'room', 'code', 'invite', 'tactic', 'share'] as const

export interface RootRouteState {
  pathname: string
  search?: string
  signedIn: boolean
  standalone: boolean
}

/** True when the URL carries a link that belongs to a specific in-app screen. */
export function hasDeepLinkParams(search: string): boolean {
  const params = new URLSearchParams(search)
  return DEEP_LINK_QUERY_KEYS.some((key) => params.has(key))
}

/**
 * Normalises a shared link that landed on the site root into the screen it
 * targets. Returns `null` when the root URL is ordinary marketing traffic.
 *
 * - `?live=` / `?room=` / `?code=`  -> the Live Lecture room
 * - `?invite=`                      -> the workspace invitation acceptance
 * - `?tactic=` / `?share=`          -> the Tactical Studio, query intact
 */
export function resolveRootDeepLink(search: string, hash = ''): string | null {
  const params = new URLSearchParams(search)

  const rawRoom = params.get('live') ?? params.get('room') ?? params.get('code')
  if (rawRoom !== null) {
    const room = roomIdFromInput(rawRoom)
    return room ? `/live-lecture?live=${encodeURIComponent(room)}` : '/live-lecture'
  }

  const invite = params.get('invite')
  if (invite) return `/workspace?invite=${encodeURIComponent(invite)}`

  if (params.has('tactic') || params.has('share')) return `/studio${search}${hash}`

  return null
}

/** The dedicated legal pages always stand alone and never pass through the landing gate. */
export function isLegalPath(pathname: string): boolean {
  return pathname === '/privacy' || pathname === '/terms'
}

/**
 * Smart landing bypass:
 * - signed-in users go straight to the workspace dashboard
 * - installed (standalone / window-controls-overlay) apps skip marketing too
 * - deep/invite links and every non-root route (studio, live lecture,
 *   workspace invitation, /privacy, /terms …) are never blocked
 * - only anonymous, non-installed visitors at a clean `/` see the landing page
 */
export function shouldShowLandingPage(state: RootRouteState): boolean {
  const pathname = state.pathname || '/'
  if (pathname !== '/') return false
  if (state.signedIn || state.standalone) return false
  if (isLegalPath(pathname)) return false
  const search = state.search ?? ''
  if (hasDeepLinkParams(search)) return false
  if (resolveRootDeepLink(search)) return false
  return true
}
