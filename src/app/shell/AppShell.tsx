import { UpdateBanner } from '@/components/layout/UpdateBanner'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { BRAND } from '@/config/brand'
import { useLanguage } from '@/services/localization'
import { MobileNav } from './MobileNav'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { LocalSaveWarning } from '@/features/project-files/LocalSaveStatus'

const SIDEBAR_STORAGE_KEY = 'tg:ui:sidebar-collapsed'

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function AppShell() {
  const location = useLocation()
  const { t } = useLanguage()
  // The drawer remembers which pathname opened it, so any completed navigation
  // automatically dismisses it without an extra synchronisation effect.
  const [mobileOpenPath, setMobileOpenPath] = useState<string | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed)
  const mobileOpen = mobileOpenPath === location.pathname
  const mainRef = useRef<HTMLElement>(null)
  // Comparing navigation keys rather than "first render" keeps initial-load
  // focus untouched even when StrictMode double-invokes effects in development.
  const lastHandledKey = useRef(location.key)

  const openMobileNav = () => setMobileOpenPath(location.pathname)
  const closeMobileNav = () => setMobileOpenPath(null)

  // Scroll to top (or to a hash target) and move focus to main after client-side navigation.
  useEffect(() => {
    const isInitialLocation = lastHandledKey.current === location.key
    lastHandledKey.current = location.key

    const hashTarget =
      location.hash.length > 1
        ? document.getElementById(decodeURIComponent(location.hash.slice(1)))
        : null

    if (hashTarget) {
      hashTarget.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      })
    } else {
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    }

    if (!isInitialLocation) {
      mainRef.current?.focus({ preventScroll: true })
    }
  }, [location.pathname, location.hash, location.key])

  const handleToggleCollapsed = () => {
    setSidebarCollapsed((current) => {
      const next = !current
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Preference persistence is best-effort only.
      }
      return next
    })
  }

  const handleSkipToMain = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    const main = mainRef.current
    if (!main) return
    main.focus({ preventScroll: true })
    main.scrollIntoView({ block: 'start' })
  }

  const shareApp = async () => {
    const url = `${window.location.origin}/`
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: BRAND.name, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    await navigator.clipboard?.writeText(url)
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink lg:flex">
      <a
        href="#main-content"
        onClick={handleSkipToMain}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[110] focus:rounded-lg focus:bg-turf-400 focus:px-4 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-canvas"
      >
        Skip to main content
      </a>

      <Sidebar collapsed={sidebarCollapsed} onToggleCollapsed={handleToggleCollapsed} />
      <MobileNav open={mobileOpen} onClose={closeMobileNav} />

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <Topbar onOpenNav={openMobileNav} navOpen={mobileOpen} />
        <LocalSaveWarning />

        <UpdateBanner />
        <main
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 flex-1 scroll-mt-16 outline-none"
        >
          <Outlet />
        </main>

        <footer className="border-t border-line/70 px-5 py-5 sm:px-8 lg:px-10">
          <div className="mx-auto flex max-w-[1240px] flex-col gap-1.5 text-[11px] text-ink-subtle sm:flex-row sm:items-center sm:justify-between">
            <span>
              © 2026 <bdi>{BRAND.name}</bdi>
            </span>
            {/* The platform is free: the footer keeps the legal links, the Share App action and the version. */}
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link to="/privacy" className="transition-colors hover:text-ink">
                {t('Privacy Policy')}
              </Link>
              <Link to="/terms" className="transition-colors hover:text-ink">
                {t('Terms of Service')}
              </Link>
              <button type="button" onClick={() => void shareApp()} className="transition-colors hover:text-ink">
                {t('Share App')}
              </button>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em]">
                v{BRAND.version}
              </span>
            </span>
          </div>
        </footer>
      </div>
    </div>
  )
}
