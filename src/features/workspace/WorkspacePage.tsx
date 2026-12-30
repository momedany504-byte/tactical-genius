import { useEffect, useState } from 'react'
import { Check, Cloud, Download, WifiOff } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'
import { downloadJson } from '@/services/export/download'
import { createId } from '@/lib/id'
import { currentProject, saveProject, useProjectStore } from '@/store/projectStore'
import { buildProjectReport } from '@/services/cloud/report'
import { cloudConfigured } from '@/services/cloud/config'

/**
 * Account & workspace page, local-first only.
 *
 * All sign-in / sign-up / email flows have been removed. Coaching work is
 * saved automatically to IndexedDB on this device. A random anonymous
 * `deviceId` is generated on first launch and persisted in localStorage; it
 * keys the free AI analysis allowance and is used to redeem gift codes.
 */
export function WorkspacePage() {
  useDocumentTitle('Account & workspace')
  const { t } = useLanguage()
  const projectStatus = useProjectStore((state) => state.status)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine)

  // Persist an anonymous deviceId on first launch. Keys the free AI
  // analysis allowance and gift-code redemption — no email or account needed.
  useEffect(() => {
    let existing: string | null = null
    try { existing = window.localStorage.getItem('tg:device:id') } catch { /* localStorage unavailable */ }
    if (!existing) {
      existing = createId('device')
      try { window.localStorage.setItem('tg:device:id', existing) } catch { /* best effort */ }
    }
    setDeviceId(existing)
  }, [])

  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage('')
    try { await action() }
    catch (error) { setMessage(error instanceof Error ? error.message : 'The action could not be completed.') }
    finally { setBusy(false) }
  }

  const handleSave = () => void run(async () => {
    const ok = await saveProject()
    setMessage(ok ? 'Saved on this device.' : 'Save could not be confirmed. Your work remains in memory.')
  })

  const downloadLegacyBackup = () => {
    downloadJson({ schemaVersion: 'local-backup', project: currentProject() }, 'tactical-genius-local-backup.json')
  }

  const downloadReport = () => {
    const blob = new Blob([buildProjectReport(currentProject())], { type: 'text/html' })
    const url = URL.createObjectURL(blob); const link = document.createElement('a')
    link.href = url; link.download = 'tactical-genius-coaching-report.html'; link.click(); URL.revokeObjectURL(url)
  }

  const configured = cloudConfigured()
  const syncBadge = !online
    ? { label: 'Offline', tone: 'neutral' as const, icon: WifiOff }
    : projectStatus !== 'saved'
      ? { label: 'Saving…', tone: 'gold' as const, icon: Cloud }
      : { label: 'Saved locally', tone: 'turf' as const, icon: Check }

  return (
    <div className="mx-auto w-full max-w-[960px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-4 sm:space-y-5">
        <PageHeader
          eyebrow={t('Your account')}
          title={t('Account')}
          icon={Cloud}
          description={t('Local-first. Your coaching work stays on this device. No account or email is needed.')}
        />

        <Card className="p-5 sm:p-6" data-account-local-first="">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">{t('Device')}</h2>
            {syncBadge ? <Badge tone={syncBadge.tone} icon={syncBadge.icon} size="sm">{t(syncBadge.label)}</Badge> : null}
          </div>

          <div className="mt-4 rounded-lg border border-line bg-canvas/50 p-3">
            <p className="text-[12px] font-semibold text-ink-muted">{t('Device ID')}</p>
            <p className="mt-1 font-mono text-[11px] leading-5 text-ink-subtle break-all"><bdi>{deviceId ?? '—'}</bdi></p>
            <p className="mt-2 text-[11px] leading-5 text-ink-subtle">
              {t('An anonymous identifier generated on first launch. It keys your free AI analysis allowance and gift-code redemptions on this device only.')}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={busy} onClick={handleSave} data-save-project="">
              <Cloud className="size-3.5" aria-hidden="true" />{t('Save now')}
            </Button>
            <Button size="sm" variant="ghost" onClick={downloadLegacyBackup} data-download-backup="">
              <Download className="size-3.5" />{t('Download backup')}
            </Button>
            <Button size="sm" variant="ghost" onClick={downloadReport} data-download-report="">
              <Download className="size-3.5" />{t('Export coaching report')}
            </Button>
          </div>

          {configured ? <p className="mt-3 text-[11px] leading-5 text-ink-muted">
            {t('Cloud Sync is configured but no account is needed. Cross-device sync remains optional.')}
          </p> : null}

          {message ? <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{t(message)}</p> : null}
        </Card>
      </div>
    </div>
  )
}
