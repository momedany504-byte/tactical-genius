import type { EntityId, Squad, TeamSetup, TeamSide } from '@/domain'
import { cn } from '@/lib/cn'

interface LineupSlotGridProps {
  team: TeamSetup
  squad: Squad | null
  side: TeamSide
  selectedSlot: { side: TeamSide; slotId: EntityId } | null
  onSelectSlot: (side: TeamSide, slotId: EntityId) => void
}

function surname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return parts.at(-1) ?? fullName
}

/**
 * Compact, keyboard-accessible list of the active team's starting slots.
 * Buttons show the slot label plus the picked player's shirt number and
 * surname (or an honest "Empty" state) and select the slot for editing.
 */
export function LineupSlotGrid({ team, squad, side, selectedSlot, onSelectSlot }: LineupSlotGridProps) {
  const playerById = new Map((squad?.players ?? []).map((player) => [player.id, player] as const))

  return (
    <div
      role="group"
      aria-label="Starting lineup slots"
      data-lineup-slot-grid=""
      className="mt-3 grid grid-cols-2 gap-1.5"
    >
      {team.lineup.map((slot) => {
        const player = slot.playerId ? (playerById.get(slot.playerId) ?? null) : null
        const active = selectedSlot?.side === side && selectedSlot.slotId === slot.id
        const text = player ? `#${player.shirtNumber} ${surname(player.fullName)}` : 'Empty'
        return (
          <button
            key={slot.id}
            type="button"
            aria-pressed={active}
            data-lineup-slot={slot.id}
            data-slot-label={slot.label}
            data-slot-empty={player ? 'false' : 'true'}
            title={
              player
                ? `${slot.label} · #${player.shirtNumber} ${player.fullName}`
                : `${slot.label} · Empty slot`
            }
            onClick={() => onSelectSlot(side, slot.id)}
            className={cn(
              'flex h-8 min-w-0 items-center gap-1.5 rounded-lg border px-2 text-left text-[11px] font-medium transition-colors duration-150',
              active
                ? 'border-gold-300/70 bg-gold-300/10 text-gold-200'
                : 'border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink',
            )}
          >
            <span className="w-7 shrink-0 font-mono text-[9.5px] font-bold uppercase tracking-[0.04em] text-turf-200">
              <bdi>{slot.label}</bdi>
            </span>
            <span className={cn('truncate', !player && 'text-ink-subtle')}><bdi>{text}</bdi></span>
          </button>
        )
      })}
    </div>
  )
}
