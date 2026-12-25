import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * In-app deep-link handler for installed app windows.
 *
 * Modern Chromium browsers can hand a captured link to an already-running PWA
 * window (`launch_handler.client_mode: ["navigate-existing", "auto"]`). Without
 * interception that would be a full document navigation and all in-memory
 * Studio state would be lost. When the Navigation API is available we
 * intercept the cross-document navigation and let React Router perform a
 * client-side transition instead, keeping unsaved work alive.
 *
 * A focus/visibility fallback also re-syncs the router if a browser updated
 * the window URL without going through React Router (older Chromium builds or
 * link launches that reuse the window).
 */

interface NavigationDestinationLike {
  url?: string
  sameDocument?: boolean
}

interface NavigateEventLike extends Event {
  canIntercept?: boolean
  destination?: NavigationDestinationLike
  intercept?: (options: { handler: () => void | Promise<void> }) => void
}

interface NavigationLike {
  addEventListener: (type: string, listener: (event: NavigateEventLike) => void) => void
  removeEventListener: (type: string, listener: (event: NavigateEventLike) => void) => void
}

function getNavigation(): NavigationLike | null {
  if (typeof window === 'undefined') return null
  const candidate = (window as Window & { navigation?: unknown }).navigation
  if (!candidate || typeof candidate !== 'object') return null
  const navigation = candidate as Partial<NavigationLike>
  if (typeof navigation.addEventListener !== 'function' || typeof navigation.removeEventListener !== 'function') return null
  return navigation as NavigationLike
}

/** Resolves an in-scope, non-API destination URL; returns null for anything else. */
function inAppDestination(rawUrl: string | undefined): URL | null {
  try {
    const url = new URL(rawUrl ?? '', window.location.href)
    if (url.origin !== window.location.origin) return null
    if (url.pathname.startsWith('/api/')) return null
    return url
  } catch {
    return null
  }
}

export function DeepLinkHandler() {
  const navigate = useNavigate()
  const location = useLocation()
  const locationRef = useRef(location)

  useEffect(() => {
    locationRef.current = location
  }, [location])

  useEffect(() => {
    const navigation = getNavigation()
    if (!navigation) return
    const onNavigate = (event: NavigateEventLike) => {
      if (!event.canIntercept || typeof event.intercept !== 'function') return
      const destination = event.destination
      // Same-document navigations already belong to React Router (or the browser, for anchors).
      if (!destination || destination.sameDocument) return
      const url = inAppDestination(destination.url)
      if (!url) return
      event.intercept({
        handler: () => {
          navigate(`${url.pathname}${url.search}${url.hash}`, { replace: true })
        },
      })
    }
    navigation.addEventListener('navigate', onNavigate)
    return () => navigation.removeEventListener('navigate', onNavigate)
  }, [navigate])

  useEffect(() => {
    const syncFromWindowLocation = () => {
      const current = locationRef.current
      const target = `${window.location.pathname}${window.location.search}${window.location.hash}`
      const known = `${current.pathname}${current.search}${current.hash}`
      if (target === known) return
      navigate(target, { replace: true })
    }
    window.addEventListener('focus', syncFromWindowLocation)
    window.addEventListener('pageshow', syncFromWindowLocation)
    document.addEventListener('visibilitychange', syncFromWindowLocation)
    return () => {
      window.removeEventListener('focus', syncFromWindowLocation)
      window.removeEventListener('pageshow', syncFromWindowLocation)
      document.removeEventListener('visibilitychange', syncFromWindowLocation)
    }
  }, [navigate])

  return null
}
