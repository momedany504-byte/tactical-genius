import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useClampedPosition } from '@/hooks/useClampedPosition'

export interface DropdownMenuItem {
  id: string
  label: string
  description?: string
  icon?: LucideIcon
  /** Navigation destination; renders a router link item when present. */
  to?: string
  /** Action for button items. */
  onSelect?: () => void
}

export interface DropdownMenuProps {
  /** Accessible name for the trigger button. */
  label: string
  trigger: ReactNode
  triggerClassName?: string
  items: readonly DropdownMenuItem[]
  align?: 'left' | 'right'
}

export function DropdownMenu({
  label,
  trigger,
  triggerClassName,
  items,
  align = 'right',
}: DropdownMenuProps) {
  const location = useLocation()
  // The menu is tied to the navigation entry that opened it, so completing a
  // navigation (including via a menu link) dismisses it without an effect.
  const [openLocationKey, setOpenLocationKey] = useState<string | null>(null)
  const open = openLocationKey === location.key
  const setOpen = (next: boolean) => setOpenLocationKey(next ? location.key : null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<Array<HTMLElement | null>>([])
  const menuId = useId()
  const { contentRef: menuRef, style: menuStyle } = useClampedPosition<HTMLDivElement>({
    open,
    anchorRef: triggerRef,
    align: align === 'right' ? 'end' : 'start',
    ownerRef: rootRef,
    gap: 8,
  })

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpenLocationKey(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  const focusItem = (index: number) => {
    const count = items.length
    if (count === 0) return
    const normalised = ((index % count) + count) % count
    itemRefs.current[normalised]?.focus()
  }

  const openMenu = (initialIndex: number) => {
    setOpen(true)
    window.requestAnimationFrame(() => focusItem(initialIndex))
  }

  const closeMenu = (restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (open) focusItem(0)
      else openMenu(0)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (open) focusItem(items.length - 1)
      else openMenu(items.length - 1)
    }
  }

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = itemRefs.current.findIndex((element) => element === document.activeElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusItem(currentIndex + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusItem(currentIndex - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusItem(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusItem(items.length - 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const itemClassName =
    'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-ink-muted outline-none transition-colors duration-150 hover:bg-white/[0.05] hover:text-ink focus:bg-white/[0.06] focus:text-ink'

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? closeMenu() : openMenu(0))}
        onKeyDown={handleTriggerKeyDown}
        className={triggerClassName}
      >
        {trigger}
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          style={menuStyle}
          onKeyDown={handleMenuKeyDown}
          className={cn(
            'tg-dropdown-in absolute top-[calc(100%+8px)] z-50 min-w-[236px] overflow-hidden rounded-xl border border-line-strong bg-[#0f1814] p-1.5 shadow-panel',
          )}
        >
          {items.map((item, index) => {
            const Icon = item.icon
            const content = (
              <>
                {Icon ? (
                  <Icon
                    className="mt-0.5 size-4 shrink-0 text-ink-subtle"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                ) : null}
                <span className="min-w-0">
                  <span className="block text-ink">{item.label}</span>
                  {item.description ? (
                    <span className="mt-0.5 block text-[11px] font-normal leading-4 text-ink-subtle">
                      {item.description}
                    </span>
                  ) : null}
                </span>
              </>
            )

            if (item.to) {
              return (
                <Link
                  key={item.id}
                  ref={(node) => {
                    itemRefs.current[index] = node
                  }}
                  to={item.to}
                  role="menuitem"
                  tabIndex={-1}
                  className={itemClassName}
                  onClick={() => {
                    setOpen(false)
                    item.onSelect?.()
                  }}
                >
                  {content}
                </Link>
              )
            }

            return (
              <button
                key={item.id}
                ref={(node) => {
                  itemRefs.current[index] = node
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={itemClassName}
                onClick={() => {
                  setOpen(false)
                  triggerRef.current?.focus()
                  item.onSelect?.()
                }}
              >
                {content}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
