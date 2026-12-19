import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Children } from 'react'
import { useLanguage } from '@/services/localization'

export type BadgeTone = 'neutral' | 'turf' | 'gold' | 'info' | 'danger'

const TONES: Record<BadgeTone, string> = {
  neutral: 'border-line bg-white/[0.025] text-ink-muted',
  turf: 'border-turf-400/30 bg-turf-400/10 text-turf-100',
  gold: 'border-gold-300/25 bg-gold-300/10 text-gold-200',
  info: 'border-sky-400/25 bg-sky-400/10 text-sky-100',
  danger: 'border-red-400/25 bg-red-400/10 text-red-200',
}

export interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
  icon?: LucideIcon
  size?: 'sm' | 'md'
  className?: string
}

export function Badge({ children, tone = 'neutral', icon: Icon, size = 'md', className }: BadgeProps) {
  const { t } = useLanguage()
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium leading-none',
        size === 'sm' ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]',
        TONES[tone],
        className,
      )}
    >
      {Icon ? <Icon className="size-3" strokeWidth={2.2} aria-hidden="true" /> : null}
      {Children.map(children, (child) => typeof child === 'string' ? t(child) : child)}
    </span>
  )
}
