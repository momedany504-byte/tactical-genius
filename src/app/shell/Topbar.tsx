import { useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronDown, FolderKanban, Info, Menu, Route, Ruler } from 'lucide-react'
import { DropdownMenu } from '@/components/ui/DropdownMenu'
import type { DropdownMenuItem } from '@/components/ui/DropdownMenu'
import { IconButton } from '@/components/ui/IconButton'
import { BRAND } from '@/config/brand'
import { getModuleByPath, getNavGroup } from '@/config/modules'
import { AboutBuildDialog } from './AboutBuildDialog'
import { useStudioStore } from '@/store'
import { useProjectStore } from '@/store/projectStore'
import { getCloudSyncSnapshot, subscribeCloudSync } from '@/services/cloud/sync'
import { useLanguage } from '@/services/localization'

interface TopbarProps {
  onOpenNav: () => void
  navOpen: boolean
}

export function Topbar({ onOpenNav, navOpen }: TopbarProps) {
  const location = useLocation()
  const sessionName = useStudioStore((s) => s.session.name)
  const saveStatus = useProjectStore((s) => s.status)
  const cloudSync = useSyncExternalStore(subscribeCloudSync, getCloudSyncSnapshot, getCloudSyncSnapshot)
  const [aboutOpen, setAboutOpen] = useState(false)
  const { language, setLanguage, t } = useLanguage()
  const activeModule = getModuleByPath(location.pathname)
  const groupLabel = activeModule ? getNavGroup(activeModule.group).label : 'Workspace'
  const pageLabel = activeModule?.label ?? 'Page not found'
  const syncDetail = cloudSync.status === 'error' || cloudSync.status === 'conflict' || cloudSync.status === 'offline'
    ? cloudSync.message
    : 'Current session and local save status'

  const buildMenuItems: readonly DropdownMenuItem[] = [
    {
      id: 'about',
      label: 'About this build',
      description: `v${BRAND.version} · ${BRAND.phase}`,
      icon: Info,
      onSelect: () => setAboutOpen(true),
    },
    {
      id: 'formats',
      label: 'Format specifications',
      description: 'Official dimensions and markings',
      icon: Ruler,
      to: '/studio#formats',
    },
    {
      id: 'roadmap',
      label: 'Delivery roadmap',
      description: 'All nine reviewed phases',
      icon: Route,
      to: '/#roadmap',
    },
  ]

  return (
    <>
      <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line/80 bg-canvas/80 px-4 backdrop-blur-xl sm:px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <IconButton
            label="Open navigation"
            icon={Menu}
            className="-ml-1 lg:hidden"
            aria-haspopup="dialog"
            aria-expanded={navOpen}
            aria-controls={navOpen ? 'mobile-navigation' : undefined}
            onClick={onOpenNav}
          />
          <nav aria-label="Breadcrumb" className="min-w-0">
            <ol className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
              <li className="hidden text-ink-subtle sm:block">{t(groupLabel)}</li>
              <li className="hidden text-ink-subtle/50 sm:block" aria-hidden="true">
                /
              </li>
              <li className="min-w-0 truncate font-medium text-ink" aria-current="page">
                {t(pageLabel)}
              </li>
            </ol>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className="hidden items-center gap-2 rounded-full border border-line bg-surface/60 px-3 py-1.5 text-[11px] text-ink-muted xl:inline-flex"
            title={syncDetail}
          >
            <FolderKanban className="size-3.5 text-ink-subtle" strokeWidth={1.8} aria-hidden="true" />
            <span className="max-w-32 truncate">{sessionName}</span>
            <span className="h-3 w-px bg-line" aria-hidden="true" />
            <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-subtle">
              {t(cloudSync.status === 'local' ? saveStatus : cloudSync.status === 'offline' ? 'Offline' : cloudSync.status === 'conflict' ? 'Conflict' : cloudSync.status === 'error' ? 'Sync issue' : cloudSync.status === 'syncing' ? 'Syncing' : 'Synced')}
            </span>
          </span>
          <span className="sr-only" role="status" aria-live="polite">{cloudSync.message}</span>

          <button type="button" onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
            aria-label={language === 'en' ? 'Switch language to Arabic' : 'Switch language to English'}
            className="inline-flex h-9 items-center rounded-lg border border-line bg-surface/70 px-2.5 text-[12px] font-semibold text-ink-muted hover:text-ink">
            {language === 'en' ? 'العربية' : 'English'}
          </button>

          <DropdownMenu
            label="Build menu"
            align="right"
            items={buildMenuItems}
            triggerClassName="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface/70 px-2.5 text-[12px] font-semibold text-ink-muted transition-colors duration-200 hover:border-line-strong hover:text-ink"
            trigger={
              <>
                <Info className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
                <span className="hidden sm:inline">Build</span>
                <ChevronDown className="size-3.5 text-ink-subtle" strokeWidth={2} aria-hidden="true" />
              </>
            }
          />
        </div>
      </header>

      <AboutBuildDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  )
}
