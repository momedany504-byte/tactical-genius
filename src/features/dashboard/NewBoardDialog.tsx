import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { MATCH_FORMAT_IDS, MATCH_FORMATS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { useLanguage } from '@/services/localization'
import { createProjectSession } from '@/store/projectStore'

/** Blank Open Play board creation across the three supported formats. */
export function NewBoardDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [error, setError] = useState('')

  const createBlank = (format: MatchFormatId) => {
    setError('')
    if (createProjectSession(t('New Board'), '', format)) {
      onClose()
      navigate('/studio')
    } else {
      setError(t('The board could not be created. Check the board list and try again.'))
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={t('New Board')}
      description={t('Start a blank Open Play board. It opens straight in the normal Tactical Studio.')}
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
        {error ? <p role="alert" className="text-[11px] text-red-300">{error}</p> : null}
      </div>
    </Dialog>
  )
}
