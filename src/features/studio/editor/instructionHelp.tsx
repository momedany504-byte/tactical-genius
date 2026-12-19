import { useState } from 'react'
import { CircleHelp, X } from 'lucide-react'
import type { PlayerDuty, PlayerInstructionTag } from '@/domain'
import { useLanguage } from '@/services/localization'
import { PLAYER_INSTRUCTION_HELP } from './instructionHelpData'

export function InstructionHelp({ instruction }: { instruction: PlayerDuty | PlayerInstructionTag }) {
  const { language } = useLanguage()
  const [open, setOpen] = useState(false)
  const copy = PLAYER_INSTRUCTION_HELP[instruction]
  const label = language === 'ar' ? `شرح: ${copy.label}` : `Explain: ${copy.label}`
  return <span className="relative inline-flex align-middle">
    <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="inline-grid size-6 shrink-0 place-items-center rounded-full text-ink-subtle hover:bg-white/10 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-turf-300" title={language === 'ar' ? 'عرض شرح التعليمات' : 'Show instruction explanation'}>
      {open ? <X className="size-3.5" aria-hidden="true" /> : <CircleHelp className="size-3.5" aria-hidden="true" />}
    </button>
    {open ? <span role="note" className="absolute start-0 top-full z-30 mt-1 w-56 rounded-lg border border-line bg-surface p-2.5 text-start text-[11px] font-normal leading-5 text-ink shadow-panel">{language === 'ar' ? copy.ar : copy.en}</span> : null}
  </span>
}
