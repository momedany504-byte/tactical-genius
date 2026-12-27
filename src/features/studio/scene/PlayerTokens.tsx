import { useEffect, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { PITCH_TOKEN_SCALE } from '@/domain'
import type {
  EntityId,
  LineupSlot,
  MatchFormatId,
  NormalizedPoint,
  PitchDimensions,
  Player,
  PlayerLabelMode,
  Squad,
  TeamSide,
  TeamSetup,
} from '@/domain'
import { EmptySlotLabel, PlayerLabel } from './PlayerLabels'
import {
  CAPTAIN_GOLD,
  createCaptainBandGeometry,
  createGroundRingGeometry,
  createPlayerFigureGeometry,
} from './playerTokenGeometry3d'
import {
  TOKEN_HIT_HEIGHT,
  TOKEN_HIT_RADIUS,
  lineupPointToWorld,
  resolveTokenKit,
  tokenAccentForFormat,
  visibleTokenSlotIds,
} from './playerTokens3d'
import { useTokenDrag } from './useTokenDrag'
import { useStudioStore } from '@/store'
import { hasBallHitPriority } from './ballHitPriority'

export interface SelectedLineupSlot {
  side: TeamSide
  slotId: EntityId
}

interface PlayerTokensProps {
  format: MatchFormatId
  side: TeamSide
  team: TeamSetup
  squad: Squad | null
  labelMode: PlayerLabelMode
  selectedSlot: SelectedLineupSlot | null
  dimensions: PitchDimensions
  controlsRef: RefObject<OrbitControlsImpl | null>
  onSelectSlot: (side: TeamSide, slotId: EntityId) => void
  onMoveSlot: (side: TeamSide, slotId: EntityId, point: NormalizedPoint) => void
  simulationPositions?: Readonly<Record<string, { x: number; y: number }>>
  shadows: boolean
  locked?: boolean
}

interface TokenResources {
  hit: CylinderGeometry
  selectRing: ReturnType<typeof createGroundRingGeometry>
  hoverRing: ReturnType<typeof createGroundRingGeometry>
  emptyRing: ReturnType<typeof createGroundRingGeometry>
  band: ReturnType<typeof createCaptainBandGeometry>
}

interface TokenMaterials {
  figure: MeshStandardMaterial
  hit: MeshBasicMaterial
  gold: MeshStandardMaterial
}

/**
 * Renders one side's starting lineup as selectable, draggable low-poly player
 * tokens on the pitch, plus dashed markers for unfilled slots. Labels are DOM
 * chips (see PlayerLabels) and hit volumes are taller invisible cylinders so
 * the floating label and the figure are both easy to click and drag.
 */
export function PlayerTokens({
  format,
  side,
  team,
  squad,
  labelMode,
  selectedSlot,
  dimensions,
  controlsRef,
  onSelectSlot,
  onMoveSlot,
  simulationPositions,
  shadows,
  locked = false,
}: PlayerTokensProps) {
  const [hoveredSlotId, setHoveredSlotId] = useState<EntityId | null>(null)
  const { startDrag } = useTokenDrag({ controlsRef, dimensions, onMoveSlot })

  const playerById = useMemo(
    () => new Map((squad?.players ?? []).map((player) => [player.id, player] as const)),
    [squad],
  )

  const figures = useMemo(
    () => ({
      outfield: createPlayerFigureGeometry(team.colors.primary, team.colors.secondary),
      goalkeeper: createPlayerFigureGeometry(team.colors.goalkeeper, team.colors.secondary),
    }),
    [team.colors.primary, team.colors.goalkeeper, team.colors.secondary],
  )
  useEffect(
    () => () => {
      figures.outfield.dispose()
      figures.goalkeeper.dispose()
    },
    [figures],
  )

  const resources = useMemo<TokenResources>(
    () => ({
      hit: new CylinderGeometry(TOKEN_HIT_RADIUS, TOKEN_HIT_RADIUS, TOKEN_HIT_HEIGHT, 12),
      selectRing: createGroundRingGeometry(0.98, 1.2),
      hoverRing: createGroundRingGeometry(0.98, 1.13),
      emptyRing: createGroundRingGeometry(0.52, 0.66),
      band: createCaptainBandGeometry(),
    }),
    [],
  )
  useEffect(
    () => () => {
      resources.hit.dispose()
      resources.selectRing.dispose()
      resources.hoverRing.dispose()
      resources.emptyRing.dispose()
      resources.band.dispose()
    },
    [resources],
  )

  const materials = useMemo<TokenMaterials>(
    () => ({
      figure: new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 }),
      hit: new MeshBasicMaterial({ visible: false }),
      gold: new MeshStandardMaterial({
        color: CAPTAIN_GOLD,
        roughness: 0.32,
        metalness: 0.45,
        emissive: '#5b3d08',
        emissiveIntensity: 0.4,
      }),
    }),
    [],
  )
  useEffect(
    () => () => {
      materials.figure.dispose()
      materials.hit.dispose()
      materials.gold.dispose()
    },
    [materials],
  )

  const accent = tokenAccentForFormat(format)
  const hitScale = PITCH_TOKEN_SCALE[format]

  const handlePointerDown = (event: ThreeEvent<PointerEvent>, slotId: EntityId) => {
    if (locked) return
    if (simulationPositions) return
    if (useStudioStore.getState().editorTool !== 'select') return
    const native = event.nativeEvent
    if (native.pointerType === 'mouse' && native.button !== 0) return
    // The ball's drag handle always outranks a token hit cylinder, including
    // the player the ball is attached to.
    if (hasBallHitPriority(event.intersections)) return
    event.stopPropagation()
    onSelectSlot(side, slotId)
    startDrag(side, slotId, native)
  }

  const handleHoverStart = (slotId: EntityId) => setHoveredSlotId(slotId)
  const handleHoverEnd = (slotId: EntityId) =>
    setHoveredSlotId((current) => (current === slotId ? null : current))

  const compactLabels = format === '11-a-side'
  // Playback renders only players present in the simulation frame; editing
  // shows every assigned token plus dashed markers for empty slots.
  const playbackSlots = simulationPositions ? visibleTokenSlotIds(side, team.lineup, simulationPositions) : null

  return (
    <group>
      {team.lineup.map((slot) => {
        if (playbackSlots && !playbackSlots.has(slot.id)) return null
        const player = slot.playerId ? (playerById.get(slot.playerId) ?? null) : null
        const simulationPosition = simulationPositions?.[`${side}:${slot.id}`]
        if (!player) {
          const world = lineupPointToWorld(slot, side, dimensions)
          return (
            <group key={slot.id}>
              <mesh geometry={resources.emptyRing} position={[world.x, 0, world.z]}>
                <meshBasicMaterial
                  color={accent}
                  transparent
                  opacity={0.28}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
              <EmptySlotLabel slot={slot} side={side} dimensions={dimensions} compact={compactLabels} />
            </group>
          )
        }
        const selected = selectedSlot?.side === side && selectedSlot.slotId === slot.id
        const hovered = hoveredSlotId === slot.id
        return (
            <PlayerToken
            key={slot.id}
            slot={slot}
            player={player}
            side={side}
            team={team}
            labelMode={labelMode}
            selected={selected}
            hovered={hovered}
            isCaptain={team.captainId === player.id}
            dimensions={dimensions}
            figures={figures}
            resources={resources}
            materials={materials}
            shadows={shadows}
            hitScale={hitScale}
            compact={compactLabels}
            onPointerDown={handlePointerDown}
            onHoverStart={handleHoverStart}
              onHoverEnd={handleHoverEnd}
              simulationPosition={simulationPosition}
          />
        )
      })}
    </group>
  )
}

