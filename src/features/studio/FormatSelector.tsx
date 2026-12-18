import { MATCH_FORMAT_IDS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { cn } from '@/lib/cn'

const FORMAT_LABELS: Record<MatchFormatId, string> = {
  '11-a-side': '11-a-side',
  '7-a-side': '7-a-side',
  '5-a-side': 'Futsal',
}

interface FormatSelectorProps {
  value: MatchFormatId
  onChange: (format: MatchFormatId) => void
  className?: string
}

/** Segmented control that activates a format workspace without reloading the 3D canvas. */
export function FormatSelector({ value, onChange, className }: FormatSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Match format"
      data-format-selector=""
      className={cn(
        'inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-line bg-canvas/60 p-1',
        className,
      )}
    >
      {MATCH_FORMAT_IDS.map((format) => {
        const active = format === value
        return (
          <button
            key={format}
            type="button"
            aria-pressed={active}
            data-format={format}
            onClick={() => onChange(format)}
            className={cn(
              'inline-flex h-8 items-center rounded-lg px-3 text-[12px] font-semibold transition-colors duration-200',
              active
                ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
                : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
            )}
          >
            {FORMAT_LABELS[format]}
          </button>
        )
      })}
    </div>
  )
}
