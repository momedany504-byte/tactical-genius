import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FilePlus2, FolderOpen, Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useLanguage } from '@/services/localization'
import { useProjectFileTransfer } from '@/features/project-files/useProjectFileTransfer'
import { useProjectStore, openProjectSession } from '@/store/projectStore'
import { useStudioStore } from '@/store'
import { NewBoardDialog } from './NewBoardDialog'

export function SessionLibraryCard() {
  const { t } = useLanguage()
  const sessions = useProjectStore((state) => state.sessions)
  const activeId = useStudioStore((state) => state.session.id)
  const [newBoardOpen, setNewBoardOpen] = useState(false)
  const transfer = useProjectFileTransfer()
  const visible = [...sessions]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return (
    <>
      <Card className="p-5 sm:p-6" data-session-library="">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">{t('Your tactical boards')}</h2>
            <p className="mt-1 text-[11px] leading-5 text-ink-muted">{t('Autosaved on this device. Export .json any time for a full backup.')}</p>
          </div>
          <Button size="sm" onClick={() => setNewBoardOpen(true)} data-new-board="">
            <FilePlus2 className="size-3.5" aria-hidden="true" />
            {t('New Board')}
          </Button>
        </div>

        {visible.length ? (
          <ul className="mt-3 grid gap-1.5" data-board-list="">
            {visible.slice(0, 10).map((session) => (
              <li key={session.id} data-board-row={session.id}>
                <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${session.id === activeId ? 'border-turf-400/25 bg-turf-400/[0.03]' : 'border-line'}`}>
                  <Link
                    to="/studio"
                    onClick={() => openProjectSession(session.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-ink"
                  >
                    <FolderOpen className="size-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <span className="truncate">{session.name}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => transfer.exportSession(session.id)}
                    data-export-board-json={session.id}
                    aria-label={`${t('Export .json')}: ${session.name}`}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-semibold text-ink-subtle hover:text-ink"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    {t('Export .json')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-lg border border-line bg-canvas/40 px-3 py-3 text-[11px] text-ink-muted">
            {t('No boards in this view yet.')}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={transfer.openImport} disabled={transfer.busy} data-import-project-json="">
            <Upload className="size-3.5" aria-hidden="true" />
            {t('Import Project (.json)')}
          </Button>
          <Button size="sm" variant="ghost" onClick={transfer.exportProject} data-export-all-json="">
            <Download className="size-3.5" aria-hidden="true" />
            {t('Export Project (.json)')}
          </Button>
          <Link className="ms-auto text-xs text-turf-200" to="/sessions">{t('Manage sessions')}</Link>
        </div>
        {transfer.input}
        {transfer.message ? (
          <p role={transfer.message.tone === 'error' ? 'alert' : 'status'} className={transfer.message.tone === 'error' ? 'mt-2 text-[11px] leading-5 text-red-300' : 'mt-2 text-[11px] leading-5 text-turf-200'}>
            {transfer.message.text}
          </p>
        ) : null}
      </Card>
      <NewBoardDialog open={newBoardOpen} onClose={() => setNewBoardOpen(false)} />
    </>
  )
}
