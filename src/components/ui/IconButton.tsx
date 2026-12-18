import type { ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Accessible name; icon-only controls must always provide one. */
  label: string
  icon: LucideIcon
  variant?: 'ghost' | 'outline'
  size?: 'sm' | 'md'
}

export function IconButton({
  label,
  icon: Icon,
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg transition-colors duration-200 disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' ? 'size-8' : 'size-9',
        variant === 'outline'
          ? 'border border-line bg-surface/70 text-ink-muted hover:border-line-strong hover:text-ink'
          : 'text-ink-muted hover:bg-white/[0.05] hover:text-ink',
        className,
      )}
      {...props}
    >
      <Icon
        className={size === 'sm' ? 'size-4' : 'size-[18px]'}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    </button>
  )
}
