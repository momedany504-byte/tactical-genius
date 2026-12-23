import { ArrowRightLeft, Pencil, Trash2, UserPlus, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconButton } from '@/components/ui/IconButton'
import {
  PLAYER_ATTRIBUTE_KEYS,
  PLAYER_POSITION_LABELS,
  sortPlayersByNumber,
} from '@/domain'
import type { Player, Squad } from '@/domain'
import { ATTRIBUTE_SHORT, playerInitials, readableTextOn, swatchColor } from './squadUi'

interface SquadRosterProps {
  squad: Squad
  onAddPlayer: () => void
  onEditPlayer: (player: Player) => void
  onMovePlayer: (player: Player) => void
  onDeletePlayer: (player: Player) => void
}

/**
 * Roster list for the selected squad, ordered by shirt number. Shows only
 * coach-entered information: identity, positions, role, optional attributes
 * and photo. No generated ratings or placeholder players appear.
 */
export function SquadRoster({
  squad,
  onAddPlayer,
  onEditPlayer,
  onMovePlayer,
  onDeletePlayer,
}: SquadRosterProps) {
  const players = sortPlayersByNumber(squad.players)

  return (
    <section aria-labelledby="squad-roster-heading" data-squad-roster={squad.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="squad-roster-heading" className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <UsersRound className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
          Roster
          <Badge size="sm" tone={players.length > 0 ? 'turf' : 'neutral'}>
            {players.length} {players.length === 1 ? 'player' : 'players'}
          </Badge>
        </h2>
        <Button variant="secondary" size="sm" onClick={onAddPlayer} data-add-player="">
          <UserPlus className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          Add player
        </Button>
      </div>

      {players.length === 0 ? (
        <EmptyState
          compact
          className="mt-3"
          icon={UserPlus}
          title="No players in this squad yet"
          description="Add real players with their shirt number, position and any optional attributes. Nothing is generated for you."
          action={
            <Button variant="primary" size="sm" onClick={onAddPlayer}>
              <UserPlus className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Add first player
            </Button>
          }
        />
      ) : (
        <ul className="mt-3 grid gap-2">
          {players.map((player) => {
            const shirtColor = swatchColor(squad.colors.primary)
            const attributeEntries = PLAYER_ATTRIBUTE_KEYS.flatMap((key) => {
              const value = player.attributes[key]
              return typeof value === 'number' ? [{ key, value }] : []
            })
            return (
              <li
                key={player.id}
                data-player-row={player.id}
                data-shirt-number={player.shirtNumber}
                className="rounded-xl border border-line/80 bg-canvas/40 p-3 transition-colors duration-200 hover:border-line-strong"
              >
                <div className="flex flex-wrap items-start gap-3">
                  {player.photoUrl ? (
                    <img
                      src={player.photoUrl}
                      alt=""
                      className="size-10 shrink-0 rounded-xl border border-line object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/10 font-mono text-[11px] font-bold"
                      style={{ backgroundColor: shirtColor, color: readableTextOn(shirtColor) }}
                    >
                      {playerInitials(player.fullName)}
                    </span>
                  )}

                  <div className="min-w-0 flex-1 basis-44">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="min-w-0 truncate text-[13px] font-semibold text-ink">
                        <bdi>{player.fullName}</bdi>
                      </p>
                      <span className="rounded-md border border-line bg-surface/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-turf-200">
                        #{player.shirtNumber}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-4 text-ink-muted">
                      {PLAYER_POSITION_LABELS[player.mainPosition]} ({player.mainPosition})
                      {player.secondaryPosition
                        ? ` · alt ${PLAYER_POSITION_LABELS[player.secondaryPosition]} (${player.secondaryPosition})`
                        : ''}
                      {player.tacticalRole ? ` · ${player.tacticalRole}` : ''}
                    </p>
                    {attributeEntries.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1" aria-label="Coach-entered attributes">
                        {attributeEntries.map(({ key, value }) => (
                          <span
                            key={key}
                            data-attribute-chip={`${key}:${value}`}
                            className="rounded-md border border-line/80 bg-surface/60 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-ink-muted"
                          >
                            {ATTRIBUTE_SHORT[key]} <span className="text-turf-200">{value}</span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <IconButton
                      label={`Edit ${player.fullName}`}
                      icon={Pencil}
                      size="sm"
                      onClick={() => onEditPlayer(player)}
                    />
                    <IconButton
                      label={`Move ${player.fullName} to another squad`}
                      icon={ArrowRightLeft}
                      size="sm"
                      onClick={() => onMovePlayer(player)}
                    />
                    <IconButton
                      label={`Delete ${player.fullName}`}
                      icon={Trash2}
                      size="sm"
                      onClick={() => onDeletePlayer(player)}
                    />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
