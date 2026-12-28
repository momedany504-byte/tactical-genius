import type { ProjectData } from './project'
import type { Formation, Matchweek, Squad, TacticalSession } from '@/domain'
import { createId } from '@/lib/id'

interface MergeOptions {
  /** Appended to a renamed conflicting board title (e.g. " (Imported)"). */
  boardSuffix: string
  now?: () => string
  makeId?: (prefix: 'squad' | 'player' | 'formation' | 'session' | 'matchweek') => string
}

const META_KEYS = new Set(['updatedAt', 'createdAt', 'savedAt'])

/** Structural comparison that ignores the save timestamps the app rewrites constantly. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !META_KEYS.has(key))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    )
  }
  return value
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
}

function trimmedWithSuffix(name: string, suffix: string): string {
  const max = 200
  const room = Math.max(0, max - suffix.length)
  return `${name.slice(0, room).trimEnd()}${suffix}`.slice(0, max)
}

/**
 * Non-destructive union of two validated projects. IDs that collide without
 * identical content are given fresh identities, and all session references to
 * renamed squads, players and formations are remapped. Nothing in `target` is
 * replaced; the returned data is always a new object.
 */
export function mergeProjectData(target: ProjectData, source: ProjectData, options: MergeOptions): ProjectData {
  const makeId = options.makeId ?? ((prefix: 'squad' | 'player' | 'formation' | 'session' | 'matchweek') => createId(prefix))
  const now = options.now ?? (() => new Date().toISOString())

  const squads: Squad[] = structuredClone(target.squads)
  const formations: Formation[] = structuredClone(target.formations)
  const sessions: TacticalSession[] = structuredClone(target.sessions)
  const usedPlayerIds = new Set(squads.flatMap((squad) => squad.players.map((player) => player.id)))
  const squadIdMap = new Map<string, string>()
  const playerIdMap = new Map<string, string>()
  const formationIdMap = new Map<string, string>()
  const sessionIdMap = new Map<string, string>()
  const squadNames = new Set(squads.map((squad) => squad.name.trim().toLowerCase()))
  const formationKeys = new Set(formations.map((formation) => `${formation.format}:${formation.name.trim().toLowerCase()}`))

  for (const imported of source.squads) {
    const existing = squads.find((squad) => squad.id === imported.id)
    // Identical squad: keep the existing copy and leave all player references untouched.
    if (existing && same(existing, imported)) continue
    const club = structuredClone(imported)
    let nextSquadId = imported.id
    if (existing) nextSquadId = makeId('squad')
    if (nextSquadId !== imported.id) squadIdMap.set(imported.id, nextSquadId)
    for (const player of club.players) {
      if (usedPlayerIds.has(player.id)) {
        const nextPlayerId = makeId('player')
        playerIdMap.set(player.id, nextPlayerId)
        player.id = nextPlayerId
      }
      usedPlayerIds.add(player.id)
      player.teamId = nextSquadId
    }
    club.id = nextSquadId
    // Project validation keeps squad names unique. A conflicting imported
    // squad must not take the local squad's display name.
    if (squadNames.has(club.name.trim().toLowerCase())) {
      let candidate = trimmedWithSuffix(club.name, options.boardSuffix)
      for (let counter = 2; squadNames.has(candidate.trim().toLowerCase()); counter += 1) {
        candidate = trimmedWithSuffix(club.name, `${options.boardSuffix} ${counter}`)
      }
      club.name = candidate
    }
    squadNames.add(club.name.trim().toLowerCase())
    squads.push(club)
  }

  for (const imported of source.formations) {
    const existing = formations.find((formation) => formation.id === imported.id)
    const copy = structuredClone(imported)
    if (existing) {
      if (same(existing, imported)) continue
      const nextId = makeId('formation')
      formationIdMap.set(imported.id, nextId)
      copy.id = nextId
    }
    let formationKey = `${copy.format}:${copy.name.trim().toLowerCase()}`
    if (formationKeys.has(formationKey)) {
      let candidate = trimmedWithSuffix(copy.name, options.boardSuffix)
      for (let counter = 2; formationKeys.has(`${copy.format}:${candidate.trim().toLowerCase()}`); counter += 1) {
        candidate = trimmedWithSuffix(copy.name, `${options.boardSuffix} ${counter}`)
      }
      copy.name = candidate
      formationKey = `${copy.format}:${copy.name.trim().toLowerCase()}`
    }
    formationKeys.add(formationKey)
    formations.push(copy)
  }

  const remapSession = (session: TacticalSession): TacticalSession => {
    for (const workspace of Object.values(session.workspaces)) {
      if (!workspace) continue
      for (const side of ['home', 'away'] as const) {
        const team = workspace[side]
        if (team.squadId) team.squadId = squadIdMap.get(team.squadId) ?? team.squadId
        if (team.formationId) team.formationId = formationIdMap.get(team.formationId) ?? team.formationId
        if (team.captainId) team.captainId = playerIdMap.get(team.captainId) ?? team.captainId
        team.benchPlayerIds = team.benchPlayerIds.map((id) => playerIdMap.get(id) ?? id)
        for (const slot of team.lineup) {
          if (slot.playerId) slot.playerId = playerIdMap.get(slot.playerId) ?? slot.playerId
        }
      }
    }
    return session
  }

  for (const imported of source.sessions) {
    const session = remapSession(structuredClone(imported))
    const existing = sessions.find((candidate) => candidate.id === session.id)
    if (!existing) {
      sessions.push(session)
      continue
    }
    if (same(existing, session)) continue
    session.id = makeId('session')
    sessionIdMap.set(imported.id, session.id)
    session.name = trimmedWithSuffix(session.name, options.boardSuffix)
    session.updatedAt = now()
    sessions.push(session)
  }

  const matchweeks: Matchweek[] = structuredClone(target.matchweeks ?? [])
  for (const imported of source.matchweeks ?? []) {
    const existing = matchweeks.find((candidate) => candidate.id === imported.id)
    if (existing && same(existing, imported)) continue
    const copy = structuredClone(imported)
    // Remap references before collision handling so an imported linked session
    // always points at the surviving local/imported board.
    for (const links of Object.values(copy.links)) {
      for (const link of links) {
        const oldSessionId = link.sessionId
        if (oldSessionId && sessionIdMap.has(oldSessionId)) {
          const nextSessionId = sessionIdMap.get(oldSessionId)!
          if (link.kind === 'board' && link.referenceId.startsWith(`${oldSessionId}:`)) {
            link.referenceId = `${nextSessionId}:${link.referenceId.slice(oldSessionId.length + 1)}`
          }
          link.sessionId = nextSessionId
        }
      }
    }
    if (existing) {
      copy.id = makeId('matchweek')
      copy.updatedAt = now()
    }
    matchweeks.push(copy)
  }

  return {
    activeSessionId: target.activeSessionId,
    sessions,
    squads,
    formations,
    ...(target.brandKit || source.brandKit ? { brandKit: structuredClone(target.brandKit ?? source.brandKit!) } : {}),
    ...(matchweeks.length ? { matchweeks } : {}),
  }
}
