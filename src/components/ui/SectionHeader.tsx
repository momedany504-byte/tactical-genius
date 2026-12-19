import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'

export interface SectionHeaderProps {
  eyebrow?: string
  title: string
  description?: string
  /** id placed on the heading so a parent section can reference it via aria-labelledby. */
  id?: string
  actions?: ReactNode
  headingLevel?: 'h2' | 'h3'
  className?: string
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  id,
  actions,
  headingLevel = 'h2',
  className,
}: SectionHeaderProps) {
  const { t } = useLanguage()
  const Heading = headingLevel
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 max-w-2xl">
        {eyebrow ? (
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-subtle">{t(eyebrow)}</p>
        ) : null}
        <Heading
          id={id}
          className={cn(
            'font-semibold tracking-[-0.025em] text-ink',
            eyebrow ? 'mt-1.5' : undefined,
            headingLevel === 'h2' ? 'text-xl sm:text-[1.4rem]' : 'text-base',
          )}
        >
          {t(title)}
        </Heading>
        {description ? (
          <p className="mt-2 text-[13px] leading-6 text-ink-muted">{t(description)}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
