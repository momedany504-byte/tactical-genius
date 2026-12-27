import {
  attachedBallPoint,
  activeExtraBallAttachments,
  clampToPitch,
  clampFrameHold,
  formationPointToGlobal,
  getActiveWorkspace,
  normalizeRotation,
  resolvedWorkspaceBall,
  simulationPlayerKey,
  snapBallToNearestPlayer,
} from '@/domain'
import type { BallSnapCandidate, BallState, EntityId, NormalizedPoint, SessionWorkspace, SimulationKeyframe, TeamSide } from '@/domain'
import { getBallSnapDetachThreshold, getBallSnapRadius, MAX_SIMULATION_KEYFRAMES, PLAYBACK_SPEED_OPTIONS } from '@/config/studio'
import type { PlaybackSpeed } from '@/config/studio'
import { createId } from '@/lib/id'
import { replaceActiveWorkspace } from './studioState'
import type { StudioState } from './studioState'

export interface SimulationActions {
  setSimulationMode: (active: boolean) => void
  setSimulationPlaying: (playing: boolean) => void
  setSimulationFrameIndex: (index: number) => void
  advanceSimulationFrame: (index: number) => void
  setSimulationSpeed: (speed: PlaybackSpeed) => void
  setSimulationLoop: (loop: boolean) => void
  /** Adds a frame after the active one and returns its index. */
  addSimulationFrame: () => number
  duplicateSimulationFrame: () => number
  deleteSimulationFrame: () => void
  setSimulationFrameDuration: (duration: number) => void
  /** Optional pause (seconds) at the start of the active keyframe. */
  setSimulationFrameHold: (hold: number) => void
  toggleSimulationDrawings: () => void
  /** Ends a ball drag: clears cooldown and re-evaluates the release point with every player eligible. */
  releaseBallSnap: (point: NormalizedPoint | null) => void
  clearBallSnapTarget: () => void
  /** Clears the transient snap ring/gesture state after an extra-ball drag. */
  clearEquipmentSnapTarget: () => void
  setSmartBallSnap: (enabled: boolean) => void
}

type SetState = (update: Partial<StudioState> | ((state: StudioState) => Partial<StudioState>)) => void

const round2 = (value: number) => Math.round(value * 100) / 100
const clampIndex = (index: number, length: number) => Math.min(Math.max(0, Math.round(index)), Math.max(0, length - 1))
const durationOf = (frame: SimulationKeyframe) => Math.min(5, Math.max(0.5, Number.isFinite(frame.duration) ? frame.duration : 1.5))

function compactBall(ball: BallState): SimulationKeyframe['ball'] {
  return { x: round2(ball.x), y: round2(ball.y), ...(ball.attachedPlayerId ? { attachedPlayerId: ball.attachedPlayerId } : {}) }
}

export function isSimulationEditing(state: StudioState): boolean {
  if (!state.simulationMode || state.simulationPlaying) return false
  const frames = getActiveWorkspace(state.session).simulation?.frames ?? []
  return frames.length > 0 && state.simulationFrameIndex >= 0 && state.simulationFrameIndex < frames.length
}

function withFrames(state: StudioState, workspace: SessionWorkspace, frames: SimulationKeyframe[], extra: Partial<StudioState> = {}): StudioState {
  const nextWorkspace = frames.length ? { ...workspace, simulation: { frames } } : { ...workspace }
  if (!frames.length) delete nextWorkspace.simulation
  return { ...replaceActiveWorkspace(state, nextWorkspace), ...extra }
}

function updateActiveFrame(state: StudioState, update: (frame: SimulationKeyframe) => SimulationKeyframe): StudioState {
  if (!isSimulationEditing(state)) return state
  const workspace = getActiveWorkspace(state.session)
  const frames = workspace.simulation?.frames ?? []
  const index = clampIndex(state.simulationFrameIndex, frames.length)
  return withFrames(state, workspace, frames.map((frame, i) => i === index ? update(frame) : frame))
}

