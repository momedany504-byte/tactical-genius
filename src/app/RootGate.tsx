import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { resolveRootDeepLink } from '@/features/landing/landingGate'

/**
 * Normalises root-level deep links (invites, shared tactics) before the
 * workspace renders. There is no marketing/login gate on `/`: local-first
 * visitors open the Dashboard directly.
 */
export function RootGate() {
  const location = useLocation()
  // Only URLs that actually landed on the site root are normalised here. On a
  // real target route (for example `/workspace?invite=…`) the same query string
  // must be left untouched or the redirect would loop back to the current location.
  const deepLinkTarget = location.pathname === '/'
    ? resolveRootDeepLink(location.search, location.hash)
    : null

  if (deepLinkTarget) return <Navigate to={deepLinkTarget} replace />

  return <Outlet />
}
