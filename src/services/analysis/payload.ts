import { formationPointToGlobal, PLAYER_POSITION_LABELS } from '@/domain'
import type {
  AnalysisMatchFormat,
  AnalysisPayload,
  AnalysisPayloadEquipment,
  AnalysisPayloadPlayer,
  AnalysisPayloadTeam,
  TacticalFact,
} from '@/domain/analysis'
import type { MatchFormatId, SessionWorkspace, Squad, TeamSide } from '@/domain'
import type { Language } from '@/services/localization'

type SquadPrinciples = Pick<Squad, 'id' | 'name' | 'teamPrinciples'>
type SquadWithPlayers = Pick<Squad, 'id'> & { players?: Squad['players'] }

const MATCH_FORMAT_LABELS: Record<MatchFormatId, AnalysisMatchFormat> = {
  '11-a-side': '11v11',
  '7-a-side': '7v7',
  '5-a-side': '5v5-futsal',
}

export function analysisMatchFormat(format: MatchFormatId): AnalysisMatchFormat {
  return MATCH_FORMAT_LABELS[format]
}

export function linkedTeamPrinciples(workspace: SessionWorkspace, squads: readonly SquadPrinciples[]) {
  const linkedIds = new Set([workspace.home.squadId, workspace.away.squadId].filter((id): id is string => id !== null))
  return squads
    .filter((squad) => linkedIds.has(squad.id) && Boolean(squad.teamPrinciples?.trim()))
    .map((squad) => ({ squadName: squad.name, principles: squad.teamPrinciples!.trim() }))
}

function buildTeamPayload(workspace: SessionWorkspace, side: TeamSide, squads: readonly SquadWithPlayers[]): AnalysisPayloadTeam {
  const team = workspace[side]
  const squad = squads.find((item) => item.id === team.squadId)
  const players: AnalysisPayloadPlayer[] = []
  for (const slot of team.lineup) {
    if (!slot.playerId) continue
    const player = squad?.players?.find((item) => item.id === slot.playerId)
    const point = formationPointToGlobal(slot, side)
    const instructionTags = slot.instruction.tags.length ? { instructionTags: [...slot.instruction.tags] } : {}
    const note = slot.instruction.note.trim() ? { note: slot.instruction.note.trim() } : {}
    players.push({
      id: slot.playerId,
      name: player?.fullName ?? slot.label,
      number: player?.shirtNumber ?? 0,
      role: player?.tacticalRole?.trim() || PLAYER_POSITION_LABELS[slot.position],
      position: slot.position,
      slot: slot.label,
      duty: slot.instruction.duty,
      x: point.x,
      y: point.y,
      ...instructionTags,
      ...note,
    })
  }
  return { name: team.name, formation: team.formationName, players }
}

function buildEquipmentPayload(workspace: SessionWorkspace): AnalysisPayloadEquipment[] {
  return (workspace.equipment ?? []).map((item) => ({
    id: item.id,
    type: item.type,
    label: item.label,
    x: item.x,
    y: item.y,
    rotation: item.rotation,
    color: item.color,
  }))
}

export function buildAnalysisPayload(input: {
  sessionId: string
  sessionName: string
  format: MatchFormatId
  workspace: SessionWorkspace
  facts: TacticalFact[]
  squads: readonly (SquadPrinciples & { players?: Squad['players'] })[]
  language: Language
  includeTeamPrinciples: boolean
  liveBroadcast?: boolean
  vip?: boolean
}): AnalysisPayload {
  const principles = input.includeTeamPrinciples ? linkedTeamPrinciples(input.workspace, input.squads) : []
  const squadsWithPlayers: readonly SquadWithPlayers[] = input.squads
  return {
    schemaVersion: 1,
    sessionId: input.sessionId,
    sessionName: input.sessionName,
    format: input.format,
    matchFormat: analysisMatchFormat(input.format),
    workspace: structuredClone(input.workspace),
    facts: input.facts,
    language: input.language,
    teams: {
      home: buildTeamPayload(input.workspace, 'home', squadsWithPlayers),
      away: buildTeamPayload(input.workspace, 'away', squadsWithPlayers),
    },
    equipment: buildEquipmentPayload(input.workspace),
    ...(principles.length ? { teamPrinciples: principles } : {}),
    ...(input.liveBroadcast ? { liveBroadcast: true } : {}),
    ...(input.vip ? { vip: true } : {}),
  }
}
