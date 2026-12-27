import { beforeEach, describe, expect, it } from 'vitest'
import { attachedBallPoint, captureSimulationFrame, formationPointToGlobal } from '@/domain'
import { getBallSnapDetachThreshold } from '@/config/studio'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { createInitialStudioState, selectActiveWorkspace } from '../studioState'
import { useStudioStore } from '../studioStore'

describe('extra-ball snap, attach and follow', () => {
  const setup = () => {
    const squads = makeSquads()
    const workspace = makeWorkspace(squads)
    const base = createInitialStudioState({ squads, smartBallSnap: true })
    const homeSlot = workspace.home.lineup.find((slot) => slot.position === 'CM') ?? workspace.home.lineup[0]!
    homeSlot.x = 0.5
    homeSlot.y = 0.5
    workspace.home.lineup = workspace.home.lineup.map((slot) => slot.id === homeSlot.id ? homeSlot : slot)
    useStudioStore.setState({
      ...base,
      session: { ...base.session, workspaces: { '11-a-side': workspace } },
      smartBallSnap: true,
    })
    return { homeSlot, squads }
  }
  beforeEach(() => { setup() })
  const state = () => useStudioStore.getState()
  const workspace = () => selectActiveWorkspace(state())
  const dimensions = () => workspace().pitch.dimensions
  const addExtraBall = () => state().addEquipment('extra-ball', { x: 0.2, y: 0.2 })!
  const extraBall = (id: string) => workspace().equipment!.find((item) => item.id === id)!
  const footOf = (slot: { x: number; y: number; id?: string }, playerId?: string) => {
    const slotInLineup = playerId
      ? workspace().home.lineup.find((entry) => entry.playerId === playerId)!
      : slot
    return attachedBallPoint(formationPointToGlobal(slotInLineup, 'home'), 'home', dimensions())
  }

  it('snaps a dragged extra ball to the nearest assigned player foot and detaches when dragged away', () => {
    const { homeSlot } = setup()
    const playerId = homeSlot.playerId!
    const id = addExtraBall()
    expect(extraBall(id).attachedPlayerId).toBeUndefined()

    expect(state().moveEquipment(id, footOf(homeSlot))).toBe(true)
    expect(extraBall(id).attachedPlayerId).toBe(playerId)
    expect(extraBall(id).x).toBeCloseTo(0.5 + 0.65 / 105, 6)
    expect(extraBall(id).y).toBeCloseTo(0.5, 6)
    expect(state().equipmentSnapTargetId).toBe(playerId)

    // A free extra ball is not snapped by unrelated equipment behaviour.
    const cone = state().addEquipment('cone', { x: 0.3, y: 0.3 })!
    state().moveEquipment(cone, footOf(homeSlot))
    expect(workspace().equipment!.find((item) => item.id === cone)?.attachedPlayerId).toBeUndefined()

    // Pull below the detach threshold: stays attached to the same foot.
    const smallPull = { x: footOf(homeSlot).x + getBallSnapDetachThreshold('11-a-side') * 0.5 / 105, y: footOf(homeSlot).y }
    state().moveEquipment(id, smallPull)
    expect(extraBall(id).attachedPlayerId).toBe(playerId)

    // Once beyond the radius, the ball becomes free at the pointer.
    state().moveEquipment(id, { x: 0.1, y: 0.1 })
    expect(extraBall(id).attachedPlayerId).toBeUndefined()
    expect(extraBall(id)).toMatchObject({ x: 0.1, y: 0.1 })
    expect(state().equipmentSnapTargetId).toBeNull()
  })

  it('follows the attached player during lineup drags and transfers between players', () => {
    const { homeSlot } = setup()
    const playerId = homeSlot.playerId!
    const otherSlot = workspace().home.lineup.find((slot) => slot.playerId && slot.id !== homeSlot.id)!
    const id = addExtraBall()
    state().moveEquipment(id, footOf(homeSlot))
    expect(extraBall(id).attachedPlayerId).toBe(playerId)

    state().moveLineupSlot('home', homeSlot.id, { x: 0.42, y: 0.63 })
    const movedFoot = attachedBallPoint({ x: 0.42, y: 0.63 }, 'home', dimensions())
    expect(extraBall(id)).toMatchObject({ attachedPlayerId: playerId })
    expect(extraBall(id).x).toBeCloseTo(movedFoot.x, 5)
    expect(extraBall(id).y).toBeCloseTo(movedFoot.y, 5)

    // Dragging onto a different player transfers the binding.
    const otherFoot = footOf(otherSlot, otherSlot.playerId!)
    state().moveEquipment(id, otherFoot)
    expect(extraBall(id).attachedPlayerId).toBe(otherSlot.playerId)
    expect(extraBall(id).x).toBeCloseTo(otherFoot.x, 5)

    // Vacating the attached player's slot detaches the extra ball.
    state().vacateLineupSlot('home', otherSlot.id)
    expect(extraBall(id).attachedPlayerId).toBeUndefined()
  })

  it('respects Smart Ball Snap: disabled dragging places a free ball without attaching', () => {
    const { homeSlot } = setup()
    const id = addExtraBall()
    state().moveEquipment(id, footOf(homeSlot))
    expect(extraBall(id).attachedPlayerId).toBe(homeSlot.playerId)
    state().setSmartBallSnap(false)
    state().moveEquipment(id, footOf(homeSlot))
    expect(extraBall(id).attachedPlayerId).toBeUndefined()
    expect(state().equipmentSnapTargetId).toBeNull()
    state().setSmartBallSnap(true)
    state().moveEquipment(id, footOf(homeSlot))
    expect(extraBall(id).attachedPlayerId).toBe(homeSlot.playerId)
  })

  it('keeps extra-ball attachment in Studio keyframes and follows the keyframe player drag', () => {
    const { homeSlot } = setup()
    const playerId = homeSlot.playerId!
    const id = addExtraBall()
    state().moveEquipment(id, footOf(homeSlot))
    expect(captureSimulationFrame(workspace(), { id: 'captured' }).equipmentAttachments).toEqual({ [id]: playerId })

    state().setSimulationMode(true)
    const frames = () => workspace().simulation?.frames ?? []
    const active = () => frames()[state().simulationFrameIndex]!
    expect(active().equipmentAttachments).toEqual({ [id]: playerId })

    state().moveLineupSlot('home', homeSlot.id, { x: 0.4, y: 0.6 })
    const foot = attachedBallPoint({ x: 0.4, y: 0.6 }, 'home', dimensions())
    expect(active().equipmentAttachments).toEqual({ [id]: playerId })
    expect(active().equipment![id]![0]).toBeCloseTo(Math.round(foot.x * 100) / 100, 5)
    expect(active().equipment![id]![1]).toBeCloseTo(Math.round(foot.y * 100) / 100, 5)

    // Dragging the keyframe ball away clears only this keyframe's binding.
    state().moveEquipment(id, { x: 0.05, y: 0.05 })
    expect(active().equipmentAttachments?.[id]).toBeUndefined()
    expect(active().equipment![id]![0]).toBeCloseTo(0.05, 6)
    expect(workspace().equipment!.find((item) => item.id === id)?.attachedPlayerId).toBe(playerId)
    // The pointer gesture ends: the drag controller clears its gesture-scoped suppression.
    state().clearEquipmentSnapTarget()

    state().moveLineupSlot('home', homeSlot.id, { x: 0.3, y: 0.3 })
    expect(active().equipment![id]![0]).toBeCloseTo(0.05, 6)

    // A new frame starts from the now-detached keyframe; snapping there re-attaches it.
    state().addSimulationFrame()
    expect(active().equipmentAttachments?.[id]).toBeUndefined()
    state().moveEquipment(id, attachedBallPoint({ x: 0.3, y: 0.3 }, 'home', dimensions()))
    expect(active().equipmentAttachments).toEqual({ [id]: playerId })
  })
})
