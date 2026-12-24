import { beforeEach, describe, expect, it } from 'vitest'
import { BALL_FOOT_FORWARD_OFFSET_METERS, formationPointToGlobal, simulationPlayerKey } from '@/domain'
import { getBallSnapDetachThreshold } from '@/config/studio'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { createInitialStudioState, selectActiveWorkspace } from '../studioState'
import { useStudioStore } from '../studioStore'

describe('Simulation Mode store actions', () => {
  const setup = () => {
    const squads = makeSquads()
    const workspace = makeWorkspace(squads)
    const base = createInitialStudioState({ squads, smartBallSnap: true })
    const homeSlot = workspace.home.lineup.find((slot) => slot.position === 'CM') ?? workspace.home.lineup[0]!
    homeSlot.x = 0.5
    homeSlot.y = 0.5
    workspace.home.lineup = workspace.home.lineup.map((slot) => slot.id === homeSlot.id ? homeSlot : slot)
    useStudioStore.setState({ ...base, session: { ...base.session, workspaces: { '11-a-side': workspace } }, smartBallSnap: true })
    return { homeSlot, squads }
  }
  beforeEach(() => { setup() })
  const state = () => useStudioStore.getState()
  const workspace = () => selectActiveWorkspace(state())
  const frames = () => workspace().simulation?.frames ?? []
  const activeFrame = () => frames()[state().simulationFrameIndex]!

  it('entering Simulation Mode captures an initial compact keyframe and keeps the base board intact', () => {
    const baseLineup = structuredClone(workspace().home.lineup)
    state().setSimulationMode(true)
    expect(state().simulationMode).toBe(true)
    expect(state().simulationPlaying).toBe(false)
    expect(frames()).toHaveLength(1)
    expect(frames()[0]).toMatchObject({ duration: 1.5, ball: { x: 0.5, y: 0.5 } })
    expect(Object.keys(frames()[0]!.players)).toHaveLength(22)
    expect(workspace().home.lineup).toEqual(baseLineup)
    state().setSimulationMode(false)
    expect(state().simulationMode).toBe(false)
    expect(frames()).toHaveLength(1)
  })

  it('paused Simulation Mode drags edit the active keyframe only while playing rejects edits', () => {
    const { homeSlot } = setup()
    state().setSimulationMode(true)
    const playerId = homeSlot.playerId!
    const baseX = workspace().home.lineup.find((slot) => slot.id === homeSlot.id)!.x
    expect(state().moveLineupSlot('home', homeSlot.id, { x: 0.4, y: 0.6 })).toBeUndefined()
    expect(activeFrame().players[playerId]).toEqual([0.4, 0.6])
    expect(workspace().home.lineup.find((slot) => slot.id === homeSlot.id)!.x).toBe(baseX)

    state().setSimulationPlaying(true)
    state().moveLineupSlot('home', homeSlot.id, { x: 0.1, y: 0.1 })
    expect(activeFrame().players[playerId]).toEqual([0.4, 0.6])
    state().setSimulationPlaying(false)
    state().moveLineupSlot('home', homeSlot.id, { x: 0.35, y: 0.55 })
    expect(activeFrame().players[playerId]).toEqual([0.35, 0.55])
  })

  it('Smart Ball Snap attaches near a player, follows their drag and clears outside the radius', () => {
    const { homeSlot } = setup()
    const playerId = homeSlot.playerId!
    state().setBallPosition({ x: 0.5 + 0.8 / 105, y: 0.5 + 0.2 / 68 })
    expect(workspace().ball?.attachedPlayerId).toBe(playerId)
    expect(workspace().ball?.x).toBeCloseTo(0.5 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, 5)
    expect(state().ballSnapTargetId).toBe(playerId)
    state().moveLineupSlot('home', homeSlot.id, { x: 0.55, y: 0.45 })
    expect(workspace().ball?.x).toBeCloseTo(0.55 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, 5)
    expect(workspace().ball?.y).toBeCloseTo(0.45, 5)
    state().setBallPosition({ x: 0.1, y: 0.1 })
    expect(workspace().ball?.attachedPlayerId).toBeUndefined()
    expect(workspace().ball).toMatchObject({ x: 0.1, y: 0.1 })
    state().clearBallSnapTarget()
    expect(state().ballSnapTargetId).toBeNull()

    state().setSmartBallSnap(false)
    expect(state().smartBallSnap).toBe(false)
    state().setBallPosition({ x: 0.5, y: 0.5 })
    expect(workspace().ball?.attachedPlayerId).toBeUndefined()
  })

  it('detaches after a small pull and blocks the same player until the drag gesture ends', () => {
    const { homeSlot } = setup()
    const playerId = homeSlot.playerId!
    const foot = { x: 0.5 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, y: 0.5 }
    state().setBallPosition(foot)
    expect(workspace().ball?.attachedPlayerId).toBe(playerId)

    const threshold = getBallSnapDetachThreshold('11-a-side')
    const pulledX = foot.x + (threshold + 0.05) / 105
    state().setBallPosition({ x: pulledX, y: foot.y })
    expect(workspace().ball?.attachedPlayerId).toBeUndefined()
    expect(state().ballSnapTargetId).toBeNull()
    expect(workspace().ball?.x).toBeCloseTo(pulledX, 5)

    // Back over the same player within the same gesture: hysteresis keeps it free.
    state().setBallPosition(foot)
    expect(workspace().ball?.attachedPlayerId).toBeUndefined()

    // A different player is still eligible during that gesture.
    const awaySlot = workspace().away.lineup.find((slot) => slot.playerId)!
    state().setBallPosition(formationPointToGlobal(awaySlot, 'away'))
    expect(workspace().ball?.attachedPlayerId).toBe(simulationPlayerKey(awaySlot))

    // Releasing the pointer ends the gesture and clears the cooldown.
    state().clearBallSnapTarget()
    state().setBallPosition(foot)
    expect(workspace().ball?.attachedPlayerId).toBe(playerId)
  })

  it('re-snaps to another player after detach and keeps that fresh attachment while dragging near them', () => {
    const { homeSlot } = setup()
    const homeId = homeSlot.playerId!
    const homeFoot = { x: 0.5 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, y: 0.5 }
    state().setBallPosition(homeFoot)
    expect(workspace().ball?.attachedPlayerId).toBe(homeId)

    const threshold = getBallSnapDetachThreshold('11-a-side')
    state().setBallPosition({ x: homeFoot.x + (threshold + 0.05) / 105, y: homeFoot.y })
    expect(workspace().ball?.attachedPlayerId).toBeUndefined()

    const awaySlot = workspace().away.lineup.find((slot) => slot.playerId)!
    const awayId = simulationPlayerKey(awaySlot)
    const awayPoint = formationPointToGlobal(awaySlot, 'away')
    state().setBallPosition(awayPoint)
    expect(workspace().ball?.attachedPlayerId).toBe(awayId)
    expect(state().ballSnapSuppressedIds).toEqual([homeId])

    // The pointer is at the player's centre (0.65 m from the foot). A fresh
    // snap must hold instead of being detached by the small pull threshold.
    state().setBallPosition({ x: awayPoint.x + 0.05 / 105, y: awayPoint.y })
    expect(workspace().ball?.attachedPlayerId).toBe(awayId)

    // Leaving the radius detaches only the player just left, making the first
    // player eligible again within the same gesture.
    state().setBallPosition({ x: 0.1, y: 0.1 })
    expect(workspace().ball?.attachedPlayerId).toBeUndefined()
    expect(state().ballSnapSuppressedIds).toEqual([awayId])
    state().setBallPosition(homeFoot)
    expect(workspace().ball?.attachedPlayerId).toBe(homeId)

    // Releasing clears the cooldown and anchor while keeping the attachment;
    // the very next drag re-snaps immediately.
    state().releaseBallSnap(homeFoot)
    expect(workspace().ball?.attachedPlayerId).toBe(homeId)
    expect(state().ballSnapSuppressedIds).toEqual([])
    expect(state().ballSnapAnchorDistanceMeters).toBeNull()
    state().setBallPosition(awayPoint)
    expect(workspace().ball?.attachedPlayerId).toBe(awayId)
  })

  it('adds, duplicates, clamps duration, toggles drawing visibility and deletes frames with unique ids', () => {
    const { homeSlot } = setup()
    state().setSimulationMode(true)
    expect(state().addSimulationFrame()).toBe(1)
    expect(frames()).toHaveLength(2)
    expect(frames()[1]!.id).not.toBe(frames()[0]!.id)
    expect(state().simulationFrameIndex).toBe(1)
    state().moveLineupSlot('home', homeSlot.id, { x: 0.3, y: 0.3 })
    expect(frames()[0]!.players[homeSlot.playerId!]).not.toEqual([0.3, 0.3])
    expect(frames()[1]!.players[homeSlot.playerId!]).toEqual([0.3, 0.3])
    expect(state().duplicateSimulationFrame()).toBe(2)
    expect(frames()).toHaveLength(3)
    expect(frames()[2]!.players[homeSlot.playerId!]).toEqual([0.3, 0.3])
    expect(frames()[2]!.id).not.toBe(frames()[1]!.id)
    state().setSimulationFrameDuration(99)
    expect(activeFrame().duration).toBe(5)
    state().setSimulationFrameDuration(0.01)
    expect(activeFrame().duration).toBe(0.5)
    state().setSimulationFrameDuration(2.2)
    expect(activeFrame().duration).toBe(2.2)
    state().toggleSimulationDrawings()
    expect(activeFrame().hiddenDrawings).toEqual(workspace().drawings.map((drawing) => drawing.id))
    state().toggleSimulationDrawings()
    expect(activeFrame().hiddenDrawings).toBeUndefined()
    state().deleteSimulationFrame()
    expect(frames()).toHaveLength(2)
    expect(state().simulationFrameIndex).toBe(1)
  })

  it('routes equipment drag/rotation edits into the active keyframe while paused', () => {
    const equipmentId = state().addEquipment('cone', { x: 0.3, y: 0.4 })!
    state().setSimulationMode(true)
    expect(activeFrame().equipment?.[equipmentId]).toEqual([0.3, 0.4, 0])
    state().moveEquipment(equipmentId, { x: 0.6, y: 0.6 })
    state().rotateEquipment(equipmentId, 95)
    expect(activeFrame().equipment?.[equipmentId]).toEqual([0.6, 0.6, 95])
    // Base equipment is untouched while Simulation Mode is paused.
    expect(workspace().equipment?.find((item) => item.id === equipmentId)).toMatchObject({ x: 0.3, y: 0.4, rotation: 0 })
  })
})
