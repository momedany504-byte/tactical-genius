import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { MATCH_FORMATS } from '@/domain'
import type { Player, Squad } from '@/domain'
import { describeLinkedTeam } from './squadUi'
import type { LinkedTeam, PlayerTeamUse } from './squadUi'

interface SquadDeleteDialogsProps {
  squad: Squad | null
  player: Player | null
  selectedSquad: Squad | null
  squadLinks: LinkedTeam[]
  playerUses: PlayerTeamUse[]
  onDeleteSquad: () => void
  onDeletePlayer: () => void
  onCloseSquad: () => void
  onClosePlayer: () => void
}

/** Shared presentation of deletion consequences; the page owns the actions. */
export function SquadDeleteDialogs({
  squad, player, selectedSquad, squadLinks, playerUses,
  onDeleteSquad, onDeletePlayer, onCloseSquad, onClosePlayer,
}: SquadDeleteDialogsProps) {
  return (
    <>
      {squad ? (
        <ConfirmDialog
          open
          title={`Delete ${squad.name}?`}
          description="This cannot be undone in this session."
          confirmLabel="Delete squad"
          confirmDataAttr="confirm-delete-squad"
          onConfirm={onDeleteSquad}
          onClose={onCloseSquad}
        >
          <p>
            {squad.players.length > 0
              ? `The squad and its ${squad.players.length} ${squad.players.length === 1 ? 'player' : 'players'} will be removed from the library.`
              : 'The squad profile will be removed from the library.'}
          </p>
          {squadLinks.length > 0 ? (
            <p>
              It is linked in Studio ({squadLinks.map(describeLinkedTeam).join(' · ')}). Those
              teams reset to empty lineups with no squad assigned.
            </p>
          ) : <p>No Studio team is currently linked to this squad.</p>}
        </ConfirmDialog>
      ) : null}
      {selectedSquad && player ? (
        <ConfirmDialog
          open
          title={`Delete ${player.fullName}?`}
          description={`#${player.shirtNumber} · ${selectedSquad.name}`}
          confirmLabel="Delete player"
          confirmDataAttr="confirm-delete-player"
          onConfirm={onDeletePlayer}
          onClose={onClosePlayer}
        >
          <p>The player profile is permanently removed from this squad in the current session.</p>
          {playerUses.length > 0 ? (
            <p>
              They currently appear in {playerUses.length}{' '}
              {playerUses.length === 1 ? 'Studio lineup or bench' : 'Studio lineups or benches'} (
              {playerUses.map((use) => `${use.side === 'home' ? 'Home' : 'Away'} · ${MATCH_FORMATS[use.format].name}`).join(' · ')}
              ). Those references are cleared, including the armband if they were captain.
            </p>
          ) : <p>They are not currently listed in any Studio lineup or bench.</p>}
        </ConfirmDialog>
      ) : null}
    </>
  )
}
