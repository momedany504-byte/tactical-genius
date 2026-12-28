import { useState } from 'react'
import { ExternalLink, Link2, LoaderCircle, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ProBadge } from '@/components/ui/ProBadge'
import { canUseProFeature } from '@/config/entitlements'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { copyText } from '@/lib/clipboard'
import { checkCapabilities, getCapabilitiesSnapshot, useCapabilities } from '@/services/auth/capabilities'
import { ShareLinkError, createShareLink } from '@/services/share/shareLinks'
import { buildSharedBoardPayload } from '@/services/share/sharePayload'
import { useLanguage } from '@/services/localization'
import { resolvePackBranding } from '@/services/matchDayPack/branding'
import { selectActiveWorkspace, useStudioStore } from '@/store'
import { useProjectStore } from '@/store/projectStore'
import type { SessionWorkspace, Squad } from '@/domain'

const COPY = {
  en: {
    button: 'Share Link',
    title: 'Create a read-only share link',
    description: 'Share the current 3D board, drawings, keyframes and coaching notes. Viewers can orbit and play the animation, but cannot edit.',
    notesLabel: 'Coaching notes for this link',
    notesPlaceholder: 'Add a short brief for the people viewing this board…',
    create: 'Create share link',
    creating: 'Creating share link…',
    success: 'Your read-only link is ready. Anyone with it can view this board until the link expires.',
    open: 'Open shared board',
    copy: 'Copy link',
    copied: 'Link copied',
    error: 'The share link could not be created. Please try again.',
    pro: 'An active Pro subscription is required for Share Links.',
    close: 'Close',
    preview: 'Read-only',
  },
  ar: {
    button: 'رابط المشاركة',
    title: 'إنشاء رابط مشاركة للقراءة فقط',
    description: 'شارك لوحة 3D الحالية والرسومات والإطارات المفتاحية والملاحظات التدريبية. يمكن للمشاهدين تدوير الملعب وتشغيل الحركة، دون التعديل.',
    notesLabel: 'ملاحظات تدريبية لهذا الرابط',
    notesPlaceholder: 'أضف ملخصاً قصيراً لمن يشاهدون هذه اللوحة…',
    create: 'إنشاء رابط المشاركة',
    creating: 'جارٍ إنشاء رابط المشاركة…',
    success: 'رابط القراءة فقط جاهز. يمكن لأي شخص لديه الرابط مشاهدة اللوحة حتى انتهاء صلاحيته.',
    open: 'فتح اللوحة المشتركة',
    copy: 'نسخ الرابط',
    copied: 'تم نسخ الرابط',
    error: 'تعذّر إنشاء رابط المشاركة. يُرجى المحاولة مرة أخرى.',
    pro: 'يلزم اشتراك Pro نشط لروابط المشاركة.',
    close: 'إغلاق',
    preview: 'للقراءة فقط',
  },
} as const

export interface ShareLinkButtonProps {
  /** Simulator passes its frozen viewed workspace; Studio uses the live store. */
  workspace?: SessionWorkspace
  squads?: readonly Squad[]
  sessionName?: string
  sessionDescription?: string
}

function errorMessage(error: unknown, language: 'en' | 'ar'): string {
  const copy = COPY[language]
  if (error instanceof ShareLinkError) {
    if (error.code === 'pro_required') return copy.pro
    if (error.code === 'unauthorized') {
      return language === 'ar' ? 'انتهت جلستك. سجّل الدخول مرة أخرى.' : 'Your session expired. Sign in again.'
    }
    return copy.error
  }
  return copy.error
}

export function ShareLinkButton({ workspace, squads, sessionName, sessionDescription }: ShareLinkButtonProps) {
  const { language } = useLanguage()
  const copy = COPY[language]
  const entitlement = useCapabilities()
  const brandKit = useProjectStore((state) => state.brandKit)
  const liveWorkspace = useStudioStore(selectActiveWorkspace)
  const liveSession = useStudioStore((state) => state.session)
  const liveSquads = useStudioStore((state) => state.squads)
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const allowed = canUseProFeature('share_link', entitlement)

  const tryOpen = async () => {
    let current = getCapabilitiesSnapshot()
    if (!canUseProFeature('share_link', current)) {
      await checkCapabilities({ force: true }).catch(() => false)
      current = getCapabilitiesSnapshot()
    }
    if (!canUseProFeature('share_link', current)) {
      openEarlyAccess('pro_feature')
      return
    }
    setOpen(true)
    setLink('')
    setError('')
    setCopied(false)
  }

  const create = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const payload = buildSharedBoardPayload({
        session: {
          name: sessionName ?? liveSession.name,
          description: sessionDescription ?? liveSession.description,
        },
        workspace: workspace ?? liveWorkspace,
        squads: squads ?? liveSquads,
        language,
        notes,
        branding: resolvePackBranding(brandKit, { pro: allowed }),
      })
      const result = await createShareLink(payload)
      setLink(result.url)
    } catch (caught) {
      setError(errorMessage(caught, language))
      // If the server revoked access (expired subscription), refresh the gate.
      if (caught instanceof ShareLinkError && caught.code === 'pro_required') void checkCapabilities({ force: true })
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async () => {
    if (!link) return
    const ok = await copyText(link)
    setCopied(ok)
  }

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        type="button"
        onClick={() => void tryOpen()}
        data-share-link-button=""
        title={copy.description}
      >
        <Share2 className="size-3.5" aria-hidden="true" />
        {copy.button}
        {!allowed ? <ProBadge className="ms-0.5" /> : null}
      </Button>
      {open ? (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          size="md"
          title={copy.title}
          description={copy.description}
          footer={<>
            <Button variant="secondary" type="button" onClick={() => setOpen(false)} disabled={busy}>{copy.close}</Button>
            {!link ? (
              <Button type="button" onClick={() => void create()} disabled={busy} data-share-link-create="">
                {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />}
                {busy ? copy.creating : copy.create}
              </Button>
            ) : null}
          </>}
        >
          <div data-share-link-dialog="" dir={language === 'ar' ? 'rtl' : 'ltr'} className="grid gap-3">
            {!link ? (
              <label className="grid gap-1.5 text-[11.5px] font-semibold text-ink-muted">
                {copy.notesLabel}
                <textarea
                  rows={5}
                  value={notes}
                  maxLength={10_000}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={copy.notesPlaceholder}
                  data-share-link-notes=""
                  className="resize-y rounded-xl border border-line bg-canvas/70 px-3 py-2.5 text-[12px] font-normal leading-5 text-ink outline-none focus:border-turf-400/50"
                />
              </label>
            ) : (
              <div className="rounded-xl border border-turf-400/30 bg-turf-400/[0.06] p-4">
                <p className="text-[12px] leading-5 text-ink-muted">{copy.success}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    readOnly
                    value={link}
                    aria-label={copy.success}
                    data-share-link-url=""
                    className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-canvas/70 px-3 font-mono text-[11px] text-ink outline-none"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <Button type="button" size="sm" onClick={() => void copyLink()}>
                    {copied ? copy.copied : copy.copy}
                  </Button>
                  <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-turf-200 hover:text-turf-100">
                    <ExternalLink className="size-3.5" aria-hidden="true" />{copy.open}
                  </a>
                </div>
              </div>
            )}
            {error ? <p role="alert" className="rounded-lg border border-gold-300/30 bg-gold-300/[0.05] px-3 py-2 text-[11.5px] leading-5 text-gold-100">{error}</p> : null}
          </div>
        </Dialog>
      ) : null}
    </>
  )
}
