import { cn } from '@/lib/cn'
import { SidebarContent } from './SidebarContent'

interface SidebarProps {
  collapsed: boolean
  onToggleCollapsed: () => void
}

/** Persistent desktop navigation rail; becomes a Sheet drawer below the lg breakpoint. */
export function Sidebar({ collapsed, onToggleCollapsed }: SidebarProps) {
  return (
    <aside
      data-sidebar=""
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 border-r border-line/80 bg-surface/55 backdrop-blur-xl transition-[width] duration-300 lg:flex lg:flex-col',
        collapsed ? 'w-[76px]' : 'w-[268px]',
      )}
    >
      <SidebarContent
        variant="desktop"
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
      />
    </aside>
  )
}
