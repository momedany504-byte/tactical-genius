import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Maximize2, ChevronDown, Info, Menu } from 'lucide-react'
import { DropdownMenu } from '@/components/ui/DropdownMenu'
import type { DropdownMenuItem } from '@/components/ui/DropdownMenu'
import { IconButton } from '@/components/ui/IconButton'
import { BRAND } from '@/config/brand'
import { getModuleByPath, getModuleLabel, getNavGroup } from '@/config/modules'
import { AboutBuildDialog } from './AboutBuildDialog'
import { useLanguage } from '@/services/localization'
import { trackEvent } from '@/lib/analytics'
import { LocalSaveBadge } from '@/features/project-files/LocalSaveStatus'
import { isNativeApp } from '@/lib/api'

interface TopbarProps {
  onOpenNav: () => void
  navOpen: boolean
}

export function Topbar({ onOpenNav, navOpen }: TopbarProps) {
  const location = useLocation()
  const [aboutOpen, setAboutOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const { language, setLanguage, t } = useLanguage()
  const activeModule = getModuleByPath(location.pathname)
  const groupLabel = activeModule ? getNavGroup(activeModule.group).label : 'Workspace'
  const pageLabel = activeModule ? getModuleLabel(activeModule, language) : 'Page not found'

  const toggleFullscreen = () => {
    const next = !fullscreen;
    if (isNativeApp()) {
      const win = (window as any).__TAURI__?.get_current_window?.()
      if (win?.set_fullscreen) {
        win.set_fullscreen(next);
      }
    } else if (typeof document !== 'undefined') {
      const el = document.documentElement;
      if (next) {
        el.requestFullscreen?.();
      } else {
        document.exitFullscreen?.();
      }
    }
    setFullscreen(next);
  };

  const buildMenuItems: readonly DropdownMenuItem[] = [
    {
      id: 'about',
      label: 'About this build',
      description: `v${BRAND.version}`,
      icon: Info,
      onSelect: () => setAboutOpen(true),
    },
  ];

    useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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
          <LocalSaveBadge className="hidden sm:inline-flex" />

          <button type="button" onClick={() => {
            const next = language === 'en' ? 'ar' : 'en'
            setLanguage(next)
            trackEvent('language_changed', { language: next })
          }}
            aria-label={language === 'en' ? 'Switch language to Arabic' : 'Switch language to English'}
            className="inline-flex h-9 items-center rounded-lg border border-line bg-surface/70 px-2.5 text-[12px] font-semibold text-ink-muted hover:text-ink">
            {language === 'en' ? 'العربية' : 'English'}
          </button>

          <IconButton
            label={fullscreen ? 'Exit fullscreen' : 'Toggle fullscreen'}
            icon={Maximize2}
            size="sm"
            onClick={toggleFullscreen}
            aria-pressed={fullscreen}
          />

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
  );
}
