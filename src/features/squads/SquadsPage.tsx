import { useState } from 'react'
import { CircleCheck, Plus, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/toast/toastContext'
import type { EntityId, Player, Squad } from '@/domain'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { cn } from '@/lib/cn'
import { useStudioStore } from '@/store'
import { MovePlayerDialog } from './MovePlayerDialog'
import { PlayerFormDialog } from './PlayerFormDialog'
import { SquadDetailCard } from './SquadDetailCard'
import { SquadDeleteDialogs } from './SquadDeleteDialogs'
import { SquadFormDialog } from './SquadFormDialog'
import {
  FORMAT_SCOPE_LABELS,
  buildSquadDraft,
  findLinkedTeams,
  findPlayerTeamUses,
  readableTextOn,
  swatchColor,
  type PlayerDraft,
  type SquadDraft,
} from './squadUi'

type SquadDialogMode = 'create' | 'edit' | 'duplicate'

interface SquadDialogState {
  mode: SquadDialogMode
  squad: Squad | null
}

/**
 * Squads & players workspace (Phase 3). Real in-memory squad profiles and
 * rosters: create, edit, duplicate and delete squads; add, edit, move and
 * delete players. Nothing is preloaded and no data persists past a reload.
 */
import { ProjectStatus } from '@/features/sessions/ProjectStatus'

export function SquadsPage() {
  useDocumentTitle('Squads & Players')
  const { notify } = useToast()
  const squads = useStudioStore((state) => state.squads)
  const workspaces = useStudioStore((state) => state.session.workspaces)
  const createSquad = useStudioStore((state) => state.createSquad)
  const updateSquad = useStudioStore((state) => state.updateSquad)
  const deleteSquad = useStudioStore((state) => state.deleteSquad)
  const addPlayer = useStudioStore((state) => state.addPlayer)
  const updatePlayer = useStudioStore((state) => state.updatePlayer)
  const movePlayerToSquad = useStudioStore((state) => state.movePlayerToSquad)
  const deletePlayer = useStudioStore((state) => state.deletePlayer)

  const [selectedId, setSelectedId] = useState<EntityId | null>(null)
  const [squadDialog, setSquadDialog] = useState<SquadDialogState | null>(null)
  const [playerDialog, setPlayerDialog] = useState<{ player: Player | null } | null>(null)
  const [deletingSquad, setDeletingSquad] = useState<Squad | null>(null)
  const [deletingPlayer, setDeletingPlayer] = useState<Player | null>(null)
  const [movingPlayer, setMovingPlayer] = useState<Player | null>(null)

  const selectedSquad = squads.find((squad) => squad.id === selectedId) ?? squads[0] ?? null
  const totalPlayers = squads.reduce((total, squad) => total + squad.players.length, 0)

  const handleSquadSubmit = (draft: SquadDraft): boolean => {
    if (!squadDialog) return false
    if (squadDialog.mode === 'edit' && squadDialog.squad) {
      const changed = updateSquad(squadDialog.squad.id, draft)
      notify(
        changed
          ? { message: `Saved "${draft.name.trim()}"`, tone: 'success' }
          : { message: 'No changes to save.', tone: 'info' },
      )
      return true
    }
    const id = createSquad(draft)
    if (!id) {
      notify({ message: 'Could not save the squad — check the fields.', tone: 'error' })
      return false
    }
    setSelectedId(id)
    notify({
      message:
        squadDialog.mode === 'duplicate'
          ? `Duplicated as "${draft.name.trim()}" — roster is empty`
          : `Squad "${draft.name.trim()}" created`,
      tone: 'success',
    })
    return true
  }

  const handlePlayerSubmit = (draft: PlayerDraft): boolean => {
    if (!selectedSquad || !playerDialog) return false
    if (playerDialog.player) {
      const changed = updatePlayer(selectedSquad.id, playerDialog.player.id, draft)
      notify(
        changed
          ? { message: `Saved ${draft.fullName.trim()}`, tone: 'success' }
          : { message: 'No changes to save.', tone: 'info' },
      )
      return true
    }
    const id = addPlayer(selectedSquad.id, draft)
    if (!id) {
      notify({ message: 'Could not add the player — check the fields.', tone: 'error' })
      return false
    }
    notify({ message: `Added #${draft.shirtNumber} ${draft.fullName.trim()}`, tone: 'success' })
    return true
  }

  const handleConfirmDeleteSquad = () => {
    if (!deletingSquad) return
    const name = deletingSquad.name
    deleteSquad(deletingSquad.id)
    if (selectedId === deletingSquad.id) setSelectedId(null)
    setDeletingSquad(null)
    notify({ message: `Deleted squad "${name}"`, tone: 'success' })
  }

  const handleConfirmDeletePlayer = () => {
    if (!selectedSquad || !deletingPlayer) return
    const name = deletingPlayer.fullName
    deletePlayer(selectedSquad.id, deletingPlayer.id)
    setDeletingPlayer(null)
    notify({ message: `Deleted ${name}`, tone: 'success' })
  }

  const handleMovePlayer = (toSquadId: EntityId): boolean => {
    if (!selectedSquad || !movingPlayer) return false
    const moved = movePlayerToSquad(movingPlayer.id, selectedSquad.id, toSquadId)
    if (!moved) {
      notify({ message: 'Could not move the player — check the destination squad.', tone: 'error' })
      return false
    }
    const destination = squads.find((squad) => squad.id === toSquadId)
    notify({ message: `Moved ${movingPlayer.fullName} to ${destination?.name ?? 'squad'}`, tone: 'success' })
    return true
  }

  const deletingSquadLinks = deletingSquad ? findLinkedTeams(workspaces, deletingSquad.id) : []
  const deletingPlayerUses = deletingPlayer ? findPlayerTeamUses(workspaces, deletingPlayer.id) : []

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <ProjectStatus />
        <PageHeader
          eyebrow="Workspace · Team setup"
          title="Squads & players"
          description="Build reusable squad profiles and real player rosters, then link them to teams in Tactical Studio. Enter only what you know — attributes are optional and nothing is generated."
          icon={Users}
          meta={
            <Badge tone="turf" icon={CircleCheck}>
              Live · local library
            </Badge>
          }
          actions={
            <Button variant="primary" onClick={() => setSquadDialog({ mode: 'create', squad: null })} data-new-squad="">
              <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
              New squad
            </Button>
          }
        />

        {squads.length === 0 || !selectedSquad ? (
          <Card className="p-5 sm:p-6">
            <EmptyState
              icon={Users}
              title="No squads yet"
              description="Create your first squad profile, add players with their shirt numbers and positions, then assign the squad to Home or Away in Tactical Studio. No sample players are preloaded."
              action={
                <Button
                  variant="primary"
                  onClick={() => setSquadDialog({ mode: 'create', squad: null })}
                  data-new-squad-empty=""
                >
                  <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
                  Create squad
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,290px)_minmax(0,1fr)] lg:items-start xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <Card className="p-3 lg:sticky lg:top-20" data-squad-list="">
              <div className="flex items-center justify-between gap-2 px-1.5 pb-2 pt-1">
                <h2 className="text-[12px] font-semibold text-ink">Squad library</h2>
                <span className="font-mono text-[10px] text-ink-subtle">
                  {squads.length} {squads.length === 1 ? 'squad' : 'squads'} · {totalPlayers}{' '}
                  {totalPlayers === 1 ? 'player' : 'players'}
                </span>
              </div>
              <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
                {squads.map((squad) => {
                  const active = squad.id === selectedSquad.id
                  const color = swatchColor(squad.colors.primary)
                  return (
                    <li key={squad.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        data-squad-card={squad.id}
                        onClick={() => setSelectedId(squad.id)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl border px-2.5 py-2.5 text-left transition-colors duration-200',
                          active
                            ? 'border-turf-400/35 bg-turf-400/[0.07]'
                            : 'border-line/80 bg-canvas/35 hover:border-line-strong hover:bg-canvas/60',
                        )}
                      >
                        {squad.photoUrl ? <img src={squad.photoUrl} alt="" className="size-10 shrink-0 rounded-lg border border-line object-cover" /> : <span
                          aria-hidden="true"
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/15 font-mono text-[10px] font-bold"
                          style={{ backgroundColor: color, color: readableTextOn(color) }}
                        >
                          {squad.shortName}
                        </span>}
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              'block truncate text-[12.5px] font-semibold',
                              active ? 'text-ink' : 'text-ink-muted',
                            )}
                          >
                            {squad.name}
                          </span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-ink-subtle">
                            {FORMAT_SCOPE_LABELS[squad.formatScope]} · {squad.players.length}{' '}
                            {squad.players.length === 1 ? 'player' : 'players'}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className="mt-2 border-t border-line/70 px-1.5 pb-1 pt-2.5 text-[10.5px] leading-4 text-ink-subtle">
                Squads autosave in this browser and are shared by all sessions.
              </p>
            </Card>

            <SquadDetailCard
              squad={selectedSquad}
              onEdit={() => setSquadDialog({ mode: 'edit', squad: selectedSquad })}
              onDuplicate={() => setSquadDialog({ mode: 'duplicate', squad: selectedSquad })}
              onDelete={() => setDeletingSquad(selectedSquad)}
              onAddPlayer={() => setPlayerDialog({ player: null })}
              onEditPlayer={(player) => setPlayerDialog({ player })}
              onMovePlayer={setMovingPlayer}
              onDeletePlayer={setDeletingPlayer}
            />
          </div>
        )}
      </div>

      {squadDialog ? (
        <SquadFormDialog
          key={`${squadDialog.mode}-${squadDialog.squad?.id ?? 'new'}`}
          mode={squadDialog.mode}
          squad={squadDialog.squad}
          initialDraft={buildSquadDraft(squadDialog.mode, squadDialog.squad, squads)}
          onSubmit={handleSquadSubmit}
          onClose={() => setSquadDialog(null)}
        />
      ) : null}

      {selectedSquad && playerDialog ? (
        <PlayerFormDialog
          key={`${playerDialog.player?.id ?? 'new'}-${selectedSquad.id}`}
          squad={selectedSquad}
          player={playerDialog.player}
          onSubmit={handlePlayerSubmit}
          onClose={() => setPlayerDialog(null)}
        />
      ) : null}

      {selectedSquad && movingPlayer ? (
        <MovePlayerDialog
          player={movingPlayer}
          fromSquad={selectedSquad}
          squads={squads}
          onMove={handleMovePlayer}
          onClose={() => setMovingPlayer(null)}
        />
      ) : null}

      <SquadDeleteDialogs
        squad={deletingSquad}
        player={deletingPlayer}
        selectedSquad={selectedSquad}
        squadLinks={deletingSquadLinks}
        playerUses={deletingPlayerUses}
        onDeleteSquad={handleConfirmDeleteSquad}
        onDeletePlayer={handleConfirmDeletePlayer}
        onCloseSquad={() => setDeletingSquad(null)}
        onClosePlayer={() => setDeletingPlayer(null)}
      />
    </div>
  )
}
