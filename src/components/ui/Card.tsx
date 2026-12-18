import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

/** Base surface for dashboard panels and grouped content. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-line bg-surface/75', className)} {...props} />
}
