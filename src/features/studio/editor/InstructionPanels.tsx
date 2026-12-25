import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { PLAYER_DUTY_OPTIONS, PLAYER_INSTRUCTION_TAG_GROUPS, PLAYER_INSTRUCTION_TAG_LABELS, TEAM_MENTALITY_OPTIONS, TEAM_BUILD_UP_OPTIONS, TEAM_PRESSING_OPTIONS, TEAM_WIDTH_OPTIONS, TEAM_DEFENSIVE_LINE_OPTIONS, TEAM_TRANSITION_OPTIONS, createDefaultPlayerInstruction } from '@/domain'
import { togglePlayerInstructionTag } from '@/domain/tactics'
import type { LineupSlot, PlayerInstruction, TeamSide, TeamTactics } from '@/domain'
import { useStudioStore } from '@/store'
import { InstructionHelp } from './instructionHelp'
import { useLanguage } from '@/services/localization'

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
  const { t } = useLanguage()
  const side = useStudioStore((state) => state.activeTeamSide)
  const selected = useStudioStore((state) => state.selectedSlot)
  const workspace = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!)
  const slot = selected ? workspace[selected.side].lineup.find((item) => item.id === selected.slotId) : null
  return <>
    {slot?.playerId && selected ? <Card className="p-4"><PlayerInstructions key={`${slot.id}:${JSON.stringify(slot.instruction)}`} slot={slot} side={selected.side} /></Card> : null}
    <Card className="p-4"><details data-team-instructions=""><summary className="cursor-pointer text-[12px] font-semibold text-ink">{t(side === 'home' ? 'Home team tactics' : 'Away team tactics')}</summary>
      <TeamInstructions key={`${workspace.format}:${side}:${JSON.stringify(workspace[side].tactics)}`} side={side} tactics={workspace[side].tactics} />
    </details></Card>
  </>
}

function TeamInstructions({ side, tactics }: { side: TeamSide; tactics: TeamTactics }) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState(tactics)
  const apply = useStudioStore((state) => state.setTeamTactics)
  return <form className="mt-3 space-y-3" data-team-tactics={JSON.stringify(tactics)} onSubmit={(event) => { event.preventDefault(); apply(side, draft) }}>
    <div className="grid grid-cols-2 gap-2">{TACTIC_FIELDS.map((field) => <Select key={field.key} label={t(field.label)} value={draft[field.key]} options={field.options.map((option) => ({ ...option, label: t(option.label) }))}
      onChange={(value) => setDraft({ ...draft, [field.key]: value })} />)}</div>
    <label className="block text-[11px] text-ink-muted">{t('Team notes')}<textarea aria-label={t('Team notes')} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} maxLength={4000} className={TEXTAREA} /></label>
    <Button type="submit" data-apply-team-tactics="">{t('Apply team tactics')}</Button>
  </form>
}

function PlayerInstructions({ slot, side }: { slot: LineupSlot; side: TeamSide }) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState<PlayerInstruction>(slot.instruction)
  const apply = useStudioStore((state) => state.setPlayerInstruction)
  return <form className="space-y-3" data-player-instructions={JSON.stringify(slot.instruction)} onSubmit={(event) => { event.preventDefault(); apply(side, slot.id, draft) }}>
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-[12px] font-semibold text-ink">{t('Player instructions')} · {slot.label}</h2>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0"
        data-reset-player-instructions={slot.id}
        title={t('Reset player instructions')}
        onClick={() => {
          const defaults = createDefaultPlayerInstruction()
          setDraft(defaults)
          apply(side, slot.id, defaults)
        }}
      >{t('Reset')}</Button>
    </div>
    <fieldset><legend className="mb-2 text-[11px] text-ink-muted">{t('Player duty')}</legend><div className="grid grid-cols-3 gap-1.5">
      {PLAYER_DUTY_OPTIONS.map(({ value, label }) => <label key={value} className="flex min-w-0 items-center gap-0.5 rounded-lg border border-line px-1.5 text-[10.5px] text-ink-muted"><input type="radio" name={`duty-${slot.id}`} checked={draft.duty === value} onChange={() => setDraft({ ...draft, duty: value })} />{t(label)}<InstructionHelp instruction={value} /></label>)}
    </div></fieldset>
    <fieldset><legend className="mb-2 text-[11px] text-ink-muted">{t('Instruction tags')}</legend>
      <div className="space-y-3" data-instruction-tag-groups="">
        {PLAYER_INSTRUCTION_TAG_GROUPS.map((group) => (
          <section
            key={group.id}
            data-instruction-tag-group={group.id}
            aria-labelledby={`instruction-group-${slot.id}-${group.id}`}
            className="border-t border-line/60 pt-2.5 first:border-t-0 first:pt-0"
          >
            <h3 id={`instruction-group-${slot.id}-${group.id}`} className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
              {t(group.label)}
            </h3>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
              {group.tags.map((tag) => <label key={tag} className="flex min-w-0 items-start gap-1 text-[10.5px] text-ink-muted">
                <input className="mt-0.5" type="checkbox" checked={draft.tags.includes(tag)} onChange={(event) => setDraft({ ...draft, tags: togglePlayerInstructionTag(draft.tags, tag, event.target.checked) })} />
                <span className="min-w-0 flex-1">{t(PLAYER_INSTRUCTION_TAG_LABELS[tag])}</span><InstructionHelp instruction={tag} />
              </label>)}
            </div>
          </section>
        ))}
      </div>
    </fieldset>
    <p data-conflict-note="" className="text-[10.5px] leading-4 text-ink-subtle">{t('Conflicting instructions turn each other off automatically.')}</p>
    <p data-keyframe-note="" className="rounded-lg border border-line/70 bg-canvas/40 p-2 text-[10.5px] leading-4 text-ink-subtle">{t('Changes apply to Auto Match Simulation runs. Saved Studio keyframes are not overwritten.')}</p>
    <p data-format-note="" className="text-[10.5px] leading-4 text-ink-subtle">{t('Bilingual, format-aware instructions: 11-a-side, 7-a-side and 5-a-side futsal.')}</p>
    <label className="block text-[11px] text-ink-muted">{t('Player note')}<textarea aria-label={t('Player note')} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} maxLength={2000} className={TEXTAREA} /></label>
    <Button type="submit" data-apply-player-instructions="">{t('Apply player instructions')}</Button>
  </form>
}
