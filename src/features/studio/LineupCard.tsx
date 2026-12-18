import { Link } from 'react-router-dom'
import { CircleCheck, RefreshCw, TriangleAlert, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import type { SelectOption } from '@/components/ui/Select'
import {
  PLAYER_LABEL_MODES,
  PLAYER_LABEL_MODE_LABELS,
  getFormationsForFormat,
  isSquadCompatibleWithFormat,
} from '@/domain'
import type { MatchFormatId, PlayerLabelMode, SessionWorkspace, TeamSide } from '@/domain'
import { cn } from '@/lib/cn'
import { useStudioStore } from '@/store'
import { LineupSlotGrid } from './LineupSlotGrid'

const SIDES: readonly TeamSide[] = ['home', 'away']

const LABEL_MODE_SHORT: Record<PlayerLabelMode, string> = {
  number: 'Number',
  name: 'Name',
  'name-and-number': 'Name + No.',
}

interface LineupCardProps {
  workspace: SessionWorkspace
}

/**
 * Inspector lineup editor for the active format workspace: choose which side
 * to edit, link a compatible squad, pick a built-in or custom formation,
 * re-run automatic selection, review slots and switch 3D label modes. All
 * edits act on real in-memory data — no sample players are shown.
 */
export function LineupCard({ workspace }: LineupCardProps) {
  const format: MatchFormatId = workspace.format
  const squads = useStudioStore((state) => state.squads)
  const customFormations = useStudioStore((state) => state.customFormations)
  const activeSide = useStudioStore((state) => state.activeTeamSide)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const setActiveTeamSide = useStudioStore((state) => state.setActiveTeamSide)
  const assignSquad = useStudioStore((state) => state.assignSquad)
  const applyFormation = useStudioStore((state) => state.applyFormation)
  const autoPickLineup = useStudioStore((state) => state.autoPickLineup)
  const selectSlot = useStudioStore((state) => state.selectSlot)
  const setPlayerLabelMode = useStudioStore((state) => state.setPlayerLabelMode)

  const team = activeSide === 'home' ? workspace.home : workspace.away
  const teamLabel = activeSide === 'home' ? 'Home' : 'Away'
  const compatibleSquads = squads.filter((squad) => isSquadCompatibleWithFormat(squad, format))
  const squad = team.squadId
    ? (compatibleSquads.find((candidate) => candidate.id === team.squadId) ?? null)
    : null
  const formations = getFormationsForFormat(format, customFormations)
  const total = team.lineup.length
  const filled = team.lineup.filter((slot) => slot.playerId !== null).length
  const short = Boolean(team.squadId) && total > 0 && filled < total
  const existingSquadOption =
    team.squadId && !compatibleSquads.some((candidate) => candidate.id === team.squadId)
      ? [{ value: team.squadId, label: `${team.name} (incompatible)` }]
      : []

  const squadOptions: SelectOption<string>[] = [
    {
      value: '',
      label: compatibleSquads.length > 0 ? 'Unassigned' : 'No compatible squads yet',
    },
    ...existingSquadOption,
    ...compatibleSquads.map((candidate) => ({
      value: candidate.id,
      label: `${candidate.name} · ${candidate.players.length} players`,
    })),
  ]

  const formationOptions: SelectOption<string>[] = [
    { value: '', label: team.squadId ? 'Choose formation…' : 'Assign a squad first' },
    ...formations.map((formation) => ({
      value: formation.id,
      label: formation.isBuiltIn ? formation.name : `${formation.name} (custom)`,
    })),
  ]

  return (
    <Card className="p-4" data-lineup-card="" data-active-side={activeSide}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Users className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
          Lineup
        </h2>
        <Badge
          size="sm"
          tone={!team.squadId ? 'neutral' : short ? 'gold' : 'turf'}
          icon={short ? TriangleAlert : squad ? CircleCheck : undefined}
        >
          {team.squadId ? `${filled}/${total} picked` : 'No squad'}
        </Badge>
      </div>

      <div role="group" aria-label="Active team side" className="mt-3 grid grid-cols-2 gap-1.5">
        {SIDES.map((side) => {
          const active = activeSide === side
          const sideTeam = side === 'home' ? workspace.home : workspace.away
          return (
            <button
              key={side}
              type="button"
              aria-pressed={active}
              data-side-option={side}
              onClick={() => setActiveTeamSide(side)}
              className={cn(
                'flex h-9 min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 text-[11.5px] font-semibold transition-colors duration-200',
                active
                  ? 'border-turf-400/40 bg-turf-400/10 text-turf-100'
                  : 'border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink',
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="size-2.5 shrink-0 rounded-full border border-white/25"
                  style={{ backgroundColor: sideTeam.colors.primary }}
                  aria-hidden="true"
                />
                <span>{side === 'home' ? 'Home' : 'Away'}</span>
              </span>
              <span className="truncate font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] text-ink-subtle">
                {sideTeam.squadId ? sideTeam.shortName : 'Empty'}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-3 grid gap-2.5">
        <div data-squad-select="">
          <Select
            label={`${teamLabel} squad`}
            value={team.squadId ?? ''}
            onChange={(value) => assignSquad(activeSide, value ? value : null)}
            options={squadOptions}
          />
        </div>
        <div data-formation-select="">
          <Select
            label={`${teamLabel} formation`}
            value={team.formationId ?? ''}
            disabled={!team.squadId}
            onChange={(value) => {
              if (value) applyFormation(activeSide, value)
            }}
            options={formationOptions}
          />
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <p data-lineup-summary="" className="text-[11px] leading-4 text-ink-subtle">
          {team.squadId
            ? `${filled}/${total} starting slots filled · ${team.benchPlayerIds.length} on bench`
            : 'No squad linked to this side yet.'}
        </p>
        <button
          type="button"
          data-auto-pick=""
          disabled={!team.squadId}
          onClick={() => autoPickLineup(activeSide)}
          title="Re-run automatic position-fit selection for this side"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-raised/70 px-2.5 text-[11px] font-semibold text-ink transition-colors duration-200 hover:border-turf-400/35 hover:bg-surface-strong disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RefreshCw className="size-3" strokeWidth={2} aria-hidden="true" />
          Auto-pick
        </button>
      </div>

      {!team.squadId ? (
        <p className="mt-3 rounded-xl border border-dashed border-line-strong/70 bg-canvas/35 px-3 py-2.5 text-[11px] leading-4 text-ink-subtle">
          No squad is linked to {teamLabel.toLowerCase()}. Choose a compatible squad above or create
          players first in{' '}
          <Link
            to="/squads"
            className="font-semibold text-turf-200 underline-offset-2 hover:underline"
          >
            Squads
          </Link>
          .
        </p>
      ) : short ? (
        <p
          role="status"
          data-short-squad-warning=""
          className="mt-3 flex gap-2 rounded-xl border border-gold-300/30 bg-gold-300/[0.07] px-3 py-2.5 text-[11px] leading-4 text-gold-200"
        >
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>
            {squad && squad.players.length === 0
              ? 'The linked squad has no players yet. Add players in Squads, then use Auto-pick.'
              : `Short squad — ${filled} of ${total} slots filled. Auto-pick only uses suitable positions, so unfilled slots stay empty instead of forcing players out of role.`}
          </span>
        </p>
      ) : null}

      {team.lineup.length > 0 ? (
        <LineupSlotGrid
          team={team}
          squad={squad}
          side={activeSide}
          selectedSlot={selectedSlot}
          onSelectSlot={selectSlot}
        />
      ) : null}

      <div className="mt-3 border-t border-line/70 pt-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
          Player labels on pitch
        </p>
        <div
          role="group"
          aria-label="Player label mode"
          data-label-mode-group=""
          className="mt-2 grid grid-cols-3 gap-1.5"
        >
          {PLAYER_LABEL_MODES.map((mode) => {
            const active = workspace.display.playerLabelMode === mode
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                data-label-mode-option={mode}
                title={PLAYER_LABEL_MODE_LABELS[mode]}
                onClick={() => setPlayerLabelMode(mode)}
                className={cn(
                  'inline-flex h-7 items-center justify-center rounded-lg px-1.5 text-[10.5px] font-semibold transition-colors duration-200',
                  active
                    ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
                    : 'border border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink',
                )}
              >
                {LABEL_MODE_SHORT[mode]}
              </button>
            )
          })}
        </div>
      </div>
    </Card>
  )
}