/** Moves a player inside the active keyframe while Simulation Mode is paused. */
export function moveSimulationPlayer(state: StudioState, side: TeamSide, slotId: EntityId, point: NormalizedPoint): StudioState {
  if (!isSimulationEditing(state)) return state
  const workspace = getActiveWorkspace(state.session)
  const slot = workspace[side].lineup.find((entry) => entry.id === slotId)
  if (!slot) return state
  const key = simulationPlayerKey(slot)
  const global = formationPointToGlobal(point, side)
  const dimensions = workspace.pitch.dimensions
  return updateActiveFrame(state, (frame) => {
    const x = round2(global.x)
    const y = round2(global.y)
    const attached = frame.ball.attachedPlayerId === key
    const playerFoot = attachedBallPoint({ x, y }, side, dimensions)
    const foot = attached ? playerFoot : null
    let equipment = frame.equipment
    const attachments = frame.equipmentAttachments
    if (attachments) {
      for (const [equipmentId, playerKey] of Object.entries(attachments)) {
        if (playerKey !== key) continue
        const existing = equipment?.[equipmentId]
        const rotation = existing?.[2] ?? workspace.equipment?.find((item) => item.id === equipmentId)?.rotation ?? 0
        equipment = {
          ...(equipment ?? {}),
          [equipmentId]: [round2(playerFoot.x), round2(playerFoot.y), rotation],
        }
      }
    }
    return {
      ...frame,
      players: { ...frame.players, [key]: [x, y] },
      ball: foot ? { ...frame.ball, x: round2(foot.x), y: round2(foot.y) } : frame.ball,
      ...(equipment ? { equipment } : {}),
    }
  })
}

export interface ExtraBallSnapUpdate {
  x: number
  y: number
  attachedPlayerId?: EntityId
  snapTargetId: EntityId | null
  suppressedIds: EntityId[]
  anchorDistanceMeters: number | null
}

/**
 * Shared Smart Ball Snap resolution for a dragged extra ball. Mirrors the
 * primary ball's drag contract: a snapped ball detaches once the pointer pulls
 * past the small threshold; the player just left is suppressed for the gesture
 * so it cannot re-snap immediately.
 */
export function snapExtraBallDrag(
  state: StudioState,
  point: NormalizedPoint,
  attachedPlayerId: EntityId | null | undefined,
  candidates: readonly BallSnapCandidate[],
  format: SessionWorkspace['format'],
  dimensions: SessionWorkspace['pitch']['dimensions'],
): ExtraBallSnapUpdate {
  const enabled = state.smartBallSnap
  const suppressed = enabled ? (state.equipmentSnapSuppressedIds ?? []) : []
  const result = snapBallToNearestPlayer(point, candidates, dimensions, getBallSnapRadius(format), enabled, {
    attachedPlayerId: attachedPlayerId ?? null,
    suppressedPlayerIds: suppressed,
    attachedAnchorDistanceMeters: state.equipmentSnapAnchorDistanceMeters ?? 0,
    ...(enabled ? { detachThresholdMeters: getBallSnapDetachThreshold(format) } : {}),
  })
  const suppressedIds = enabled && attachedPlayerId && result.snappedTo !== attachedPlayerId
    ? [attachedPlayerId]
    : suppressed
  return {
    x: result.ball.x,
    y: result.ball.y,
    ...(result.snappedTo ? { attachedPlayerId: result.snappedTo } : {}),
    snapTargetId: result.snappedTo,
    suppressedIds,
    anchorDistanceMeters: result.anchorDistanceMeters,
  }
}

function keyframeBallCandidates(workspace: SessionWorkspace, frame: SimulationKeyframe): BallSnapCandidate[] {
  return (['home', 'away'] as const).flatMap((side) =>
    workspace[side].lineup.flatMap((slot) => {
      if (!slot.playerId) return []
      const id = simulationPlayerKey(slot)
      const pose = frame.players[id]
      if (!pose) return []
      return [{ id, side, x: pose[0], y: pose[1] }]
    }),
  )
}

function formatEquipmentAttachments(attachments: Record<string, string>): Pick<SimulationKeyframe, 'equipmentAttachments'> | Record<string, never> {
  return Object.keys(attachments).length ? { equipmentAttachments: attachments } : {}
}

