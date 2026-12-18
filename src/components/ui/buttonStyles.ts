import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BASE =
  'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-colors duration-200 disabled:pointer-events-none disabled:opacity-45'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-turf-400 text-canvas hover:bg-turf-300 active:bg-turf-500',
  secondary:
    'border border-line-strong bg-surface-raised/80 text-ink hover:border-turf-400/35 hover:bg-surface-strong',
  ghost: 'text-ink-muted hover:bg-white/[0.05] hover:text-ink',
  danger: 'bg-red-500 text-white hover:bg-red-400 active:bg-red-600',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-[13px]',
  lg: 'h-11 px-5 text-sm',
}

export interface ButtonStyleOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
}

/** Shared class builder so buttons and router links render identical button styles. */
export function getButtonClassName({
  variant = 'secondary',
  size = 'md',
  className,
}: ButtonStyleOptions = {}): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], className)
}
