import { Star, UserRound, X } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import type { SelectOption } from '@/components/ui/Select'
import { PLAYER_POSITION_LABELS } from '@/domain'
import type { EntityId, Player, SessionWorkspace } from '@/domain'
import { useStudioStore } from '@/store'
import { getContrastText, resolveTokenKit } from './scene/playerTokens3d'

interface SelectedSlotCardProps {
  workspace: SessionWorkspace
}

/**
 * Details and actions for the currently selected lineup slot: player profile,
 * slot coordinates, captaincy, bench replacement / filling and returning the
 * starter to the bench. Renders nothing when no slot is selected.
 */
export function SelectedSlotCard({ workspace }: SelectedSlotCardProps) {
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const squads = useStudioStore((state) => state.squads)
  const swapLineupSlot = useStudioStore((state) => state.swapLineupSlot)
  const vacateLineupSlot = useStudioStore((state) => state.vacateLineupSlot)
  const makeCaptain = useStudioStore((state) => state.makeCaptain)
  const clearSlotSelection = useStudioStore((state) => state.clearSlotSelection)

  if (!selectedSlot) return null
  const team = selectedSlot.side === 'home' ? workspace.home : workspace.away
  const slot = team.lineup.find((candidate) => candidate.id === selectedSlot.slotId)
  if (!slot) return null

  const squad = team.squadId
    ? (squads.find((candidate) => candidate.id === team.squadId) ?? null)
    : null
  const playerById = new Map(
    (squad?.players ?? []).map((candidate) => [candidate.id, candidate] as const),
  )
  const player: Player | null = slot.playerId
    ? (playerById.get(slot.playerId) ?? null)
    : null
  const bench = team.benchPlayerIds.flatMap((id) => {
    const benchPlayer = playerById.get(id)
    return benchPlayer ? [benchPlayer] : []
  })
  const isCaptain = Boolean(player && team.captainId === player.id)
  const sideLabel = selectedSlot.side === 'home' ? 'Home' : 'Away'
  const kit = player ? resolveTokenKit(team.colors, player, slot.position) : null

  const replaceOptions: SelectOption<string>[] = [
    {
      value: '',
      label:
        bench.length > 0
          ? `Choose from ${bench.length} bench player${bench.length === 1 ? '' : 's'}…`
          : 'No bench players available',
    },
    ...bench.map((benchPlayer) => ({
      value: benchPlayer.id,
      label: `#${benchPlayer.shirtNumber} ${benchPlayer.fullName} · ${benchPlayer.mainPosition}`,
    })),
  ]

  const handleReplace = (value: EntityId | string) => {
    if (value) swapLineupSlot(selectedSlot.side, slot.id, value)
  }

  return (
    <Card
      className="p-4"
      data-selected-slot-card=""
      data-selected-slot-id={slot.id}
      data-selected-slot-side={selectedSlot.side}
      data-slot-x={slot.x}
      data-slot-y={slot.y}
      data-selected-player-id={player?.id ?? ''}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <UserRound className="size-3.5 text-gold-300" strokeWidth={1.9} aria-hidden="true" />
          Selected slot
        </h2>
        <div className="flex items-center gap-1.5">
          <Badge size="sm" tone="neutral">
            {slot.label} · {sideLabel}
          </Badge>
          <button
            type="button"
            aria-label="Deselect slot"
            title="Deselect slot"
            data-deselect-slot=""
            onClick={clearSlotSelection}
            className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-canvas/40 text-ink-muted transition-colors duration-200 hover:border-line-strong hover:text-ink"
          >
            <X className="size-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {player && kit ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            {player.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={`${player.fullName} profile`}
                className="size-12 shrink-0 rounded-xl border border-line object-cover"
              />
            ) : (
              <span
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/15 font-mono text-[15px] font-bold"
                style={{ backgroundColor: kit.shirt, color: getContrastText(kit.shirt) }}
                aria-hidden="true"
              >
                #{player.shirtNumber}
              </span>
            )}
            <div className="min-w-0">
              <p data-selected-player-name="" className="truncate text-[13px] font-semibold text-ink">
                <bdi>{player.fullName}</bdi>
              </p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                #{player.shirtNumber} · {PLAYER_POSITION_LABELS[player.mainPosition]}
                {player.secondaryPosition ? ` / ${player.secondaryPosition}` : ''}
              </p>
              {player.tacticalRole ? (
                <p className="mt-0.5 truncate text-[10.5px] text-ink-subtle"><bdi>{player.tacticalRole}</bdi></p>
              ) : null}
            </div>
          </div>
          {isCaptain ? (
            <span data-selected-captain="true" className="mt-2.5 inline-flex">
              <Badge size="sm" tone="gold" icon={Star}>
                Captain
              </Badge>
            </span>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {isCaptain ? (
              <Button
                variant="secondary"
                size="sm"
                data-clear-captain=""
                onClick={() => makeCaptain(selectedSlot.side, null)}
              >
                Remove armband
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                data-make-captain=""
                onClick={() => makeCaptain(selectedSlot.side, player.id)}
              >
                <Star className="size-3.5" strokeWidth={2} aria-hidden="true" />
                Make captain
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              data-vacate-slot=""
              onClick={() => vacateLineupSlot(selectedSlot.side, slot.id)}
            >
              Move to bench
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-line-strong/70 bg-canvas/35 px-3 py-2.5 text-[11.5px] leading-5 text-ink-muted">
          Empty slot — no player is assigned here. Fill it from the bench below, or add players to
          the linked squad and run Auto-pick.
        </p>
      )}

      <div className="mt-3 rounded-xl border border-line/80 bg-canvas/40 px-3 py-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
          Slot coordinates
        </p>
        <p
          data-selected-slot-coords={`${slot.x},${slot.y}`}
          className="mt-1 font-mono text-[11.5px] font-medium text-turf-200"
        >
          X {slot.x.toFixed(2)} · Y {slot.y.toFixed(2)}
        </p>
        <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
          Team-relative 0–1. Drag the player token on the pitch to fine-tune it live.
        </p>
      </div>

      <div className="mt-3" data-replace-select="">
        <Select
          label={player ? 'Replace with bench player' : 'Fill empty slot from bench'}
          value=""
          disabled={bench.length === 0}
          onChange={handleReplace}
          options={replaceOptions}
        />
      </div>
    </Card>
  )
}
