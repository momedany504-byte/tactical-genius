import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'

export interface SelectOption<T extends string> {
  value: T
  label: string
}

export interface SelectProps<T extends string> {
  label: string
  hideLabel?: boolean
  value: T
  onChange: (value: T) => void
  options: readonly SelectOption<T>[]
  disabled?: boolean
  id?: string
  className?: string
  wrapperClassName?: string
}

export function Select<T extends string>({
  label,
  hideLabel = false,
  value,
  onChange,
  options,
  disabled = false,
  id,
  className,
  wrapperClassName,
}: SelectProps<T>) {
  const { t } = useLanguage()
  const generatedId = useId()
  const selectId = id ?? generatedId

  return (
    <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
      <label
        htmlFor={selectId}
        className={cn('text-[11px] font-semibold text-ink-muted', hideLabel && 'sr-only')}
      >
        {t(label)}
      </label>
      <div className="relative">
        <select
          id={selectId}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as T)}
          className={cn(
            'h-9 w-full appearance-none rounded-lg border border-line bg-canvas/70 ps-3 pe-8 text-[13px] font-medium text-ink transition-colors duration-200 hover:border-line-strong focus:border-turf-400/50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line',
            className,
          )}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle"
          strokeWidth={1.9}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}
