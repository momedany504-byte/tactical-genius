import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Select } from '@/components/ui/Select'
import type { Player, Squad } from '@/domain'

interface MovePlayerDialogProps {
  player: Player
  fromSquad: Squad
  squads: readonly Squad[]
  onMove: (toSquadId: string) => boolean
  onClose: () => void
}

/**
 * Moves a player to another squad. Shirt-number clashes are surfaced before
 * confirming, and the side effects on linked Studio lineups are spelled out.
 */
export function MovePlayerDialog({ player, fromSquad, squads, onMove, onClose }: MovePlayerDialogProps) {
  const targets = squads.filter((squad) => squad.id !== fromSquad.id)
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '')
  const [error, setError] = useState<string | null>(null)

  const target = targets.find((squad) => squad.id === targetId) ?? null
  const clash = target?.players.find((candidate) => candidate.shirtNumber === player.shirtNumber) ?? null
  const options = targets.map((squad) => ({
    value: squad.id,
    label: `${squad.name} · ${squad.players.length} players`,
  }))

  const handleConfirm = () => {
    if (!target) {
      setError('Choose a destination squad.')
      return
    }
    if (clash) {
      setError(`Shirt number ${player.shirtNumber} is already used by ${clash.fullName} in ${target.name}.`)
      return
    }
    if (onMove(target.id)) onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Move ${player.fullName}`}
      description={`#${player.shirtNumber} · currently in ${fromSquad.name}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleConfirm} disabled={targets.length === 0} data-move-player-confirm="">
            Move player
          </Button>
        </>
      }
    >
      <div data-move-player-form="" className="grid gap-3">
        {targets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong/70 bg-canvas/35 px-3.5 py-3 text-[12px] leading-5 text-ink-muted">
            There is no other squad to move this player to yet. Create another squad first.
          </p>
        ) : (
          <>
            <div data-field="move-target">
              <Select
                label="Destination squad"
                value={targetId}
                onChange={(value) => {
                  setTargetId(value)
                  setError(null)
                }}
                options={options}
              />
            </div>
            {clash ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-gold-300/30 bg-gold-300/[0.07] px-3 py-2.5 text-[11.5px] leading-4 text-gold-200"
              >
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>
                  Shirt number {player.shirtNumber} is already used by {clash.fullName} in {target?.name}. Edit
                  the player&apos;s number first, then move them.
                </span>
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-[11.5px] leading-4 text-red-300">
                {error}
              </p>
            ) : null}
            <p className="text-[11.5px] leading-5 text-ink-subtle">
              Moving removes the player from lineups and benches linked to {fromSquad.name}, then adds them
              to the bench of teams linked to {target?.name ?? 'the destination squad'}. Their number,
              positions, role, attributes and photo are kept.
            </p>
          </>
        )}
      </div>
    </Dialog>
  )
}
