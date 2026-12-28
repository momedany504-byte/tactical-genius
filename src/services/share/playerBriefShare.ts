import { matchweekToPlayerBrief } from '../../domain/index.js'
import type { ClubBrandKit, Matchweek, SessionWorkspace, Squad } from '../../domain/index.js'
import { resolvePackBranding } from '../matchDayPack/branding.js'
import { buildSharedBoardPayload } from './sharePayload.js'
import type { SharedBoardPayload } from './sharePayload.js'

export interface PlayerBriefShareInput {
  matchweek: Matchweek
  /** A real workspace in the Matchweek format; used only to satisfy the safe share contract. */
  workspace: SessionWorkspace
  squads: readonly Squad[]
  brandKit?: ClubBrandKit | null
  isPro?: boolean
  language: 'en' | 'ar'
}

/**
 * Builds a read-only share payload with the same strict snapshot validation as
 * a board share, adding the compact Player Brief data in an optional field.
 */
export function buildPlayerBriefSharePayload(input: PlayerBriefShareInput): SharedBoardPayload {
  if (input.workspace.format !== input.matchweek.format) {
    throw new Error('The linked board format must match the Matchweek format.')
  }
  const brief = matchweekToPlayerBrief(input.matchweek)
  const branding = resolvePackBranding(input.brandKit, { pro: input.isPro !== false })
  const title = input.language === 'ar'
    ? `موجز اللاعبين · ${brief.title}`
    : `Player Brief · ${brief.title}`
  return buildSharedBoardPayload({
    session: { name: title, description: input.language === 'ar' ? 'موجز أسبوع المباراة للقراءة فقط' : 'Read-only Matchweek player brief' },
    workspace: input.workspace,
    squads: input.squads,
    language: input.language,
    notes: '',
    branding: {
      source: branding.source,
      teamName: branding.teamName,
      coachName: branding.coachName,
      primaryColor: branding.primaryColor,
      secondaryColor: branding.secondaryColor,
      logoDataUrl: branding.logoDataUrl,
      watermark: branding.watermark,
    },
    playerBrief: {
      ...brief,
      branding: {
        source: branding.source,
        teamName: branding.teamName,
        coachName: branding.coachName,
        primaryColor: branding.primaryColor,
        secondaryColor: branding.secondaryColor,
        logoDataUrl: branding.logoDataUrl,
      },
    },
  })
}
