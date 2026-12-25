import { useSyncExternalStore } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { LandingPage } from '@/features/landing/LandingPage'
import { resolveRootDeepLink, shouldShowLandingPage } from '@/features/landing/landingGate'
import { useStandaloneMode } from '@/hooks/useStandaloneMode'
import { readCloudSession, subscribeCloudSession } from '@/services/cloud/client'

const getSignedInSnapshot = (): boolean => readCloudSession() !== null
const getServerSignedInSnapshot = (): boolean => false

/**
 * The only place that decides whether `/` is marketing or workspace. It
 * redirects root-level deep links (room codes, invites, shared tactics) to
 * their real screen before any landing content can render.
 */
export function RootGate() {
  const location = useLocation()
  const signedIn = useSyncExternalStore(
    subscribeCloudSession,
    getSignedInSnapshot,
    getServerSignedInSnapshot,
  )
  const standalone = useStandaloneMode()
  // Only URLs that actually landed on the site root are normalised here. On a
  // real target route (for example `/live-lecture?live=…` or
  // `/workspace?invite=…`) the same query string must be left untouched or the
  // redirect would loop back to the current location.
  const deepLinkTarget = location.pathname === '/'
    ? resolveRootDeepLink(location.search, location.hash)
    : null

  if (deepLinkTarget) return <Navigate to={deepLinkTarget} replace />

  if (
    shouldShowLandingPage({
      pathname: location.pathname,
      search: location.search,
      signedIn,
      standalone,
    })
  ) {
    return <LandingPage />
  }

  return <Outlet />
}