interface PlayerTokenProps {
  slot: LineupSlot
  player: Player
  side: TeamSide
  team: TeamSetup
  labelMode: PlayerLabelMode
  selected: boolean
  hovered: boolean
  isCaptain: boolean
  dimensions: PitchDimensions
  figures: { outfield: ReturnType<typeof createPlayerFigureGeometry>; goalkeeper: ReturnType<typeof createPlayerFigureGeometry> }
  resources: TokenResources
  materials: TokenMaterials
  shadows: boolean
  hitScale: number
  compact: boolean
  onPointerDown: (event: ThreeEvent<PointerEvent>, slotId: EntityId) => void
  onHoverStart: (slotId: EntityId) => void
  onHoverEnd: (slotId: EntityId) => void
  simulationPosition?: { x: number; y: number }
}

function PlayerToken({
  slot,
  player,
  side,
  team,
  labelMode,
  selected,
  hovered,
  isCaptain,
  dimensions,
  figures,
  resources,
  materials,
  shadows,
  hitScale,
  compact,
  onPointerDown,
  onHoverStart,
  onHoverEnd,
  simulationPosition,
}: PlayerTokenProps) {
  const world = simulationPosition
    ? { x: simulationPosition.x - dimensions.length / 2, y: 0, z: simulationPosition.y - dimensions.width / 2 }
    : lineupPointToWorld(slot, side, dimensions)
  const kit = resolveTokenKit(team.colors, player, slot.position)
  const figure = kit.goalkeeperKit ? figures.goalkeeper : figures.outfield

  return (
    <>
      <group position={[world.x, 0, world.z]}>
        <mesh geometry={figure} material={materials.figure} castShadow={shadows} />
        {isCaptain ? <mesh geometry={resources.band} material={materials.gold} /> : null}
        {selected ? (
          <mesh geometry={resources.selectRing}>
            <meshBasicMaterial
              color="#e8c468"
              transparent
              opacity={0.95}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ) : hovered ? (
          <mesh geometry={resources.hoverRing}>
            <meshBasicMaterial
              color="#72dba6"
              transparent
              opacity={0.82}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ) : null}
        <mesh
          position={[0, (TOKEN_HIT_HEIGHT * hitScale) / 2, 0]}
          scale={[hitScale, hitScale, hitScale]}
          geometry={resources.hit}
          material={materials.hit}
          onPointerDown={(event) => onPointerDown(event, slot.id)}
          onPointerOver={(event) => {
            event.stopPropagation()
            onHoverStart(slot.id)
          }}
          onPointerOut={(event) => {
            event.stopPropagation()
            onHoverEnd(slot.id)
          }}
        />
      </group>
      <PlayerLabel
        slot={slot}
        player={player}
        side={side}
        colors={team.colors}
        labelMode={labelMode}
        selected={selected}
        hovered={hovered}
        isCaptain={isCaptain}
        dimensions={dimensions}
        simulationPosition={simulationPosition}
        compact={compact}
      />
    </>
  )
}
