import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Clock3, Copy, Gift, Link2, LoaderCircle, Mail, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import type { BadgeTone } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { copyText } from '@/lib/clipboard'
import {
  GiftApiError,
  createAdminGiftInvite,
  listAdminGiftInvites,
  revokeAdminGiftInvite,
} from '@/services/gift/client'
import type { AdminGiftInvite, GiftLinkStatus } from '@/services/gift/client'

const ERROR_TEXT: Record<string, string> = {
  forbidden: 'Only momedany504@gmail.com can manage gift links.',
  migration_required: 'Run the gift Pro migration in the Supabase SQL editor, then refresh this page.',
  admin_gift_not_configured: 'Gift admin is not configured on the server. Add the Supabase server environment variables.',
  invalid_duration: 'Choose 1 Month, 1 Year, or Lifetime.',
  invalid_target_email: 'Enter a valid recipient email, or leave the email lock blank.',
  invalid_link_ttl: 'Link lifetime must be between 1 and 720 hours.',
  invalid_invite_id: 'That invite id is not valid.',
  invite_not_found: 'That invite no longer exists. Refresh the list.',
  invite_create_failed: 'The gift link could not be created. Please try again.',
  invite_revoke_failed: 'The invite could not be revoked. Refresh and try again.',
  access_revoke_failed: 'Pro access could not be revoked. Refresh and try again.',
  gift_store_unavailable: 'The gift store is unavailable right now. Please try again.',
  network: 'Could not reach the server. Check your connection and try again.',
  server_error: 'The server hit an unexpected error. Please try again.',
}

function errorText(error: unknown): string {
  const fallback = 'The server hit an unexpected error. Please try again.'
  if (error instanceof GiftApiError) return ERROR_TEXT[error.code] ?? fallback
  return fallback
}

const STATUS_META: Record<GiftLinkStatus, { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'turf' },
  used: { label: 'Used', tone: 'info' },
  expired: { label: 'Expired', tone: 'neutral' },
  revoked: { label: 'Revoked', tone: 'danger' },
}

