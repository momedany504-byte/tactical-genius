import { LockKeyhole } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'

/** Subtle entry-point marker for a Pro control; the action opens Early Access. */
export function ProBadge({ className }: { className?: string }) {
  const { t } = useLanguage()
  return (
    <span
      data-pro-badge=""
      className={cn('inline-flex items-center gap-1 rounded-full border border-gold-300/30 bg-gold-300/[0.08] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-gold-100', className)}
    >
      <LockKeyhole className="size-2.5" strokeWidth={2} aria-hidden="true" />
      {t('Pro')}
    </span>
  )
}
