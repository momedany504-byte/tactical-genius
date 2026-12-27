import type { Player, SessionWorkspace, Squad, TeamSide } from '@/domain'
import {
  formatLabel,
  packCopy,
  teamHeading,
} from './copy'
import type { PackLanguage } from './copy'
import { hasInstructionContent, instructionSummary } from './report'

export interface MatchDayBriefInput {
  workspace: SessionWorkspace
  squads: readonly Squad[]
  language: PackLanguage
  sessionName: string
  /** Optional edited report title; falls back to the session name. */
  title?: string | null
  /** Key notes edited in the report tab. */
  notes?: string | null
  analysisSummary?: string | null
}

export interface MatchDayBriefModel {
  title: string
  text: string
  characterCount: number
  shareUrl: string
  isEmpty: boolean
  playerCount: number
}

/** Pure WhatsApp share URL builder; recipient selection happens on WhatsApp. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

function playerIndex(squads: readonly Squad[]): Map<string, Player> {
  const map = new Map<string, Player>()
  for (const squad of squads) {
    for (const player of squad.players) {
      if (!map.has(player.id)) map.set(player.id, player)
    }
  }
  return map
}

function formationName(workspace: SessionWorkspace, side: TeamSide, language: PackLanguage): string {
  const raw = workspace[side].formationName.trim()
  if (!raw || raw.toLowerCase() === 'unassigned') return packCopy(language).noFormation
  return raw
}

/**
 * Generates a compact WhatsApp-friendly brief (WhatsApp `*bold*` / `_italic_`).
 * Players with instructions get them on the same line as their lineup entry.
 */
export function buildMatchDayBrief(input: MatchDayBriefInput): MatchDayBriefModel {
  const { workspace, squads, language } = input
  const copy = packCopy(language)
  const players = playerIndex(squads)
  const title = input.title?.trim() || input.sessionName.trim() || copy.matchDayReport
  const notes = (input.notes ?? '').trim()
  const analysis = (input.analysisSummary ?? '').trim()
  const lines: string[] = []
  let playerCount = 0
  let hasPlayersOrInstructions = false
  let hasTeamIdentity = false
  let hasFormation = false

  for (const side of ['home', 'away'] as const) {
    const team = workspace[side]
    const sideCopyName = copy[side]
    if (team.name.trim() && team.name.trim().toLocaleLowerCase() !== sideCopyName.toLocaleLowerCase()) {
      hasTeamIdentity = true
    }
    const formation = formationName(workspace, side, language)
    if (formation !== copy.noFormation) hasFormation = true
    lines.push(`*${teamHeading(team.name, side, language)}* — ${formation}`)

    let sideEntries = 0
    for (const slot of team.lineup) {
      const player = slot.playerId ? players.get(slot.playerId) : undefined
      const summary = instructionSummary(slot.instruction, language, { includeDefaultDuty: false })
      const meaningfulInstruction = hasInstructionContent(slot.instruction) && summary.length > 0
      if (!player && !meaningfulInstruction) continue
      sideEntries += 1
      hasPlayersOrInstructions = true
      if (player) playerCount += 1
      const playerLabel = player
        ? `#${player.shirtNumber} ${player.fullName.trim() || copy.noAssignedPlayersShort}`
        : slot.label
      const slotPart = player ? ` (${slot.label})` : ''
      const instructionPart = summary ? `: ${summary}` : ''
      lines.push(`- ${playerLabel}${slotPart}${instructionPart}`)
    }
    if (sideEntries === 0) lines.push(`- ${copy.noAssignedPlayersShort}`)
    lines.push('')
  }

  if (notes) {
    lines.push(`*${copy.keyNotesTitle}*`, notes, '')
  }
  if (analysis) {
    lines.push(`*${copy.analysisSummaryLabel}*`, analysis, '')
  }

  const isEmpty = !hasPlayersOrInstructions && !hasTeamIdentity && !hasFormation && !notes && !analysis
  if (isEmpty) {
    return {
      title,
      text: '',
      characterCount: 0,
      shareUrl: whatsappShareUrl(''),
      isEmpty: true,
      playerCount: 0,
    }
  }

  // Remove the blank line left by the last team section before the footer.
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  lines.push('', `_${copy.footerGeneratedBy}_`)
  const text = [`*${title}*`, `_${copy.briefFooter} · ${formatLabel(workspace.format, language)}_`, '', ...lines].join('\n')
  return {
    title,
    text,
    characterCount: Array.from(text).length,
    shareUrl: whatsappShareUrl(text),
    isEmpty: false,
    playerCount,
  }
}
