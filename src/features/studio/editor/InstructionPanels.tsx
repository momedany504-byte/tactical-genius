import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { PLAYER_DUTY_OPTIONS, PLAYER_INSTRUCTION_TAGS, PLAYER_INSTRUCTION_TAG_LABELS, TEAM_MENTALITY_OPTIONS, TEAM_BUILD_UP_OPTIONS, TEAM_PRESSING_OPTIONS, TEAM_WIDTH_OPTIONS, TEAM_DEFENSIVE_LINE_OPTIONS, TEAM_TRANSITION_OPTIONS } from '@/domain'
import type { LineupSlot, PlayerInstruction, TeamSide, TeamTactics } from '@/domain'
import { useStudioStore } from '@/store'

const TEXTAREA = 'mt-1 min-h-20 w-full rounded-lg border border-line bg-canvas/60 p-2 text-[11px] text-ink'
const TACTIC_FIELDS = [
  { key: 'mentality', label: 'Mentality', options: TEAM_MENTALITY_OPTIONS },
  { key: 'buildUp', label: 'Build-up', options: TEAM_BUILD_UP_OPTIONS },
  { key: 'pressing', label: 'Pressing', options: TEAM_PRESSING_OPTIONS },
  { key: 'width', label: 'Width', options: TEAM_WIDTH_OPTIONS },
  { key: 'defensiveLine', label: 'Defensive line', options: TEAM_DEFENSIVE_LINE_OPTIONS },
  { key: 'transition', label: 'Transition', options: TEAM_TRANSITION_OPTIONS },
] as const

export function InstructionPanels() {
  const side = useStudioStore((state) => state.activeTeamSide)
  const selected = useStudioStore((state) => state.selectedSlot)
  const workspace = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!)
  const slot = selected ? workspace[selected.side].lineup.find((item) => item.id === selected.slotId) : null
  return <>
    {slot?.playerId && selected ? <Card className="p-4"><PlayerInstructions key={`${slot.id}:${JSON.stringify(slot.instruction)}`} slot={slot} side={selected.side} /></Card> : null}
    <Card className="p-4"><details data-team-instructions=""><summary className="cursor-pointer text-[12px] font-semibold text-ink">{side === 'home' ? 'Home' : 'Away'} team tactics</summary>
      <TeamInstructions key={`${workspace.format}:${side}:${JSON.stringify(workspace[side].tactics)}`} side={side} tactics={workspace[side].tactics} />
    </details></Card>
  </>
}

function TeamInstructions({ side, tactics }: { side: TeamSide; tactics: TeamTactics }) {
  const [draft, setDraft] = useState(tactics)
  const apply = useStudioStore((state) => state.setTeamTactics)
  return <form className="mt-3 space-y-3" data-team-tactics={JSON.stringify(tactics)} onSubmit={(event) => { event.preventDefault(); apply(side, draft) }}>
    <div className="grid grid-cols-2 gap-2">{TACTIC_FIELDS.map((field) => <Select key={field.key} label={field.label} value={draft[field.key]} options={field.options}
      onChange={(value) => setDraft({ ...draft, [field.key]: value })} />)}</div>
    <label className="block text-[11px] text-ink-muted">Team notes<textarea aria-label="Team notes" value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} maxLength={4000} className={TEXTAREA} /></label>
    <Button type="submit" data-apply-team-tactics="">Apply team tactics</Button>
  </form>
}

function PlayerInstructions({ slot, side }: { slot: LineupSlot; side: TeamSide }) {
  const [draft, setDraft] = useState<PlayerInstruction>(slot.instruction)
  const apply = useStudioStore((state) => state.setPlayerInstruction)
  return <form className="space-y-3" data-player-instructions={JSON.stringify(slot.instruction)} onSubmit={(event) => { event.preventDefault(); apply(side, slot.id, draft) }}>
    <h2 className="text-[12px] font-semibold text-ink">Player instructions · {slot.label}</h2>
    <Select label="Player duty" value={draft.duty} options={PLAYER_DUTY_OPTIONS} onChange={(value) => setDraft({ ...draft, duty: value as PlayerInstruction['duty'] })} />
    <fieldset><legend className="mb-2 text-[11px] text-ink-muted">Instruction tags</legend><div className="grid grid-cols-2 gap-2">
      {PLAYER_INSTRUCTION_TAGS.map((tag) => <label key={tag} className="flex items-start gap-1.5 text-[10.5px] text-ink-muted">
        <input type="checkbox" checked={draft.tags.includes(tag)} onChange={(event) => setDraft({ ...draft, tags: event.target.checked ? [...draft.tags, tag] : draft.tags.filter((item) => item !== tag) })} />
        {PLAYER_INSTRUCTION_TAG_LABELS[tag]}
      </label>)}
    </div></fieldset>
    <label className="block text-[11px] text-ink-muted">Player note<textarea aria-label="Player note" value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} maxLength={2000} className={TEXTAREA} /></label>
    <Button type="submit" data-apply-player-instructions="">Apply player instructions</Button>
  </form>
}
