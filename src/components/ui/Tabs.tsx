import { useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface TabItem<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
}

export interface TabsProps<T extends string> {
  items: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  /** Unique prefix for tab and panel ids on the page. */
  idPrefix: string
  label: string
  children: ReactNode
  className?: string
}

/**
 * Accessible tab set with automatic activation: Left/Right arrows move between
 * tabs, Home/End jump to the ends, and the active panel is linked via ARIA.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  idPrefix,
  label,
  children,
  className,
}: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null)

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = items.findIndex((item) => item.value === value)
    if (currentIndex < 0) return

    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % items.length
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + items.length) % items.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = items.length - 1
    if (nextIndex === null) return

    event.preventDefault()
    const nextItem = items[nextIndex]
    if (!nextItem) return
    onChange(nextItem.value)
    const nextTab = listRef.current?.querySelector<HTMLButtonElement>(
      `#${CSS.escape(`${idPrefix}-tab-${nextItem.value}`)}`,
    )
    nextTab?.focus()
  }

  return (
    <div className={className}>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-line bg-canvas/60 p-1"
      >
        {items.map((item) => {
          const selected = item.value === value
          const Icon = item.icon
          return (
            <button
              key={item.value}
              id={`${idPrefix}-tab-${item.value}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${item.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.value)}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold transition-colors duration-200',
                selected
                  ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
                  : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
              )}
            >
              {Icon ? <Icon className="size-3.5" strokeWidth={1.9} aria-hidden="true" /> : null}
              {item.label}
            </button>
          )
        })}
      </div>

      {items.map((item) => (
        <div
          key={item.value}
          id={`${idPrefix}-panel-${item.value}`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-${item.value}`}
          hidden={item.value !== value}
          tabIndex={0}
          className="mt-5 outline-none"
        >
          {item.value === value ? children : null}
        </div>
      ))}
    </div>
  )
}
