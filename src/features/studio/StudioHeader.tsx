import { Presentation, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { PageHeader } from '@/components/ui/PageHeader'
import { MATCH_FORMATS } from '@/domain'
import type { MatchFormatId, PitchStandard } from '@/domain'
import { FormatSelector } from './FormatSelector'

interface StudioHeaderProps {
  format: MatchFormatId
  standard: PitchStandard
  onFormatChange: (format: MatchFormatId) => void
}

/** Studio page heading with the live format selector and real pitch-standard badge. */
export function StudioHeader({ format, standard, onFormatChange }: StudioHeaderProps) {
  const info = MATCH_FORMATS[format]

  return (
    <PageHeader
      eyebrow="Workspace · Tactical board"
      title="Tactical Studio"
      description="Link squads, apply formations and move players on three format-accurate pitches. Draw tactical plans, edit player and team instructions, and undo or redo your changes."
      icon={Presentation}
      meta={
        <>
          <Badge tone={standard === 'official' ? 'turf' : 'gold'} icon={ShieldCheck}>
            {standard === 'official' ? 'Official' : 'Training'}
          </Badge>
          <Badge tone="neutral">{info.venue === 'indoor' ? 'Indoor court' : 'Outdoor grass'}</Badge>
        </>
      }
      actions={<FormatSelector value={format} onChange={onFormatChange} />}
    />
  )
}
