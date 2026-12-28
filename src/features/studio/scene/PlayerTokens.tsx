import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import type { Group } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { PITCH_TOKEN_SCALE, kitAccentOf, kitPatternOf } from '@/domain'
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
  createDiscTokenGeometry,
  createGroundRingGeometry,
  createJerseyShellGeometry,
  createPlayerFigureGeometry,
} from './playerTokenGeometry3d'
import {
  TOKEN_HIT_HEIGHT,
  TOKEN_HIT_RADIUS,
  lineupPointToWorld,
  resolveTokenKit,
  tokenAccentForFormat,
  visibleTokenSlotIds,
  getContrastText,
} from './playerTokens3d'
import { useTokenDrag } from './useTokenDrag'
import { useStudioStore } from '@/store'
import { hasBallHitPriority } from './ballHitPriority'
import type { PlayerRepresentation } from '@/config/studio'
import { defaultFacingYaw } from '@/domain'
import { discTokenTextureKey, getDiscTokenTexture, getKitPatternTexture } from './kitPatternTexture'
import { liveWorldFromNormalized } from '../simulation/liveSimulation'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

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
  /** Ref-driven Simulation Mode frame; token meshes and labels follow it without React renders. */
  liveSimulation?: LiveSimulationRef
}

interface TokenResources {
  hit: CylinderGeometry
  selectRing: ReturnType<typeof createGroundRingGeometry>
  hoverRing: ReturnType<typeof createGroundRingGeometry>
  emptyRing: ReturnType<typeof createGroundRingGeometry>
  band: ReturnType<typeof createCaptainBandGeometry>
  jersey: ReturnType<typeof createJerseyShellGeometry>
  discBody: ReturnType<typeof createDiscTokenGeometry>['body']
  discTop: ReturnType<typeof createDiscTokenGeometry>['top']
}

interface TokenMaterials {
  figure: MeshStandardMaterial
  hit: MeshBasicMaterial
  gold: MeshStandardMaterial
}

