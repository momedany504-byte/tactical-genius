import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { initializeAnalytics, trackPageView } from '@/lib/analytics'

/**
 * Boots GA4 lazily after the first paint (never during the initial render) and
 * reports one manual SPA page view for every pathname change. The zero-delay
 * timeout lets page-level `useDocumentTitle` effects settle first.
 */
export function AnalyticsTracker() {
  const { pathname } = useLocation()

  useEffect(() => {
    initializeAnalytics()
    const id = window.setTimeout(() => trackPageView(pathname, document.title), 0)
    return () => window.clearTimeout(id)
  }, [pathname])

  return null
}
