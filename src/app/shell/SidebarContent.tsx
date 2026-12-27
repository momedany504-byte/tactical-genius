import { useSyncExternalStore } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { IconButton } from '@/components/ui/IconButton'
import { Tooltip } from '@/components/ui/Tooltip'
import { BRAND } from '@/config/brand'
import { getModuleLabel, NAV_SECTIONS } from '@/config/modules'
import type { ModuleDefinition } from '@/config/modules'
import { cn } from '@/lib/cn'
import { readCloudSession, subscribeCloudSession } from '@/services/cloud/client'
import { useLanguage } from '@/services/localization'
import { CLOUD_SYNC_MODE } from '@/config/features'

interface SidebarContentProps {
  variant: 'desktop' | 'mobile'
  collapsed?: boolean
  onNavigate?: () => void
  onClose?: () => void
  titleId?: string
  onToggleCollapsed?: () => void
}

export function SidebarContent({
  variant,
  collapsed = false,
  onNavigate,
  onClose,
  titleId,
  onToggleCollapsed,
}: SidebarContentProps) {
  const { t } = useLanguage()
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  const isMobile = variant === 'mobile'
  const isCollapsed = !isMobile && collapsed

  return (
    <div className="flex h-full min-h-0 flex-col">
      {isMobile && titleId ? (
        <h2 id={titleId} className="sr-only">
          Navigation menu
        </h2>
      ) : null}

      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-line/80',
          isCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-4',
        )}
      >
        <Link
          to="/"
          onClick={onNavigate}
          aria-label={isCollapsed ? 'Tactical Genius — Dashboard' : undefined}
          className="flex min-w-0 items-center gap-2.5 rounded-lg"
        >
          <BrandMark className="h-9 w-9 shrink-0" />
          {isCollapsed ? null : (
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-bold tracking-[0.2em] text-ink">
                TACTICAL <span className="text-turf-300">GENIUS</span>
              </span>
              <span className="mt-0.5 block truncate text-[9px] font-medium uppercase tracking-[0.22em] text-ink-subtle">
                {t('Football Intelligence')}
              </span>
            </span>
          )}
        </Link>

        {isMobile && onClose ? (
          <IconButton
            label="Close navigation"
            icon={X}
            size="sm"
            onClick={onClose}
            data-autofocus
            className="-mr-1"
          />
        ) : null}

        {!isMobile && !isCollapsed && onToggleCollapsed ? (
          <Tooltip content="Collapse sidebar" side="bottom">
            <IconButton
              label="Collapse sidebar"
              icon={PanelLeftClose}
              size="sm"
              onClick={onToggleCollapsed}
              className="-mr-1"
            />
          </Tooltip>
        ) : null}
      </div>

      {!isMobile && isCollapsed && onToggleCollapsed ? (
        <div className="flex shrink-0 justify-center px-2 pt-3">
          <Tooltip content="Expand sidebar" side="right">
            <IconButton
              label="Expand sidebar"
              icon={PanelLeftOpen}
              size="sm"
              onClick={onToggleCollapsed}
            />
          </Tooltip>
        </div>
      ) : null}

      <nav aria-label="Primary" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4">
        <div className="mb-4 grid gap-1">
          {session ? (
            <NavLink to="/workspace" aria-label={t('Account & workspace')} title={isCollapsed ? t('Account & workspace') : undefined} onClick={onNavigate} className="flex h-10 items-center gap-3 rounded-xl border border-turf-400/25 bg-turf-400/[0.06] px-3 text-[13px] font-semibold text-turf-100">
              <span aria-hidden="true">●</span><span className={isCollapsed ? 'sr-only' : ''}>{t('Account & workspace')}</span>
            </NavLink>
          ) : <>
            {CLOUD_SYNC_MODE !== 'admin_only' ? (
              <Link to="/workspace?mode=sign-up" aria-label={t('Create account')} title={isCollapsed ? t('Create account') : undefined} onClick={onNavigate} className="flex h-10 items-center gap-3 rounded-xl bg-turf-400 px-3 text-[13px] font-bold text-canvas hover:bg-turf-300">
                <span aria-hidden="true">＋</span><span className={isCollapsed ? 'sr-only' : ''}>{t('Create account')}</span>
              </Link>
            ) : null}
            <Link to="/workspace?mode=sign-in" aria-label={t('Sign in')} title={isCollapsed ? t('Sign in') : undefined} onClick={onNavigate} className="flex h-9 items-center gap-3 rounded-xl px-3 text-[12px] font-semibold text-ink-muted hover:bg-white/[0.035] hover:text-ink">
              <span aria-hidden="true">↪</span><span className={isCollapsed ? 'sr-only' : ''}>{t('Sign in')}</span>
            </Link>
          </>}
        </div>
        {NAV_SECTIONS.map((section, index) => (
          <div
            key={section.id}
            role="group"
            aria-labelledby={`nav-${variant}-${section.id}`}
            className={cn(index > 0 && (isCollapsed ? 'mt-3 border-t border-line/70 pt-3' : 'mt-6'))}
          >
            <p
              id={`nav-${variant}-${section.id}`}
              className={cn(
                'text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-subtle',
                isCollapsed ? 'sr-only' : 'px-3 pb-2',
              )}
            >
              {t(section.label)}
            </p>
            <ul className="space-y-1">
              {section.items.map((module) => (
                <li key={module.id}>
                  <SidebarNavLink module={module} collapsed={isCollapsed} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          'shrink-0 border-t border-line/80',
          isCollapsed ? 'flex justify-center py-4' : 'p-3',
        )}
      >
        {isCollapsed ? (
          <span className="relative flex size-1.5" aria-hidden="true">
            <span className="absolute inline-flex size-full rounded-full bg-turf-400/60" />
            <span className="relative inline-flex size-1.5 rounded-full bg-turf-300" />
          </span>
        ) : (
          <div className="rounded-xl border border-line bg-canvas/50 px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[11.5px] font-semibold text-ink">
                <span className="relative flex size-1.5" aria-hidden="true">
                  <span className="tg-pulse absolute inline-flex size-full rounded-full bg-turf-400 opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-turf-300" />
                </span>
                {t('Your coaching workspace')}
              </span>
              <span className="font-mono text-[10px] text-ink-subtle">v{BRAND.version}</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-ink-subtle">
              {t('Plan, rehearse and review your next match.')}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

interface SidebarNavLinkProps {
  module: ModuleDefinition
  collapsed: boolean
  onNavigate?: () => void
}

function SidebarNavLink({ module, collapsed, onNavigate }: SidebarNavLinkProps) {
  const { language, t } = useLanguage()
  const planned = module.status === 'planned'
  const Icon: LucideIcon = module.icon
  const localizedLabel = getModuleLabel(module, language)
  const accessibleName = planned
    ? `${localizedLabel} — planned for ${module.targetPhase}`
    : t(localizedLabel)

  const link = (
    <NavLink
      to={module.path}
      end={module.path === '/'}
      onClick={onNavigate}
      aria-label={collapsed || planned ? accessibleName : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center rounded-xl text-[13px] font-medium transition-colors duration-200',
          collapsed ? 'size-10 justify-center' : 'h-10 gap-3 px-3',
          isActive
            ? 'bg-turf-400/10 text-ink shadow-[inset_0_0_0_1px_rgba(63,200,132,0.16)]'
            : 'text-ink-muted hover:bg-white/[0.035] hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={cn(
              'size-[18px] shrink-0 transition-colors duration-200',
              isActive ? 'text-turf-300' : 'text-ink-subtle group-hover:text-ink-muted',
            )}
            strokeWidth={1.8}
            aria-hidden="true"
          />
          {collapsed ? null : (
            <>
              <span className="min-w-0 flex-1 truncate">{t(localizedLabel)}</span>
              {planned ? (
                <span
                  aria-hidden="true"
                  className="rounded-md border border-line bg-white/[0.02] px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-ink-subtle"
                >
                  {module.phaseBadge}
                </span>
              ) : null}
            </>
          )}
          {collapsed && isActive ? (
            <span
              className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-turf-300"
              aria-hidden="true"
            />
          ) : null}
        </>
      )}
    </NavLink>
  )

  if (!collapsed) return link

  const tooltip = planned ? `${localizedLabel} · Planned (${module.targetPhase})` : t(localizedLabel)
  return (
    <div className="flex justify-center">
      <Tooltip content={tooltip} side="right">
        {link}
      </Tooltip>
    </div>
  )
}