interface KitResource {
  figure: ReturnType<typeof createPlayerFigureGeometry>
  jerseyMaterial: MeshStandardMaterial | null
  shirt: string
  accent: string
  pattern: ReturnType<typeof kitPatternOf>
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
  liveSimulation,
}: PlayerTokensProps) {
  const [hoveredSlotId, setHoveredSlotId] = useState<EntityId | null>(null)
  const { startDrag } = useTokenDrag({ controlsRef, dimensions, onMoveSlot })
  const representation = useStudioStore((state) => state.playerRepresentation)

  const playerById = useMemo(
    () => new Map((squad?.players ?? []).map((player) => [player.id, player] as const)),
    [squad],
  )

  const kits = useMemo(() => {
    const pattern = kitPatternOf(team.colors)
    const accent = kitAccentOf(team.colors)
    const build = (shirt: string): KitResource => {
      const texture = getKitPatternTexture({ shirt, accent, pattern }, 'jersey')
      return {
        shirt,
        accent,
        pattern,
        figure: createPlayerFigureGeometry(shirt, team.colors.secondary, {
          sleeveColor: pattern === 'contrast-sleeves' ? accent : shirt,
        }),
        jerseyMaterial: texture
          ? new MeshStandardMaterial({ map: texture, roughness: 0.62, metalness: 0.02 })
          : null,
      }
    }
    return { outfield: build(team.colors.primary), goalkeeper: build(team.colors.goalkeeper) }
  }, [
    team.colors.primary,
    team.colors.secondary,
    team.colors.accent,
    team.colors.goalkeeper,
    team.colors.pattern,
  ])
  useEffect(
    () => () => {
      kits.outfield.figure.dispose()
      kits.goalkeeper.figure.dispose()
      kits.outfield.jerseyMaterial?.dispose()
      if (kits.goalkeeper.jerseyMaterial !== kits.outfield.jerseyMaterial) kits.goalkeeper.jerseyMaterial?.dispose()
    },
    [kits],
  )

  const resources = useMemo<TokenResources>(
    () => {
      const disc = createDiscTokenGeometry()
      return {
        hit: new CylinderGeometry(TOKEN_HIT_RADIUS, TOKEN_HIT_RADIUS, TOKEN_HIT_HEIGHT, 12),
        selectRing: createGroundRingGeometry(0.98, 1.2),
        hoverRing: createGroundRingGeometry(0.98, 1.13),
        emptyRing: createGroundRingGeometry(0.52, 0.66),
        band: createCaptainBandGeometry(),
        jersey: createJerseyShellGeometry(),
        discBody: disc.body,
        discTop: disc.top,
      }
    },
    [],
  )
  useEffect(
    () => () => {
      resources.hit.dispose()
      resources.selectRing.dispose()
      resources.hoverRing.dispose()
      resources.emptyRing.dispose()
      resources.band.dispose()
      resources.jersey.dispose()
      resources.discBody.dispose()
      resources.discTop.dispose()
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
            kits={kits}
            resources={resources}
            materials={materials}
            shadows={shadows}
            hitScale={hitScale}
            compact={compactLabels}
            representation={representation}
            liveSimulation={liveSimulation}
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
  kits: { outfield: KitResource; goalkeeper: KitResource }
  resources: TokenResources
  materials: TokenMaterials
  shadows: boolean
  hitScale: number
  compact: boolean
  representation: PlayerRepresentation
  liveSimulation?: LiveSimulationRef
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
  kits,
  resources,
  materials,
  shadows,
  hitScale,
  compact,
  representation,
  liveSimulation,
  onPointerDown,
  onHoverStart,
  onHoverEnd,
  simulationPosition,
}: PlayerTokenProps) {
  const groupRef = useRef<Group | null>(null)
  const world = simulationPosition
    ? { x: simulationPosition.x - dimensions.length / 2, y: 0, z: simulationPosition.y - dimensions.width / 2 }
    : lineupPointToWorld(slot, side, dimensions)
  const declaredWorld = useRef(world)
  const worldX = world.x
  const worldZ = world.z
  useLayoutEffect(() => {
    declaredWorld.current = { x: worldX, y: 0, z: worldZ }
  }, [worldX, worldZ])
  const playerKey = `${side}:${slot.id}`
  const kit = resolveTokenKit(team.colors, player, slot.position)
  const kitResource = kit.goalkeeperKit ? kits.goalkeeper : kits.outfield
  const discTexture = representation === 'discs'
    ? getDiscTokenTexture({
        shirt: kitResource.shirt,
        accent: kitResource.accent,
        pattern: kitResource.pattern,
        number: String(player.shirtNumber),
        textColor: getContrastText(kitResource.shirt),
      })
    : null
  // Stable key for the flattened disc material. R3F reconciles unkeyed sibling
  // <mesh> nodes by position, so without these keys the 3D figure mesh (and its
  // white vertex-coloured material) can be reused for the disc body/top when
  // the representation switches. Re-keying whenever the representation or any
  // kit input changes guarantees a fresh material bound to the current texture.
  const discKey = representation === 'discs'
    ? discTokenTextureKey({
        shirt: kitResource.shirt,
        accent: kitResource.accent,
        pattern: kitResource.pattern,
        number: String(player.shirtNumber),
        textColor: getContrastText(kitResource.shirt),
      })
    : ''
  const liveWorld = liveSimulation?.current

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const live = liveSimulation?.current
    if (live?.active && live.pose && live.dimensions) {
      const point = live.pose.players[playerKey]
      if (point) {
        const position = liveWorldFromNormalized(point, live.dimensions)
        group.position.set(position.x, 0, position.z)
        group.rotation.y = live.pose.facing?.[playerKey] ?? defaultFacingYaw(side)
        return
      }
    }
    const fallback = declaredWorld.current
    group.position.set(fallback.x, 0, fallback.z)
    group.rotation.y = defaultFacingYaw(side)
  })

  const facing = liveWorld?.active && liveWorld.pose?.facing?.[playerKey] !== undefined
    ? liveWorld.pose.facing[playerKey]!
    : defaultFacingYaw(side)

  return (
    <>
      <group ref={groupRef} position={[world.x, 0, world.z]} rotation={[0, facing, 0]}>
        {representation === 'discs' ? (
          <group key={`discs:${discKey}`}>
            <mesh key="disc-body" geometry={resources.discBody} castShadow={shadows} receiveShadow>
              <meshStandardMaterial
                key={`disc-body-material:${kitResource.shirt}`}
                color={kitResource.shirt}
                roughness={0.58}
                metalness={0.01}
                needsUpdate
              />
            </mesh>
            <mesh key="disc-top" geometry={resources.discTop}>
              <meshStandardMaterial
                key={`disc-top-material:${discKey}`}
                map={discTexture ?? undefined}
                color={discTexture ? '#ffffff' : kitResource.shirt}
                roughness={0.54}
                metalness={0.01}
                needsUpdate
              />
            </mesh>
            {isCaptain ? (
              <mesh key="disc-captain" position={[0, 0.078, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
                <ringGeometry args={[0.62, 0.7, 48]} />
                <meshBasicMaterial color={CAPTAIN_GOLD} transparent opacity={0.96} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : null}
          </group>
        ) : (
          <group key="players-3d">
            <mesh key="player-figure" geometry={kitResource.figure} material={materials.figure} castShadow={shadows} receiveShadow />
            {kitResource.jerseyMaterial ? (
              <mesh
                key="player-jersey"
                geometry={resources.jersey}
                material={kitResource.jerseyMaterial}
                castShadow={shadows}
                receiveShadow
              />
            ) : null}
            {isCaptain ? <mesh key="player-captain-band" geometry={resources.band} material={materials.gold} /> : null}
          </group>
        )}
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
        representation={representation}
        liveSimulation={liveSimulation}
        playerKey={playerKey}
      />
    </>
  )
}
