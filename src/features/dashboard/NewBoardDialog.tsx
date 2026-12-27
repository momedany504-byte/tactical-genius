import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ProBadge } from '@/components/ui/ProBadge'
import { MATCH_FORMAT_IDS, MATCH_FORMATS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { canUseProFeature } from '@/config/entitlements'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { useLanguage } from '@/services/localization'
import { useIsAdmin } from '@/services/auth/capabilities'
import { createProjectSession, createProjectSessionFromTemplate } from '@/store/projectStore'
import { SET_PIECE_TEMPLATES } from '@/store/setPieceTemplates'

/**
 * The single "New Board" flow on the Dashboard: blank boards plus starter
 * set-piece templates across 11/7/5. Pro variations are visible but open the
 * Early Access modal for non-admins.
 */
export function NewBoardDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useLanguage()
  const navigate = useNavigate()
  const isAdmin = useIsAdmin()
  const [error, setError] = useState('')

  const openStudio = () => {
    setError('')
    onClose()
    navigate('/studio')
  }

  const createBlank = (format: MatchFormatId) => {
    if (createProjectSession(t('New Board'), '', format)) openStudio()
    else setError(t('The board could not be created. Check the board list and try again.'))
  }

  const createTemplate = (templateId: string) => {
    const template = SET_PIECE_TEMPLATES.find((item) => item.id === templateId)
    if (!template) return
    if (template.tier === 'pro' && !canUseProFeature('set_pieces_pro', { isAdmin })) {
      openEarlyAccess('pro_feature')
      return
    }
    if (createProjectSessionFromTemplate(template.id, language)) openStudio()
    else setError(t('The board could not be created. Check the board list and try again.'))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={t('New Board')}
      description={t('Start blank or open a set-piece starter. It opens straight in the normal Tactical Studio.')}
    >
      <div data-new-board-dialog="" className="grid gap-5">
        <section>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Blank board')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {MATCH_FORMAT_IDS.map((format) => (
              <Button key={format} size="sm" variant="secondary" onClick={() => createBlank(format)} data-blank-board={format}>
                <Plus className="size-3.5" aria-hidden="true" />
                {t('New Board')} · {MATCH_FORMATS[format].name}
              </Button>
            ))}
          </div>
        </section>
        {MATCH_FORMAT_IDS.map((format) => {
          const templates = SET_PIECE_TEMPLATES.filter((template) => template.format === format)
          if (!templates.length) return null
          return (
            <section key={format} data-set-piece-format={format}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
                {t('Set-Piece Playbook')} · {MATCH_FORMATS[format].name}
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {templates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    data-set-piece-template={template.id}
                    data-template-tier={template.tier}
                    onClick={() => createTemplate(template.id)}
                    className="rounded-xl border border-line bg-canvas/40 p-3 text-start transition-colors hover:border-turf-400/35 hover:bg-turf-400/[0.04]"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[12px] font-semibold leading-5 text-ink">
                        <Sparkles className="me-1.5 inline size-3.5 text-turf-300" aria-hidden="true" />
                        {template.name[language]}
                      </span>
                      {template.tier === 'pro' ? <ProBadge className="shrink-0" /> : null}
                    </span>
                    <span className="mt-1 block text-[10.5px] leading-5 text-ink-muted">{template.description[language]}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        })}
        {error ? <p role="alert" className="text-[11px] text-red-300">{error}</p> : null}
      </div>
    </Dialog>
  )
}