export function moveSimulationEquipment(state: StudioState, equipmentId: EntityId, point: NormalizedPoint): StudioState {
  if (!isSimulationEditing(state)) return state
  const workspace = getActiveWorkspace(state.session)
  const base = (workspace.equipment ?? []).find((item) => item.id === equipmentId)
  if (!base) return state
  const target = clampToPitch(point)
  if (base.type === 'extra-ball') {
    const frame = workspace.simulation!.frames[state.simulationFrameIndex]!
    const attached = frame.equipmentAttachments?.[equipmentId] ?? base.attachedPlayerId
    const snap = snapExtraBallDrag(state, target, attached, keyframeBallCandidates(workspace, frame), workspace.format, workspace.pitch.dimensions)
    const next = updateActiveFrame(state, (current) => {
      const existing = current.equipment?.[equipmentId]
      const rotation = existing?.[2] ?? base.rotation
      const attachments = { ...(current.equipmentAttachments ?? {}) }
      if (snap.attachedPlayerId) attachments[equipmentId] = snap.attachedPlayerId
      else delete attachments[equipmentId]
      const { equipmentAttachments: _previousAttachments, ...rest } = current
      void _previousAttachments
      return {
        ...rest,
        equipment: { ...(current.equipment ?? {}), [equipmentId]: [round2(snap.x), round2(snap.y), round2(rotation)] },
        ...formatEquipmentAttachments(attachments),
      }
    })
    if (next === state) return state
    return {
      ...next,
      equipmentSnapTargetId: snap.snapTargetId,
      equipmentSnapSuppressedIds: snap.suppressedIds,
      equipmentSnapAnchorDistanceMeters: snap.anchorDistanceMeters,
    }
  }
  return updateActiveFrame(state, (frame) => {
    const existing = frame.equipment?.[equipmentId]
    const rotation = existing?.[2] ?? base.rotation
    return { ...frame, equipment: { ...(frame.equipment ?? {}), [equipmentId]: [round2(target.x), round2(target.y), round2(rotation)] } }
  })
}

export function rotateSimulationEquipment(state: StudioState, equipmentId: EntityId, rotation: number): StudioState {
  if (!isSimulationEditing(state) || !Number.isFinite(rotation)) return state
  const workspace = getActiveWorkspace(state.session)
  const base = (workspace.equipment ?? []).find((item) => item.id === equipmentId)
  if (!base) return state
  const nextRotation = normalizeRotation(rotation)
  return updateActiveFrame(state, (frame) => {
    const existing = frame.equipment?.[equipmentId]
    return { ...frame, equipment: { ...(frame.equipment ?? {}), [equipmentId]: [existing?.[0] ?? round2(base.x), existing?.[1] ?? round2(base.y), round2(nextRotation)] } }
  })
}

