import { Link } from 'react-router-dom'
import { ArrowRight, Check, Clock, Lock } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { BRAND } from '@/config/brand'
import { cn } from '@/lib/cn'

type HeroStepState = 'complete' | 'current' | 'planned'

interface HeroStep {
  code: string
  label: string
  state: HeroStepState
  meta: string
}

const HERO_STEPS: readonly HeroStep[] = [
  { code: 'P0', label: 'Architecture & foundation', state: 'complete', meta: 'Complete' },
  { code: 'P1', label: 'UI foundation & dashboard', state: 'complete', meta: 'Complete' },
  { code: 'P2', label: '3D multi-format pitch engine', state: 'complete', meta: 'Complete' },
  { code: 'P3', label: 'Players, squads & formations', state: 'complete', meta: 'Complete' },
  { code: 'P4', label: 'Tactical editing system', state: 'complete', meta: 'Complete' },
  { code: 'P5', label: 'Data & project management', state: 'complete', meta: 'Complete' },
  { code: 'P6', label: 'Match simulation engine', state: 'complete', meta: 'Complete' },
  { code: 'P7', label: 'AI tactical intelligence', state: 'complete', meta: 'Complete' },
  { code: 'P8', label: 'Professional workspace & launch', state: 'current', meta: 'In progress' },
]

const STEP_STYLES: Record<HeroStepState, string> = {
  complete: 'border-line bg-canvas/45',
  current: 'border-turf-400/25 bg-turf-400/[0.07]',
  planned: 'border-line/70 bg-transparent',
}

export function DashboardHero() {
  return (
    <section
      aria-labelledby="dashboard-hero-heading"
      className="tg-rise relative overflow-hidden rounded-3xl border border-line bg-surface/70"
    >
      <div className="tg-hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="tg-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="relative grid gap-8 p-5 sm:p-8 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] xl:items-center xl:gap-10 xl:p-10">
        <div>
          <Badge tone="turf" icon={Check}>
            {BRAND.phase} · {BRAND.phaseLabel} live
          </Badge>

          <h1
            id="dashboard-hero-heading"
            className="mt-5 max-w-[13ch] text-balance text-[2.4rem] font-semibold leading-[1.0] tracking-[-0.042em] text-ink sm:text-5xl xl:text-[3.6rem]"
          >
            Build the plan.{' '}
            <span className="bg-[linear-gradient(100deg,#D9F7E7_0%,#7ADFAB_46%,#2FBF7A_100%)] bg-clip-text text-transparent">
              Read the game.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-pretty text-[14px] leading-7 text-ink-muted sm:text-[15px]">
            Build lineups and tactical plans, rehearse them in the deterministic simulator, and review
            grounded analysis and saved-run performance summaries. Sessions and libraries save locally,
            with JSON backups, PNG export and an optional cloud workspace whose live deployment is still
            being verified.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Link to="/studio" className={getButtonClassName({ variant: 'primary', size: 'md' })}>
              Open Tactical Studio
              <ArrowRight className="size-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link to="/#formats" className={getButtonClassName({ variant: 'secondary', size: 'md' })}>
              Explore format specs
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-ink-subtle">
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-turf-300" strokeWidth={2.2} aria-hidden="true" />
              Phases 0–7 complete
            </span>
            <span className="hidden h-3.5 w-px bg-line sm:block" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              Phase 8 — professional workspace &amp; launch in progress
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-canvas/70 p-4 backdrop-blur-sm sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">
              Build progress
            </p>
            <span className="font-mono text-[10px] text-turf-300">v{BRAND.version}</span>
          </div>

          <ol className="mt-4 space-y-2.5">
            {HERO_STEPS.map((step) => (
              <li
                key={step.code}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5',
                  STEP_STYLES[step.state],
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {step.state === 'complete' ? (
                    <Check className="size-4 shrink-0 text-turf-300" strokeWidth={2.2} aria-hidden="true" />
                  ) : step.state === 'current' ? (
                    <span className="relative flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
                      <span className="absolute size-2 rounded-full bg-turf-400/40" />
                      <span className="relative size-2 rounded-full bg-turf-300" />
                    </span>
                  ) : (
                    <Lock className="size-3.5 shrink-0 text-ink-subtle" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  <span className="min-w-0">
                    <span className="block font-mono text-[9.5px] tracking-[0.14em] text-ink-subtle">
                      {step.code}
                    </span>
                    <span
                      className={cn(
                        'block truncate text-[12.5px] font-medium',
                        step.state === 'planned' ? 'text-ink-muted' : 'text-ink',
                      )}
                    >
                      {step.label}
                    </span>
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 text-right font-mono text-[9.5px] uppercase tracking-[0.1em]',
                    step.state === 'current'
                      ? 'text-turf-200'
                      : step.state === 'complete'
                        ? 'text-ink-subtle'
                        : 'text-ink-subtle',
                  )}
                >
                  {step.meta}
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line/70 pt-4">
            <span className="text-[11px] leading-4 text-ink-subtle">
              One phase at a time. Every phase reviewed.
            </span>
            <Link
              to="/#roadmap"
              className="inline-flex shrink-0 items-center gap-1 rounded text-[11.5px] font-semibold text-turf-200 transition-colors hover:text-turf-100"
            >
              Roadmap
              <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
