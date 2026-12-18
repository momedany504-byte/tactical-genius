import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  className?: string
  compact?: boolean
}

/** Honest placeholder for areas with no real data yet. Never fills space with fabricated content. */
export function EmptyState({ icon: Icon, title, description, action, className, compact = false }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong/70 bg-canvas/35 text-center',
        compact ? 'px-4 py-6' : 'px-5 py-8 sm:px-6 sm:py-10',
        className,
      )}
    >
      <span className="flex size-11 items-center justify-center rounded-xl border border-line bg-surface/80 text-turf-300">
        <Icon className="size-5" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</h3>
      <p className="mt-1.5 max-w-md text-[13px] leading-6 text-ink-muted">{description}</p>
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}
