import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Construction,
  Lock,
  Route,
  ShieldCheck,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { getNavGroup, PLANNED_MODULES } from '@/config/modules'
import { ROADMAP_PHASES } from '@/config/roadmap'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

interface PlannedModulePageProps {
  moduleId: string
}

/**
 * Honest preview page for a module that is not built yet. It explains what the
 * module will do, which phase delivers it and what already exists underneath —
 * without rendering fake controls, placeholder charts or sample data.
 */
export function PlannedModulePage({ moduleId }: PlannedModulePageProps) {
  const module = PLANNED_MODULES.find((candidate) => candidate.id === moduleId)
  useDocumentTitle(module ? `${module.label} (Planned)` : 'Planned module')

  if (!module) {
    return (
      <div className="mx-auto w-full max-w-[1240px] px-5 py-10 sm:px-8 lg:px-10">
        <PageHeader
          eyebrow="Unavailable"
          title="Module not found"
          description="That planned module is not part of the published roadmap."
          actions={
            <Link to="/" className={getButtonClassName({ variant: 'primary', size: 'md' })}>
              Back to dashboard
            </Link>
          }
        />
      </div>
    )
  }

  const Icon = module.icon
  const groupLabel = getNavGroup(module.group).label
  const phaseNumber = module.targetPhase?.replace(/[^0-9]/g, '') ?? ''
  const roadmapPhase = ROADMAP_PHASES.find((phase) => String(phase.phase) === phaseNumber)
  const plannedIndex = PLANNED_MODULES.findIndex((candidate) => candidate.id === module.id)
  const previous = PLANNED_MODULES[(plannedIndex - 1 + PLANNED_MODULES.length) % PLANNED_MODULES.length]
  const next = PLANNED_MODULES[(plannedIndex + 1) % PLANNED_MODULES.length]

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow={`${groupLabel} · Planned module`}
          title={module.label}
          description={module.summary}
          icon={Icon}
          meta={
            <Badge tone="gold" icon={Lock}>
              Planned · {module.targetPhase}
            </Badge>
          }
          actions={
            <Link to="/" className={getButtonClassName({ variant: 'secondary', size: 'md' })}>
              <ArrowLeft className="size-4" strokeWidth={1.9} aria-hidden="true" />
              Dashboard
            </Link>
          }
        />

        {/* Honest status notice */}
        <section
          aria-labelledby="planned-status-heading"
          className="tg-rise tg-rise-2 rounded-2xl border border-gold-300/25 bg-[linear-gradient(120deg,rgba(232,196,104,0.09),rgba(12,18,16,0.4)_55%)] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-gold-300/25 bg-gold-300/10 text-gold-200">
              <Construction className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="planned-status-heading"
                  className="text-[15px] font-semibold tracking-[-0.015em] text-ink"
                >
                  Not built yet — arriving in {module.targetPhase}
                </h2>
                <Badge tone="neutral" size="sm">
                  Not interactive
                </Badge>
              </div>
              <p className="mt-2 max-w-3xl text-[13px] leading-6 text-ink-muted">{module.notYet}</p>
            </div>
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:items-start">
          <Card className="tg-rise tg-rise-3 p-5 sm:p-6">
            <SectionHeader
              eyebrow="Scope"
              title="What this module will deliver"
              headingLevel="h2"
              description={`Committed scope for ${module.targetPhase}, delivered and reviewed as one gated phase.`}
            />
            <ol className="mt-5 space-y-3">
              {(module.highlights ?? []).map((item, index) => (
                <li
                  key={item}
                  className="flex items-start gap-3 rounded-xl border border-line/70 bg-canvas/40 px-4 py-3.5"
                >
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-turf-400/25 bg-turf-400/10 font-mono text-[10px] font-semibold text-turf-200">
                    {index + 1}
                  </span>
                  <span className="text-[13px] leading-6 text-ink-muted">{item}</span>
                </li>
              ))}
            </ol>
          </Card>

          <div className="grid gap-5">
            <Card className="tg-rise tg-rise-4 p-5 sm:p-6">
              <SectionHeader
                eyebrow="Phase 0 foundation"
                title="Already in place"
                headingLevel="h2"
                className="[&_h2]:text-base"
              />
              <ul className="mt-4 space-y-3">
                {(module.foundation ?? []).map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-[12.5px] leading-5 text-ink-muted">
                    <ShieldCheck
                      className="mt-0.5 size-4 shrink-0 text-turf-300"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-line/70 pt-4 text-[11.5px] leading-5 text-ink-subtle">
                These building blocks are implemented, unit-tested and waiting for the interface
                delivered in {module.targetPhase}.
              </p>
            </Card>

            {roadmapPhase ? (
              <Card className="p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">
                    On the roadmap
                  </p>
                  <Badge tone="neutral" size="sm" icon={Clock}>
                    {roadmapPhase.code}
                  </Badge>
                </div>
                <h2 className="mt-2.5 text-[15px] font-semibold tracking-[-0.015em] text-ink">
                  {roadmapPhase.title}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-5 text-ink-muted">{roadmapPhase.scope}</p>
                <p className="mt-3 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-subtle">
                  {roadmapPhase.targetLabel}
                </p>
              </Card>
            ) : null}
          </div>
        </div>

        {/* Previous / next planned module navigation */}
        <nav aria-label="Browse planned modules" className="grid gap-3 sm:grid-cols-2">
          {previous ? (
            <PlannedSiblingLink
              direction="previous"
              label={previous.label}
              phase={previous.targetPhase ?? ''}
              to={previous.path}
            />
          ) : null}
          {next ? (
            <PlannedSiblingLink
              direction="next"
              label={next.label}
              phase={next.targetPhase ?? ''}
              to={next.path}
            />
          ) : null}
        </nav>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link to="/#roadmap" className={getButtonClassName({ variant: 'secondary', size: 'md' })}>
            <Route className="size-4" strokeWidth={1.8} aria-hidden="true" />
            View full roadmap
          </Link>
          <Link to="/" className={getButtonClassName({ variant: 'ghost', size: 'md' })}>
            Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  )
}

interface PlannedSiblingLinkProps {
  direction: 'previous' | 'next'
  label: string
  phase: string
  to: string
}

function PlannedSiblingLink({ direction, label, phase, to }: PlannedSiblingLinkProps) {
  const isNext = direction === 'next'
  return (
    <Link
      to={to}
      className="group flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface/60 px-4 py-4 transition-colors duration-200 hover:border-line-strong hover:bg-surface-raised/80"
    >
      {isNext ? null : (
        <ArrowLeft
          className="size-4 shrink-0 text-ink-subtle transition-colors group-hover:text-ink"
          strokeWidth={1.9}
          aria-hidden="true"
        />
      )}
      <span className={isNext ? 'min-w-0' : 'min-w-0 flex-1'}>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-subtle">
          {isNext ? 'Next planned module' : 'Previous planned module'}
        </span>
        <span className="mt-1 block truncate text-[13.5px] font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-subtle">
          Planned · {phase}
        </span>
      </span>
      {isNext ? (
        <ArrowRight
          className="size-4 shrink-0 text-ink-subtle transition-colors group-hover:text-ink"
          strokeWidth={1.9}
          aria-hidden="true"
        />
      ) : null}
    </Link>
  )
}
