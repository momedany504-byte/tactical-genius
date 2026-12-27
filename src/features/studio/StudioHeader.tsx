import { Presentation, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { PageHeader } from '@/components/ui/PageHeader'
import { MATCH_FORMATS } from '@/domain'
import type { MatchFormatId, PitchStandard } from '@/domain'
import { LocalSaveBadge } from '@/features/project-files/LocalSaveStatus'

interface StudioHeaderProps {
  format: MatchFormatId
  standard: PitchStandard
}

/** Studio page heading with the active pitch standard. Quick format switching lives above the pitch. */
export function StudioHeader({ format, standard }: StudioHeaderProps) {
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
          <LocalSaveBadge />
        </>
      }
    />
  )
}
