import { useSyncExternalStore } from 'react'
import { Check, Download } from 'lucide-react'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import type { ButtonSize } from '@/components/ui/buttonStyles'
import { useToast } from '@/components/ui/toast/toastContext'
import { trackEvent } from '@/lib/analytics'
import {
  getInstallPromptSnapshot,
  promptInstall,
  subscribeInstallPrompt,
} from '@/lib/pwa'
import type { InstallPromptSnapshot } from '@/lib/pwa'
import { useLanguage } from '@/services/localization'

const NO_INSTALL: InstallPromptSnapshot = { canPrompt: false, installed: false }

interface InstallAppButtonProps {
  className?: string
  size?: ButtonSize
  /** Analytics source label, e.g. `landing_hero`. */
  source?: string
}

/**
 * The second landing CTA. Uses Chromium's deferred install prompt when it is
 * available and otherwise explains how to install from the browser menu — no
 * dead control and no forced browser-specific behaviour.
 */
export function InstallAppButton({ className, size = 'lg', source = 'landing' }: InstallAppButtonProps) {
  const { t } = useLanguage()
  const { notify } = useToast()
  const install = useSyncExternalStore(subscribeInstallPrompt, getInstallPromptSnapshot, () => NO_INSTALL)

  const handleInstall = async () => {
    trackEvent('install_app_click', { source })
    if (install.installed) return
    const outcome = await promptInstall()
    if (outcome === 'unavailable') {
      notify({
        message: t('Open your browser menu and choose “Install app” or “Add to Home Screen”.'),
        tone: 'info',
        durationMs: 6000,
      })
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleInstall()}
      disabled={install.installed}
      data-install-app=""
      className={getButtonClassName({ variant: 'secondary', size, className })}
    >
      {install.installed ? (
        <Check className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
      ) : (
        <Download className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
      )}
      {t(install.installed ? 'Installed' : 'Install App')}
    </button>
  )
}