/** Updates the ball in the active keyframe (or base workspace) and applies Smart Ball Snap. */
export function setBallWithSnap(state: StudioState, point: NormalizedPoint, smartSnap: boolean): { state: StudioState; snappedTo: EntityId | null } {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return { state, snappedTo: null }
  const suppressed = smartSnap ? (state.ballSnapSuppressedIds ?? []) : []
  const snapOptions = (attachedPlayerId: EntityId | null | undefined, format: SessionWorkspace['format']) => ({
    attachedPlayerId: attachedPlayerId ?? null,
    suppressedPlayerIds: suppressed,
    attachedAnchorDistanceMeters: state.ballSnapAnchorDistanceMeters ?? 0,
    ...(smartSnap ? { detachThresholdMeters: getBallSnapDetachThreshold(format) } : {}),
  })
  const suppressDetached = (attachedPlayerId: EntityId | null | undefined, snappedTo: EntityId | null): EntityId[] => {
    if (!smartSnap) return []
    if (!attachedPlayerId || snappedTo === attachedPlayerId) return suppressed
    // Cooldown is scoped only to the player just left so every other player
    // stays eligible for the rest of this drag gesture.
    return [attachedPlayerId]
  }
  if (isSimulationEditing(state)) {
    const workspace = getActiveWorkspace(state.session)
    const frame = workspace.simulation!.frames[state.simulationFrameIndex]!
    const candidates = workspace.home.lineup.concat(workspace.away.lineup).flatMap((slot) => {
      if (!slot.playerId) return []
      const id = simulationPlayerKey(slot)
      const pose = frame.players[id]
      if (!pose) return []
      const side: TeamSide = workspace.home.lineup.some((entry) => entry.id === slot.id) ? 'home' : 'away'
      return [{ id, side, x: pose[0], y: pose[1] }]
    })
    const result = snapBallToNearestPlayer(
      point, candidates, workspace.pitch.dimensions, getBallSnapRadius(workspace.format), smartSnap, snapOptions(frame.ball.attachedPlayerId, workspace.format),
    )
    const nextSuppressed = suppressDetached(frame.ball.attachedPlayerId, result.snappedTo)
    const next = updateActiveFrame(state, (current) => ({ ...current, ball: compactBall(result.ball) }))
    return {
      state: {
        ...next,
        ballSnapTargetId: result.snappedTo,
        ballSnapSuppressedIds: nextSuppressed,
        ballSnapAnchorDistanceMeters: result.anchorDistanceMeters,
      },
      snappedTo: result.snappedTo,
    }
  }
  const workspace = getActiveWorkspace(state.session)
  const candidates = playerCandidatesForBase(workspace)
  const result = snapBallToNearestPlayer(
    point, candidates, workspace.pitch.dimensions, getBallSnapRadius(workspace.format), smartSnap, snapOptions(workspace.ball?.attachedPlayerId, workspace.format),
  )
  const nextSuppressed = suppressDetached(workspace.ball?.attachedPlayerId, result.snappedTo)
  const ball: BallState = { x: result.ball.x, y: result.ball.y, ...(result.ball.attachedPlayerId ? { attachedPlayerId: result.ball.attachedPlayerId } : {}) }
  const next = replaceActiveWorkspace(state, { ...workspace, ball })
  return {
    state: {
      ...next,
      ballSnapTargetId: result.snappedTo,
      ballSnapSuppressedIds: nextSuppressed,
      ballSnapAnchorDistanceMeters: result.anchorDistanceMeters,
    },
    snappedTo: result.snappedTo,
  }
}

export function playerCandidatesForBase(workspace: SessionWorkspace): BallSnapCandidate[] {
  return (['home', 'away'] as const).flatMap((side) =>
    workspace[side].lineup.flatMap((slot) => {
      if (!slot.playerId) return []
      const point = formationPointToGlobal(slot, side)
      return [{ id: simulationPlayerKey(slot), side, x: point.x, y: point.y }]
    }),
  )
}

