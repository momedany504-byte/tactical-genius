import { useEffect, useMemo, useState } from 'react'
import { Check, FileText, FolderKanban, Presentation, Search, Video } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { MATCH_FORMATS } from '@/domain'
import type { MatchweekLinkKind, MatchweekSlotId } from '@/domain'
import { useLanguage } from '@/services/localization'
import type { MatchweekPickerGroups, MatchweekPickerItem } from '@/services/matchweek/references'
import { cn } from '@/lib/cn'

const GROUPS: readonly { kind: MatchweekLinkKind; label: string; empty: string; icon: LucideIcon }[] = [
  { kind: 'session', label: 'Sessions', empty: 'No saved sessions yet. Create one in Sessions first.', icon: FolderKanban },
  { kind: 'board', label: 'Tactical Studio boards', empty: 'No Studio board workspaces are saved yet.', icon: Presentation },
  { kind: 'report', label: 'AI reports', empty: 'No AI reports are saved in this browser yet.', icon: FileText },
  { kind: 'telestrator', label: 'Telestrator clips', empty: 'No recent Telestrator clips on this device yet.', icon: Video },
]

const SLOT_LABELS: Record<MatchweekSlotId, string> = {
  'training-1': 'Training Day 1',
  'training-2': 'Training Day 2',
  'set-pieces': 'Set Pieces',
  matchday: 'Matchday',
}

export function MatchweekLinkPicker({
  open,
  slotId,
  groups,
  onPick,
  onClose,
}: {
  open: boolean
  slotId: MatchweekSlotId
  groups: MatchweekPickerGroups
  onPick: (item: MatchweekPickerItem) => void
  onClose: () => void
}) {
  const { t, language } = useLanguage()
  const [kind, setKind] = useState<MatchweekLinkKind>('session')
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (open) {
      setKind('session')
      setQuery('')
    }
  }, [open, slotId])

  const items = useMemo(() => {
    const search = query.trim().toLowerCase()
    return groups[kind].filter((item) => !search || `${item.label} ${item.meta}`.toLowerCase().includes(search))
  }, [groups, kind, query])
  const group = GROUPS.find((item) => item.kind === kind)!

  return <Dialog
    open={open}
    onClose={onClose}
    title={t('Link an existing item')}
    description={`${t('Choose an item to reference in')} ${t(SLOT_LABELS[slotId])}. ${t('The source item is linked, not copied.')}`}
    footer={<Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>}
  >
    <div className="grid gap-3">
      <div role="tablist" aria-label={t('Item type')} className="flex flex-wrap gap-1.5">
        {GROUPS.map((item) => {
          const Icon = item.icon
          return <button
            key={item.kind}
            type="button"
            role="tab"
            aria-selected={kind === item.kind}
            onClick={() => setKind(item.kind)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[10.5px] font-semibold transition-colors',
              kind === item.kind ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/35 text-ink-muted hover:text-ink',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {t(item.label)}
            <span className="font-mono text-[9px] opacity-60">{groups[item.kind].length}</span>
          </button>
        })}
      </div>
      <label className="relative block">
        <span className="sr-only">{t('Search existing items')}</span>
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('Search existing items')}
          className="h-9 w-full rounded-lg border border-line bg-canvas/55 ps-8 pe-3 text-[12px] text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/50"
        />
      </label>
      {items.length ? <div role="tabpanel" className="grid max-h-[min(48vh,360px)] gap-1 overflow-y-auto pe-0.5">
        {items.map((item) => <button
          key={item.key}
          type="button"
          onClick={() => onPick(item)}
          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-line bg-canvas/30 px-2.5 py-2 text-start transition-colors hover:border-turf-400/35 hover:bg-turf-400/[0.04]"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-md border border-line/80 text-turf-300">
            {kind === 'session' ? <FolderKanban className="size-3.5" aria-hidden="true" />
              : kind === 'board' ? <Presentation className="size-3.5" aria-hidden="true" />
                : kind === 'report' ? <FileText className="size-3.5" aria-hidden="true" />
                  : <Video className="size-3.5" aria-hidden="true" />}
          </span>
          <span className="min-w-0 flex-1">
            <bdi className="block truncate text-[11.5px] font-semibold text-ink">{item.label}</bdi>
            <span className="block truncate text-[10px] text-ink-subtle">{pickerMeta(item, language, t)}</span>
          </span>
          <Check className="size-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
        </button>)}
      </div> : <p role="status" className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[11.5px] leading-5 text-ink-subtle">
        {query.trim() ? t('No existing items match your search.') : t(group.empty)}
      </p>}
    </div>
  </Dialog>
}

function pickerMeta(item: MatchweekPickerItem, language: 'en' | 'ar', t: (text: string) => string): string {
  if (item.kind === 'board' && item.format) return t(MATCH_FORMATS[item.format].name)
  if (item.kind === 'report') {
    const date = new Date(item.meta)
    return Number.isFinite(date.getTime())
      ? date.toLocaleString(language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      : t('AI report')
  }
  if (item.kind === 'telestrator') return item.meta === 'video' ? t('Video clip') : t('Still image')
  return item.meta
}
