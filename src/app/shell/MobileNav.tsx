import { Sheet } from '@/components/ui/Sheet'
import { SidebarContent } from './SidebarContent'

interface MobileNavProps {
  open: boolean
  onClose: () => void
}

export function MobileNav({ open, onClose }: MobileNavProps) {
  return (
    <Sheet open={open} onClose={onClose} labelledBy="mobile-nav-title" id="mobile-navigation">
      <SidebarContent variant="mobile" titleId="mobile-nav-title" onNavigate={onClose} onClose={onClose} />
    </Sheet>
  )
}
