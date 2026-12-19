import type { AnalysisPayload, TacticalFact } from '@/domain/analysis'
import type { MatchFormatId, SessionWorkspace, Squad } from '@/domain'
import type { Language } from '@/services/localization'

type SquadPrinciples = Pick<Squad, 'id' | 'name' | 'teamPrinciples'>

export function linkedTeamPrinciples(workspace: SessionWorkspace, squads: readonly SquadPrinciples[]) {
  const linkedIds = new Set([workspace.home.squadId, workspace.away.squadId].filter((id): id is string => id !== null))
  return squads
    .filter((squad) => linkedIds.has(squad.id) && Boolean(squad.teamPrinciples?.trim()))
    .map((squad) => ({ squadName: squad.name, principles: squad.teamPrinciples!.trim() }))
}

export function buildAnalysisPayload(input: {
  sessionId: string
  sessionName: string
  format: MatchFormatId
  workspace: SessionWorkspace
  facts: TacticalFact[]
  squads: readonly SquadPrinciples[]
  language: Language
  includeTeamPrinciples: boolean
}): AnalysisPayload {
  const principles = input.includeTeamPrinciples ? linkedTeamPrinciples(input.workspace, input.squads) : []
  return {
    schemaVersion: 1,
    sessionId: input.sessionId,
    sessionName: input.sessionName,
    format: input.format,
    workspace: structuredClone(input.workspace),
    facts: input.facts,
    language: input.language,
    ...(principles.length ? { teamPrinciples: principles } : {}),
  }
}
