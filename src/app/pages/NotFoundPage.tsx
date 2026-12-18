import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, Compass, Route } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { MODULES } from '@/config/modules'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

const QUICK_LINKS = MODULES.filter((module) =>
  ['dashboard', 'studio', 'sessions', 'formations', 'simulator', 'analyst'].includes(module.id),
)

export function NotFoundPage() {
  useDocumentTitle('Page not found')
  const location = useLocation()

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col justify-center px-5 py-12 sm:px-8 sm:py-16 lg:py-20">
      <div className="tg-rise">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-turf-300">
          Error 404
        </p>
        <h1 className="mt-3 text-balance text-[2.1rem] font-semibold leading-[1.05] tracking-[-0.04em] text-ink sm:text-[2.75rem]">
          This page is off the pitch.
        </h1>
        <p className="mt-4 max-w-xl text-[14px] leading-7 text-ink-muted">
          No route matches{' '}
          <code className="rounded-md border border-line bg-surface/80 px-1.5 py-0.5 font-mono text-[12px] text-ink">
            {location.pathname}
          </code>
          . The address may be mistyped, or the module it belongs to has not been built yet. Every
          route that exists in this build is listed below.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Link to="/" className={getButtonClassName({ variant: 'primary', size: 'md' })}>
            <ArrowLeft className="size-4" strokeWidth={2} aria-hidden="true" />
            Back to dashboard
          </Link>
          <Link to="/#roadmap" className={getButtonClassName({ variant: 'secondary', size: 'md' })}>
            <Route className="size-4" strokeWidth={1.8} aria-hidden="true" />
            View roadmap
          </Link>
        </div>

        <Card className="mt-8 p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <Compass className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
            <h2 className="text-[13.5px] font-semibold text-ink">Existing routes</h2>
          </div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {QUICK_LINKS.map((module) => (
              <li key={module.id}>
                <Link
                  to={module.path}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-line/70 bg-canvas/45 px-3.5 py-3 transition-colors duration-200 hover:border-line-strong hover:bg-surface-raised/70"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold text-ink">
                      {module.label}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10px] text-ink-subtle">
                      {module.path}
                    </span>
                  </span>
                  {module.status === 'planned' ? (
                    <Badge tone="gold" size="sm">
                      Planned
                    </Badge>
                  ) : (
                    <Badge tone="turf" size="sm">
                      Live
                    </Badge>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
