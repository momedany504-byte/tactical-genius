import { MATCH_FORMAT_IDS } from '@/domain'
import type { MatchFormatId, Matchweek, MatchweekLink, MatchweekLinkKind, SessionWorkspace, TacticalSession } from '@/domain'
import { readAnalysisHistory, readQueuedAnalysisHistory } from '@/services/analysis/history'
import { readTelestratorClipReferences } from '@/features/telestrator/clipLibrary'

/** A picker option that points at existing data instead of copying it. */
export interface MatchweekPickerItem {
  key: string
  kind: MatchweekLinkKind
  referenceId: string
  label: string
  meta: string
  sessionId?: string
  format?: MatchFormatId
}

export type MatchweekPickerGroups = Record<MatchweekLinkKind, MatchweekPickerItem[]>

/**
 * Builds Matchweek link options from the live local libraries. Sessions are
 * the saved board catalog; Studio Boards are individual format workspaces in
 * those sessions. Reports and clip references use their existing local IDs.
 */
export function readMatchweekPickerGroups(sessions: readonly TacticalSession[]): MatchweekPickerGroups {
  const groups: MatchweekPickerGroups = { session: [], board: [], report: [], telestrator: [] }
  for (const session of sessions) {
    groups.session.push({
      key: `session:${session.id}`, kind: 'session', referenceId: session.id,
      label: session.name, meta: session.description || session.activeFormat, sessionId: session.id,
    })
    for (const format of MATCH_FORMAT_IDS) {
      if (!session.workspaces[format]) continue
      groups.board.push({
        key: `board:${session.id}:${format}`, kind: 'board', referenceId: `${session.id}:${format}`,
        label: session.name, meta: format, sessionId: session.id, format,
      })
    }
  }
  const seenReports = new Set<string>()
  for (const result of readQueuedAnalysisHistory()) {
    if (seenReports.has(result.analysisId)) continue
    seenReports.add(result.analysisId)
    groups.report.push({
      key: `report:${result.analysisId}`, kind: 'report', referenceId: result.analysisId,
      label: result.result.executive_summary.slice(0, 90) || result.analysisId,
      meta: result.createdAt,
    })
  }
  for (const result of readAnalysisHistory()) {
    if (seenReports.has(result.analysisId)) continue
    seenReports.add(result.analysisId)
    const title = result.findings[0]?.title ?? result.analysisId
    groups.report.push({
      key: `report:${result.analysisId}`, kind: 'report', referenceId: result.analysisId,
      label: title, meta: result.createdAt,
    })
  }
  for (const clip of readTelestratorClipReferences()) {
    groups.telestrator.push({
      key: `telestrator:${clip.id}`, kind: 'telestrator', referenceId: clip.id,
      label: clip.name, meta: clip.kind, 
    })
  }
  return groups
}

/** First linked board reference usable for deep-linking/exporting the plan. */
export function firstMatchweekBoardLink(matchweek: Matchweek, format?: MatchFormatId): MatchweekLink | null {
  for (const links of Object.values(matchweek.links)) {
    for (const link of links) {
      if ((link.kind === 'board' || link.kind === 'session') && link.sessionId) {
        if (!format || !link.format || link.format === format) return link
      }
    }
  }
  return null
}

/** Resolves a linked session workspace in the Matchweek format, if one exists. */
export function resolveMatchweekWorkspace(
  matchweek: Matchweek,
  sessions: readonly TacticalSession[],
): SessionWorkspace | null {
  for (const links of Object.values(matchweek.links)) {
    for (const link of links) {
      if (link.kind !== 'board' && link.kind !== 'session') continue
      const session = sessions.find((candidate) => candidate.id === link.sessionId)
      const workspace = session?.workspaces[matchweek.format]
      if (workspace) return workspace
    }
  }
  return null
}