export function createSimulationActions(set: SetState, get: () => StudioState): SimulationActions {
  const currentFrames = (state: StudioState) => getActiveWorkspace(state.session).simulation?.frames ?? []
  const clampDuration = (duration: number, fallback = 1.5) => Number.isFinite(duration) ? Math.min(5, Math.max(0.5, Math.round(duration * 10) / 10)) : fallback

  return {
    setSimulationMode: (active) => {
      if (!active) {
        set({ simulationMode: false, simulationPlaying: false, simulationFrameIndex: 0, ballSnapTargetId: null })
        return
      }
      set((state) => {
        const workspace = getActiveWorkspace(state.session)
        const existing = workspace.simulation?.frames ?? []
        if (existing.length) {
          return { ...replaceActiveWorkspace(state, workspace), simulationMode: true, simulationPlaying: false, simulationFrameIndex: 0, ballSnapTargetId: null }
        }
        const frame: SimulationKeyframe = {
          id: createId('frame'), duration: 1.5,
          players: Object.fromEntries((['home', 'away'] as const).flatMap((side) => workspace[side].lineup.flatMap((slot) => {
            if (!slot.playerId) return []
            const point = formationPointToGlobal(slot, side)
            return [[slot.playerId, [round2(point.x), round2(point.y)] as [number, number]]]
          }))),
          ball: compactBall(resolvedWorkspaceBall(workspace)),
          ...(workspace.equipment?.length ? { equipment: Object.fromEntries(workspace.equipment.map((item) => [item.id, [round2(item.x), round2(item.y), round2(item.rotation)] as [number, number, number]])) } : {}),
          ...formatEquipmentAttachments(activeExtraBallAttachments(workspace) ?? {}),
        }
        const nextWorkspace: SessionWorkspace = { ...workspace, simulation: { frames: [frame] } }
        return { ...replaceActiveWorkspace(state, nextWorkspace), simulationMode: true, simulationPlaying: false, simulationFrameIndex: 0, ballSnapTargetId: null }
      })
    },
    setSimulationPlaying: (playing) => {
      const state = get()
      if (playing && !(currentFrames(state).length)) return
      set({ simulationPlaying: playing, ...(playing ? { ballSnapTargetId: null } : {}) })
    },
    setSimulationFrameIndex: (index) => set((state) => ({
      simulationFrameIndex: clampIndex(index, currentFrames(state).length),
      simulationPlaying: false,
      ballSnapTargetId: null,
    })),
    advanceSimulationFrame: (index) => set((state) => ({ simulationFrameIndex: clampIndex(index, currentFrames(state).length) })),
    setSimulationSpeed: (speed) => {
      if (!PLAYBACK_SPEED_OPTIONS.includes(speed)) return
      set({ simulationSpeed: speed })
    },
    setSimulationLoop: (loop) => set({ simulationLoop: loop }),
    addSimulationFrame: () => {
      const state = get()
      const workspace = getActiveWorkspace(state.session)
      const frames = workspace.simulation?.frames ?? []
      if (frames.length >= MAX_SIMULATION_KEYFRAMES) return clampIndex(state.simulationFrameIndex, frames.length)
      const activeIndex = clampIndex(state.simulationFrameIndex, frames.length)
      const active = frames[activeIndex]
      let frame: SimulationKeyframe
      if (active) {
        // Snapshot the visible active frame, keeping only compact keyframe fields.
        frame = structuredClone(active)
        frame.id = createId('frame')
        frame.duration = durationOf(active)
      } else {
        const points = (['home', 'away'] as const).flatMap((side) => workspace[side].lineup.flatMap((slot) => {
          if (!slot.playerId) return []
          const point = formationPointToGlobal(slot, side)
          return [[slot.playerId, [round2(point.x), round2(point.y)] as [number, number]]]
        }))
        frame = {
          id: createId('frame'), duration: 1.5, players: Object.fromEntries(points),
          ball: compactBall(resolvedWorkspaceBall(workspace)),
          ...(workspace.equipment?.length ? { equipment: Object.fromEntries(workspace.equipment.map((item) => [item.id, [round2(item.x), round2(item.y), round2(item.rotation)] as [number, number, number]])) } : {}),
          ...formatEquipmentAttachments(activeExtraBallAttachments(workspace) ?? {}),
        }
      }
      const insertAt = frames.length ? activeIndex + 1 : 0
      const nextFrames = [...frames.slice(0, insertAt), frame, ...frames.slice(insertAt)]
      set((current) => withFrames(current, workspace, nextFrames, { simulationMode: true, simulationPlaying: false, simulationFrameIndex: insertAt, ballSnapTargetId: null }))
      return insertAt
    },
    duplicateSimulationFrame: () => {
      const state = get()
      const workspace = getActiveWorkspace(state.session)
      const frames = workspace.simulation?.frames ?? []
      if (!frames.length || frames.length >= MAX_SIMULATION_KEYFRAMES) return clampIndex(state.simulationFrameIndex, frames.length)
      const activeIndex = clampIndex(state.simulationFrameIndex, frames.length)
      const copy = structuredClone(frames[activeIndex]!)
      copy.id = createId('frame')
      copy.duration = durationOf(copy)
      const insertAt = activeIndex + 1
      const nextFrames = [...frames.slice(0, insertAt), copy, ...frames.slice(insertAt)]
      set((current) => withFrames(current, workspace, nextFrames, { simulationMode: true, simulationPlaying: false, simulationFrameIndex: insertAt, ballSnapTargetId: null }))
      return insertAt
    },
    deleteSimulationFrame: () => {
      const state = get()
      const workspace = getActiveWorkspace(state.session)
      const frames = workspace.simulation?.frames ?? []
      if (!frames.length) return
      const activeIndex = clampIndex(state.simulationFrameIndex, frames.length)
      const nextFrames = frames.filter((_, index) => index !== activeIndex)
      const nextIndex = clampIndex(activeIndex, nextFrames.length)
      set((current) => withFrames(current, workspace, nextFrames, { simulationPlaying: false, simulationFrameIndex: nextIndex, ballSnapTargetId: null }))
    },
    setSimulationFrameDuration: (duration) => set((state) => updateActiveFrame(state, (frame) => {
      const nextDuration = clampDuration(duration, durationOf(frame))
      const hold = clampFrameHold(frame.hold, nextDuration)
      const { hold: _previousHold, ...rest } = frame
      void _previousHold
      return { ...rest, duration: nextDuration, ...(hold > 0 ? { hold } : {}) }
    })),
    setSimulationFrameHold: (hold) => set((state) => updateActiveFrame(state, (frame) => {
      const nextHold = clampFrameHold(hold, frame.duration)
      const { hold: _previousHold, ...rest } = frame
      void _previousHold
      return { ...rest, ...(nextHold > 0 ? { hold: nextHold } : {}) }
    })),
    toggleSimulationDrawings: () => set((state) => {
      const workspace = getActiveWorkspace(state.session)
      const hasHidden = Boolean(workspace.simulation?.frames[state.simulationFrameIndex]?.hiddenDrawings?.length)
      return updateActiveFrame(state, (frame) => {
        if (hasHidden) {
          const { hiddenDrawings: _hidden, ...rest } = frame
          void _hidden
          return rest
        }
        const ids = workspace.drawings.map((drawing) => drawing.id)
        return ids.length ? { ...frame, hiddenDrawings: ids } : frame
      })
    }),
    releaseBallSnap: (point) => set((state) => {
      const reset = { ballSnapTargetId: null as EntityId | null, ballSnapSuppressedIds: [] as EntityId[], ballSnapAnchorDistanceMeters: null as number | null }
      if (!point || !state.smartBallSnap) return reset
      // Re-evaluate the release position with the cooldown lifted. The current
      // attachment anchor is retained so a freshly snapped player is not
      // detached merely because the pointer is not exactly on their foot.
      const cleared = { ...state, ballSnapTargetId: null, ballSnapSuppressedIds: [] }
      const result = setBallWithSnap(cleared, point, true)
      return { ...result.state, ...reset }
    }),
    clearBallSnapTarget: () => set((state) => (
      state.ballSnapTargetId === null
      && (state.ballSnapSuppressedIds?.length ?? 0) === 0
      && (state.ballSnapAnchorDistanceMeters ?? null) === null
        ? state
        : { ballSnapTargetId: null, ballSnapSuppressedIds: [], ballSnapAnchorDistanceMeters: null }
    )),
    clearEquipmentSnapTarget: () => set((state) => (
      state.equipmentSnapTargetId === null
      && (state.equipmentSnapSuppressedIds?.length ?? 0) === 0
      && (state.equipmentSnapAnchorDistanceMeters ?? null) === null
        ? state
        : { equipmentSnapTargetId: null, equipmentSnapSuppressedIds: [], equipmentSnapAnchorDistanceMeters: null }
    )),
    setSmartBallSnap: (enabled) => set({
      smartBallSnap: enabled,
      ...(enabled ? {} : {
        ballSnapTargetId: null, ballSnapSuppressedIds: [], ballSnapAnchorDistanceMeters: null,
        equipmentSnapTargetId: null, equipmentSnapSuppressedIds: [], equipmentSnapAnchorDistanceMeters: null,
      }),
    }),
  }
}
