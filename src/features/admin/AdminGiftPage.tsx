import { useCallback, useEffect, useState } from 'react'
import { Copy, Key, List, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { PageHeader } from '@/components/ui/PageHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'
import { useToast } from '@/components/ui/toast/toastContext'

const ADMIN_SECRET_STORAGE_KEY = 'tg:admin-gift-secret'

function statusTone(status: string): 'neutral' | 'turf' | 'gold' | 'info' | 'danger' {
  switch (status) {
    case 'active': return 'turf'
    case 'used': return 'neutral'
    case 'expired': return 'gold'
    case 'revoked': return 'danger'
    default: return 'neutral'
  }
}

function formatDate(value: string | null | undefined, language: 'en' | 'ar'): string {
  if (!value) return language === 'ar' ? '—' : '—'
  try {
    return new Date(value).toLocaleString(language, { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return value
  }
}

export function AdminGiftPage() {
  const { language, t } = useLanguage()
  const { notify } = useToast()
  /** Controlled input value — only becomes the authenticated secret on submit. */
  const [draftSecret, setDraftSecret] = useState('')
  /** Authenticated secret persisted in sessionStorage. */
  const [secret, setSecret] = useState('')
  const [authenticated, setAuthenticated] = useState(false)
  const [codes, setCodes] = useState<Array<{
    code: string
    label: string | null
    duration_days: number | null
    used_at: string | null
    expires_at: string | null
    revoked_at: string | null
    status: string
    created_at: string
  }>>([])
  const [creating, setCreating] = useState(false)
  const [revoking, setRevoking] = useState<string | null>(null)
  const [createLabel, setCreateLabel] = useState('')
  const [createDuration, setCreateDuration] = useState<number | null>(null)
  const [revokeConfirmCode, setRevokeConfirmCode] = useState<string | null>(null)

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.sessionStorage.getItem(ADMIN_SECRET_STORAGE_KEY) : null
    if (stored) {
      setSecret(stored)
      setDraftSecret(stored)
    }
  }, [])

  useDocumentTitle(t('Admin — Gift Codes'))

  const fetchCodes = useCallback(async () => {
    if (!secret) return
    try {
      const res = await fetch('/api/admin-gift-codes', {
        headers: { 'x-admin-secret': secret },
        cache: 'no-store',
      })
      if (res.status === 401) {
        setAuthenticated(false)
        setSecret('')
        setDraftSecret('')
        try { window.sessionStorage.removeItem(ADMIN_SECRET_STORAGE_KEY) } catch { /* ignore */ }
        notify({ message: t('Session expired. Please sign in again.'), tone: 'error' })
        return
      }
      if (!res.ok) {
        notify({ message: t('Failed to load gift codes.'), tone: 'error' })
        return
      }
      const body = await res.json()
      if (body.ok && Array.isArray(body.codes)) {
        setCodes(body.codes)
      }
    } catch {
      notify({ message: t('Could not reach the server.'), tone: 'error' })
    }
  }, [secret, t, notify])

  useEffect(() => {
    if (secret) {
      setAuthenticated(true)
      void fetchCodes()
    } else {
      setAuthenticated(false)
      setCodes([])
    }
  }, [secret, fetchCodes])

  const handleAuthenticate = async (event?: React.FormEvent) => {
    if (event) event.preventDefault()
    const next = draftSecret.trim()
    if (!next) return
    try {
      const res = await fetch('/api/admin-gift-codes', {
        headers: { 'x-admin-secret': next },
        cache: 'no-store',
      })
      if (res.status === 401) {
        notify({ message: t('Invalid admin secret.'), tone: 'error' })
        return
      }
      if (!res.ok) {
        notify({ message: t('Admin access is not configured on this server.'), tone: 'error' })
        return
      }
      setSecret(next)
      setAuthenticated(true)
      try { window.sessionStorage.setItem(ADMIN_SECRET_STORAGE_KEY, next) } catch { /* ignore */ }
      void fetchCodes()
    } catch {
      notify({ message: t('Could not reach the server.'), tone: 'error' })
    }
  }

  const handleLogout = () => {
    setSecret('')
    setDraftSecret('')
    setAuthenticated(false)
    setCodes([])
    try { window.sessionStorage.removeItem(ADMIN_SECRET_STORAGE_KEY) } catch { /* ignore */ }
  }

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!secret) return
    setCreating(true)
    try {
      const res = await fetch('/api/admin-gift-codes', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-admin-secret': secret,
        },
        body: JSON.stringify({
          label: createLabel.trim() || null,
          duration_days: createDuration,
        }),
        cache: 'no-store',
      })
      if (res.status === 401) {
        setAuthenticated(false)
        setSecret('')
        setDraftSecret('')
        try { window.sessionStorage.removeItem(ADMIN_SECRET_STORAGE_KEY) } catch { /* ignore */ }
        notify({ message: t('Session expired. Please sign in again.'), tone: 'error' })
        return
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        notify({ message: body.error || t('Failed to create gift code.'), tone: 'error' })
        return
      }
      const body = await res.json()
      setCreateLabel('')
      setCreateDuration(null)
      setCodes([{ ...body, status: 'unused', created_at: new Date().toISOString() }, ...codes])
      notify({ message: t('Gift code created.'), tone: 'success' })
    } catch {
      notify({ message: t('Could not reach the server.'), tone: 'error' })
    } finally {
      setCreating(false)
    }
  }

  const handleRevoke = async (code: string) => {
    if (!window.confirm(t('Are you sure you want to revoke this gift code?'))) return
    setRevoking(code)
    try {
      const res = await fetch('/api/admin-gift-codes', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-admin-secret': secret,
        },
        body: JSON.stringify({ code }),
        cache: 'no-store',
      })
      if (res.status === 401) {
        setAuthenticated(false)
        setSecret('')
        setDraftSecret('')
        try { window.sessionStorage.removeItem(ADMIN_SECRET_STORAGE_KEY) } catch { /* ignore */ }
        notify({ message: t('Session expired. Please sign in again.'), tone: 'error' })
        return
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        notify({ message: body.error || t('Failed to revoke gift code.'), tone: 'error' })
        return
      }
      setCodes((prev) => prev.map((c) =>
        c.code === code ? { ...c, revoked_at: new Date().toISOString(), status: 'revoked' } : c
      ))
      setRevokeConfirmCode(null)
      notify({ message: t('Gift code revoked.'), tone: 'success' })
    } catch {
      notify({ message: t('Could not reach the server.'), tone: 'error' })
    } finally {
      setRevoking(null)
    }
  }

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify({ message: t('Copied.'), tone: 'success' })
    } catch {
      notify({ message: t('Could not copy to clipboard.'), tone: 'error' })
    }
  }

  if (!authenticated) {
    return (
      <div className="mx-auto w-full max-w-[420px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
        <PageHeader
          eyebrow={t('Admin')}
          title={t('Gift Codes')}
          icon={ShieldCheck}
          description={t('Enter the admin secret to manage gift codes. The secret is kept only in this browser session.')}
        />
        <Card className="p-5 sm:p-6">
          <form onSubmit={handleAuthenticate} className="space-y-4">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-muted">
              {t('Admin secret')}
            </label>
            <input
              type="password"
              value={draftSecret}
              onChange={(event) => setDraftSecret(event.target.value)}
              placeholder={t('Enter admin secret')}
              className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink"
            />
            <Button
              type="submit"
              disabled={!draftSecret.trim()}
              className="w-full"
            >
              {t('Sign in')}
            </Button>
          </form>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[960px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <PageHeader
        eyebrow={t('Admin')}
        title={t('Gift Codes')}
        icon={ShieldCheck}
        description={t('Create single-use gift codes that unlock unlimited AI analysis on a device. Codes are issued out-of-band and redeemed in Settings.')}
        actions={
          <Button variant="secondary" onClick={handleLogout} className="hidden sm:inline-flex">
            <X className="size-4" strokeWidth={1.9} aria-hidden="true" />
            {t('Sign out')}
          </Button>
        }
      />

      <div className="space-y-5 sm:space-y-6">
        {/* Create form */}
        <Card className="p-5 sm:p-6" data-admin-gift-create="">
          <div className="flex items-center gap-2">
            <Key className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-ink">{t('Create Gift Code')}</h2>
          </div>
          <p className="mt-1 text-[11px] leading-5 text-ink-muted">
            {t('Each code can be redeemed once. Choose a duration or leave it as lifetime.')}
          </p>
          <form onSubmit={handleCreate} className="mt-4 flex flex-wrap gap-2">
            <input
              aria-label={t('Label')}
              type="text"
              maxLength={128}
              value={createLabel}
              onChange={(event) => setCreateLabel(event.target.value)}
              placeholder={t('Label (optional)')}
              className="h-10 min-w-0 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink"
            />
            <select
              value={createDuration === null ? 'null' : String(createDuration)}
              onChange={(event) => {
                const v = event.target.value
                setCreateDuration(v === 'null' ? null : Number(v))
              }}
              className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink"
            >
              <option value="null">{t('Lifetime')}</option>
              <option value="7">{t('7 days')}</option>
              <option value="30">{t('30 days')}</option>
              <option value="90">{t('90 days')}</option>
              <option value="365">{t('365 days')}</option>
              <option value="custom">{t('Custom days')}</option>
            </select>
            {createDuration === null ? null : (
              <input
                type="number"
                min="1"
                value={createDuration === null ? '' : String(createDuration)}
                onChange={(event) => {
                  const v = event.target.value
                  setCreateDuration(v === '' ? null : Number(v))
                }}
                placeholder={t('Days')}
                className="h-10 w-24 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink"
                disabled={createDuration !== null ? false : true}
              />
            )}
            <Button
              type="submit"
              disabled={creating}
              className="w-auto"
            >
              {creating ? t('Creating…') : t('Generate')}
            </Button>
          </form>
        </Card>

        {/* Codes list */}
        <Card className="p-5 sm:p-6" data-admin-gift-list="">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <List className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-ink">{t('All Gift Codes')}</h2>
            </div>
            <span className="text-[11px] font-medium text-ink-muted">{codes.length}</span>
          </div>

          {codes.length === 0 ? (
            <p className="mt-4 text-[12px] leading-5 text-ink-muted">{t('No gift codes yet. Create one above.')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line/70">
              {codes.map((code) => (
                <li key={code.code} className="flex flex-wrap items-center justify-between gap-3 py-3 sm:py-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(code.status)} size="sm">
                        {t(code.status)}
                      </Badge>
                    </div>
                    <div className="truncate">
                      <span className="font-mono text-[12px] font-semibold text-ink">{code.code}</span>
                      {code.label ? (
                        <span className="ml-2 text-[11px] text-ink-muted">— {code.label}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                    <span>{code.duration_days === null ? t('Lifetime') : `${code.duration_days} ${t('days')}`}</span>
                    {code.used_at ? (
                      <>
                        <span className="mx-1 text-ink-subtle/50" aria-hidden="true">·</span>
                        <span>{t('Used')} {formatDate(code.used_at, language)}</span>
                      </>
                    ) : null}
                    {code.expires_at ? (
                      <>
                        <span className="mx-1 text-ink-subtle/50" aria-hidden="true">·</span>
                        <span>{t('Expires')} {formatDate(code.expires_at, language)}</span>
                      </>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCopy(code.code)}
                      disabled={revoking === code.code}
                    >
                      <Copy className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                    </Button>
                    {(code.status === 'active' || code.status === 'used') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setRevokeConfirmCode(revokeConfirmCode === code.code ? null : code.code)}
                        disabled={revoking === code.code}
                      >
                        {t('Revoke')}
                      </Button>
                    )}
                    {revokeConfirmCode === code.code && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => handleRevoke(code.code)}
                        disabled={revoking === code.code}
                      >
                        {revoking === code.code ? t('Revoking…') : t('Confirm')}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