function durationLabel(days: number | null): string {
  if (days === 30) return '1 Month'
  if (days === 365) return '1 Year'
  return 'Lifetime'
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

/**
 * Owner-only One-Time Gift / Comp Pro Access panel.
 * Rendered inside the Account & workspace page only for the signed-in product
 * owner; every action is independently enforced by /api/admin-gift.
 */
export function AdminGiftPanel({ accessToken }: { accessToken: string }) {
  const [invites, setInvites] = useState<AdminGiftInvite[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [durationDays, setDurationDays] = useState<'30' | '365' | 'lifetime'>('30')
  const [targetEmail, setTargetEmail] = useState('')
  const [ttlHours, setTtlHours] = useState('24')
  const [singleSession, setSingleSession] = useState(true)
  const [createdUrl, setCreatedUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const rows = await listAdminGiftInvites(accessToken)
      if (mounted.current) setInvites(rows)
    } catch (caught) {
      if (mounted.current) setError(errorText(caught))
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void load()
  }, [load])

  const generate = async () => {
    if (busy) return
    setError('')
    setNotice('')
    setCopied(false)
    const ttl = Number(ttlHours)
    if (!Number.isFinite(ttl) || ttl <= 0 || ttl > 720) {
      setError(ERROR_TEXT.invalid_link_ttl ?? 'Link lifetime must be between 1 and 720 hours.')
      return
    }
    setBusy(true)
    try {
      const invite = await createAdminGiftInvite(accessToken, {
        duration_days: durationDays === 'lifetime' ? null : Number(durationDays) as 30 | 365,
        link_ttl_hours: ttl,
        ...(targetEmail.trim() ? { target_email: targetEmail.trim() } : {}),
        single_session: singleSession,
      })
      if (!mounted.current) return
      setInvites((rows) => [invite, ...rows.filter((row) => row.id !== invite.id)])
      setCreatedUrl(invite.activationUrl)
      setTargetEmail('')
      setNotice(`One-time ${durationLabel(invite.durationDays)} gift link generated.`)
    } catch (caught) {
      if (mounted.current) setError(errorText(caught))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const revoke = async (invite: AdminGiftInvite) => {
    if (revokingId) return
    setError('')
    setNotice('')
    setRevokingId(invite.id)
    try {
      const updated = await revokeAdminGiftInvite(accessToken, invite.id)
      if (!mounted.current) return
      setInvites((rows) => rows.map((row) => row.id === updated.id ? updated : row))
      setNotice(invite.usedAt ? 'Gift-funded Pro access revoked immediately.' : 'Unused gift invite revoked.')
    } catch (caught) {
      if (mounted.current) setError(errorText(caught))
    } finally {
      if (mounted.current) setRevokingId(null)
    }
  }

  const copyLink = async () => {
    if (!createdUrl) return
    const copiedOk = await copyText(createdUrl)
    setCopied(copiedOk)
    if (!copiedOk) setError('Select the link and copy it manually.')
  }

  return (
    <Card className="p-5 sm:p-6" data-admin-gift-panel="">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-turf-300">Owner tools</p>
          <h2 className="mt-1 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-ink">
            <Gift className="size-5 text-turf-300" aria-hidden="true" />
            One-Time Gift / Comp Pro Access
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] leading-5 text-ink-muted">
            Generate a single-use activation link. Each link expires after its TTL, can be locked to one email, and becomes invalid the moment it is redeemed.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading || busy} aria-label="Refresh gift links" data-gift-refresh="">
          <RefreshCw className={loading ? 'size-3.5 animate-spin' : 'size-3.5'} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="mt-5 grid gap-3 rounded-xl border border-line/80 bg-canvas/40 p-3.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
        <label className="grid gap-1.5 text-[11px] font-semibold text-ink-muted lg:col-span-3">
          Duration
          <select
            value={durationDays}
            onChange={(event) => setDurationDays(event.target.value as '30' | '365' | 'lifetime')}
            className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[12px] text-ink outline-none focus:border-turf-400/50"
            data-gift-duration=""
          >
            <option value="30">1 Month</option>
            <option value="365">1 Year</option>
            <option value="lifetime">Lifetime</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-[11px] font-semibold text-ink-muted lg:col-span-4">
          Recipient email lock <span className="font-normal text-ink-subtle">(optional)</span>
          <input
            type="email"
            value={targetEmail}
            onChange={(event) => setTargetEmail(event.target.value)}
            placeholder="name@example.com"
            maxLength={320}
            autoComplete="off"
            className="h-10 min-w-0 rounded-lg border border-line bg-canvas/70 px-3 text-[12px] font-normal text-ink outline-none focus:border-turf-400/50"
            data-gift-target-email=""
          />
        </label>
        <label className="grid gap-1.5 text-[11px] font-semibold text-ink-muted lg:col-span-2">
          Link expires in (hours)
          <input
            type="number"
            min={1}
            max={720}
            step={1}
            value={ttlHours}
            onChange={(event) => setTtlHours(event.target.value)}
            className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[12px] font-normal text-ink outline-none focus:border-turf-400/50"
            data-gift-ttl=""
          />
        </label>
        <div className="flex flex-col gap-2 lg:col-span-3">
          <label className="flex items-center gap-2 text-[11px] font-medium text-ink-muted">
            <input
              type="checkbox"
              checked={singleSession}
              onChange={(event) => setSingleSession(event.target.checked)}
              className="size-4 accent-turf-400"
              data-gift-single-session=""
            />
            Single active session
          </label>
          <Button type="button" variant="primary" onClick={() => void generate()} disabled={busy} data-gift-generate="">
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Gift className="size-4" aria-hidden="true" />}
            {busy ? 'Generating…' : 'Generate gift link'}
          </Button>
        </div>
      </div>

      {createdUrl ? (
        <div className="mt-3 rounded-xl border border-turf-400/30 bg-turf-400/[0.06] p-3" data-gift-created="">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-turf-100">
            <Link2 className="size-3.5" aria-hidden="true" />
            One-time activation link
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              readOnly
              aria-label="Generated one-time gift link"
              value={createdUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="h-9 min-w-0 flex-1 basis-[240px] rounded-lg border border-line bg-canvas/70 px-2 font-mono text-[10.5px] text-ink"
              data-gift-link=""
            />
            <Button size="sm" variant="secondary" onClick={() => void copyLink()} data-gift-copy="">
              {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-ink-subtle">
            Recipient opens this link, creates or signs into their account, confirms their email, and the invite is consumed atomically.
          </p>
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-3 rounded-lg border border-gold-300/30 bg-gold-300/[0.05] px-3 py-2 text-[11.5px] leading-5 text-gold-100" data-gift-error="">{error}</p> : null}
      {notice ? <p role="status" className="mt-3 rounded-lg border border-turf-400/25 bg-turf-400/[0.05] px-3 py-2 text-[11.5px] leading-5 text-turf-100" data-gift-notice="">{notice}</p> : null}

      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">Generated links</h3>
          <span className="text-[10.5px] text-ink-subtle">{invites.length} total</span>
        </div>
        {loading && invites.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-[11.5px] text-ink-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Loading gift links…</p>
        ) : invites.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-[11.5px] leading-5 text-ink-muted">No gift links yet. Choose a duration and generate the first one.</p>
        ) : (
          <ul className="mt-3 grid gap-2" data-gift-list="">
            {invites.map((invite) => {
              const status = STATUS_META[invite.status] ?? STATUS_META.expired
              const revokeLabel = invite.usedAt ? 'Revoke Access' : 'Revoke'
              const canRevoke = invite.status === 'active' || invite.status === 'expired' || (invite.status === 'used' && invite.accessActive)
              return (
                <li key={invite.id} className="rounded-xl border border-line bg-canvas/40 p-3" data-gift-row={invite.id} data-gift-status={invite.status}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={status.tone} size="sm">{status.label}</Badge>
                        <span className="text-[11.5px] font-semibold text-ink">{durationLabel(invite.durationDays)} Pro</span>
                        {invite.singleSession ? <Badge tone="neutral" size="sm">1 session</Badge> : null}
                        {invite.targetEmail ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-subtle">
                            <Mail className="size-3" aria-hidden="true" /><bdi>{invite.targetEmail}</bdi>
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2 grid gap-1 text-[10.5px] leading-4 text-ink-muted sm:grid-cols-2">
                        <span className="inline-flex items-start gap-1.5">
                          <Clock3 className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                          Link expires {formatDate(invite.linkExpiresAt)}
                        </span>
                        <span className="inline-flex items-start gap-1.5">
                          <Gift className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                          {invite.hasEntitlement
                            ? `Access ${invite.accessActive ? 'active' : 'inactive'} · ${invite.entitlement?.lifetime ? 'Lifetime' : formatDate(invite.entitlementExpiresAt)}`
                            : 'Not redeemed yet'}
                        </span>
                        {invite.usedAt ? (
                          <span className="inline-flex items-start gap-1.5 sm:col-span-2">
                            <Check className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                            Redeemed by <bdi className="font-semibold text-ink-muted">{invite.usedByEmail ?? 'unknown email'}</bdi> · {formatDate(invite.usedAt)}
                          </span>
                        ) : null}
                      </div>
                      {invite.status === 'active' ? (
                        <p className="mt-1.5 truncate font-mono text-[10px] text-ink-subtle" title={invite.activationUrl}><bdi>{invite.activationUrl}</bdi></p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {invite.status === 'active' ? (
                        <Button size="sm" variant="ghost" onClick={() => void copyText(invite.activationUrl)} aria-label="Copy gift activation link">
                          <Copy className="size-3.5" aria-hidden="true" />Copy
                        </Button>
                      ) : null}
                      {canRevoke ? (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={revokingId !== null}
                          onClick={() => void revoke(invite)}
                          aria-label={`${revokeLabel} for gift link`}
                          data-gift-revoke={invite.id}
                        >
                          {revokingId === invite.id ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : invite.usedAt ? <ShieldAlert className="size-3.5" aria-hidden="true" /> : <Trash2 className="size-3.5" aria-hidden="true" />}
                          {revokeLabel}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <p className="mt-4 flex items-start gap-1.5 text-[10.5px] leading-4 text-ink-subtle">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        Admin access is verified server-side from your Supabase session. Invite codes are single-use and cannot be listed by regular accounts.
      </p>
    </Card>
  )
}
