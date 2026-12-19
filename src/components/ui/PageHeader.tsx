import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'

export interface PageHeaderProps {
  eyebrow: string
  title: string
  description: string
  icon?: LucideIcon
  /** Small status elements rendered beside the title (badges, etc.). */
  meta?: ReactNode
  actions?: ReactNode
  className?: string
}

/** Consistent page-level heading block used by planned, error and 404 pages. */
export function PageHeader({
  eyebrow,
  title,
  description,
  icon: Icon,
  meta,
  actions,
  className,
}: PageHeaderProps) {
  const { t } = useLanguage()
  return (
    <header className={cn('tg-rise', className)}>
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0 max-w-2xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-subtle">
            {t(eyebrow)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            {Icon ? (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface/80 text-turf-300">
                <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
            ) : null}
            <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-[2.1rem]">
              {t(title)}
            </h1>
            {meta}
          </div>
          <p className="mt-3 text-pretty text-[13.5px] leading-6 text-ink-muted sm:text-sm">
            {t(description)}
          </p>
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  )
}
