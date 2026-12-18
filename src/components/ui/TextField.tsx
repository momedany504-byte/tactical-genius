import { useId } from 'react'
import type { InputHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'id' | 'value'> {
  label: string
  hideLabel?: boolean
  value: string
  onChange: (value: string) => void
  hint?: string
  error?: string
  icon?: LucideIcon
  id?: string
  wrapperClassName?: string
}

export function TextField({
  label,
  hideLabel = false,
  value,
  onChange,
  hint,
  error,
  icon: Icon,
  id,
  className,
  wrapperClassName,
  ...props
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined

  return (
    <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
      <label
        htmlFor={inputId}
        className={cn('text-[11px] font-semibold text-ink-muted', hideLabel && 'sr-only')}
      >
        {label}
      </label>
      <div className="relative">
        {Icon ? (
          <Icon
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle"
            strokeWidth={1.9}
            aria-hidden="true"
          />
        ) : null}
        <input
          id={inputId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-9 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink placeholder:text-ink-subtle transition-colors duration-200 hover:border-line-strong focus:border-turf-400/50',
            Icon && 'pl-9',
            error && 'border-red-400/60',
            className,
          )}
          {...props}
        />
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="text-[11px] leading-4 text-red-300">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-[11px] leading-4 text-ink-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
