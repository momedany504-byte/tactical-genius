import { Link } from 'react-router-dom'
import { Copy, Pencil, Presentation, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { kitAccentOf } from '@/domain'
import type { Player, Squad } from '@/domain'
import { SquadRoster } from './SquadRoster'
import {
  FORMAT_SCOPE_LABELS,
  KIT_COLOR_FIELDS,
  describeLinkedTeam,
  findLinkedTeams,
  readableTextOn,
  swatchColor,
  type LinkedTeam,
} from './squadUi'
import { useStudioStore } from '@/store'

interface SquadDetailCardProps {
  squad: Squad
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
  onAddPlayer: () => void
  onEditPlayer: (player: Player) => void
  onMovePlayer: (player: Player) => void
  onDeletePlayer: (player: Player) => void
}

/** Selected squad profile header (kit, scope, notes, actions) plus its roster. */
export function SquadDetailCard({
  squad,
  onEdit,
  onDuplicate,
  onDelete,
  onAddPlayer,
  onEditPlayer,
  onMovePlayer,
  onDeletePlayer,
}: SquadDetailCardProps) {
  const workspaces = useStudioStore((state) => state.session.workspaces)
  const links: LinkedTeam[] = findLinkedTeams(workspaces, squad.id)

  return (
    <div className="grid min-w-0 gap-5" data-squad-detail={squad.id}>
      <Card className="min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {squad.photoUrl ? <img src={squad.photoUrl} alt={`${squad.name} squad`} className="mt-0.5 size-14 shrink-0 rounded-xl border border-line object-cover" /> : <span
              aria-hidden="true"
              className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl border border-white/15 font-mono text-[11px] font-bold"
              style={{ backgroundColor: swatchColor(squad.colors.primary), color: readableTextOn(squad.colors.primary) }}
            >
              {squad.shortName}
            </span>}
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">
                {squad.name}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge size="sm" tone="neutral">
                  {FORMAT_SCOPE_LABELS[squad.formatScope]}
                </Badge>
                <Badge size="sm" tone={links.length > 0 ? 'turf' : 'neutral'}>
                  {links.length > 0 ? `In Studio · ${links.length}` : 'Not linked in Studio'}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              to="/studio"
              className={getButtonClassName({ variant: 'ghost', size: 'sm' })}
              title="Open Tactical Studio"
            >
              <Presentation className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Studio
            </Link>
            <Button variant="secondary" size="sm" onClick={onEdit} data-edit-squad="">
              <Pencil className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Edit
            </Button>
            <Button variant="secondary" size="sm" onClick={onDuplicate} data-duplicate-squad="">
              <Copy className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Duplicate
            </Button>
            <Button variant="ghost" size="sm" onClick={onDelete} data-delete-squad="">
              <Trash2 className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Delete
            </Button>
          </div>
        </div>

        <dl className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line/70 pt-3.5">
          {KIT_COLOR_FIELDS.map((field) => {
            const color = squad.colors[field.key] ?? kitAccentOf(squad.colors)
            return <div key={field.key} className="flex items-center gap-2">
              <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">
                {field.label}
              </dt>
              <dd className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-3.5 rounded-md border border-white/15"
                  style={{ backgroundColor: swatchColor(color) }}
                />
                <span className="font-mono text-[10.5px] text-ink-muted">
                  {color.toUpperCase()}
                </span>
              </dd>
            </div>
          })}
        </dl>

        {squad.notes ? (
          <p className="mt-3 rounded-xl border border-line/70 bg-canvas/40 px-3 py-2.5 text-[12px] leading-5 text-ink-muted">
            {squad.notes}
          </p>
        ) : null}

        {links.length > 0 ? (
          <p className="mt-3 text-[11px] leading-4 text-ink-subtle" data-squad-links="">
            Linked in Studio:{' '}
            {links.map((link) => describeLinkedTeam(link)).join(' · ')}
          </p>
        ) : null}
      </Card>

      <Card className="min-w-0 p-4 sm:p-5">
        <SquadRoster
          squad={squad}
          onAddPlayer={onAddPlayer}
          onEditPlayer={onEditPlayer}
          onMovePlayer={onMovePlayer}
          onDeletePlayer={onDeletePlayer}
        />
      </Card>
    </div>
  )
}
