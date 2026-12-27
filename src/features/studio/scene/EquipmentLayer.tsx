import { useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { DoubleSide, Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Group } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ThreeEvent } from '@react-three/fiber'
import {
  EQUIPMENT_ITEM_INFO,
  EQUIPMENT_MODEL_HEIGHT_METERS,
  EQUIPMENT_TYPES,
  MANNEQUIN_WALL_SPACING_METERS,
  PASSING_GATE_HALF_GAP_METERS,
  clampToPitch,
  getPitchObjectScale,
  resolveEquipmentConfig,
} from '@/domain'
import type {
  EquipmentType,
  MatchFormatId,
  NormalizedPoint,
  PitchDimensions,
  TrainingEquipmentConfig,
  TrainingEquipmentItem,
} from '@/domain'
import { useStudioStore } from '@/store'
import { EQUIPMENT_DRAG_COLOR_MIME, EQUIPMENT_DRAG_MIME } from '../editor/equipmentUi'
import { useEquipmentDrag } from './useEquipmentDrag'
import { extraBallVisualGeometry } from './ballGeometry3d'
import { FootballBall } from './FootballBall'
import type { FootballBallRuntime } from './FootballBall'
import type { FootballTextureSet } from './footballTexture'
import { liveWorldFromNormalized } from '../simulation/liveSimulation'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

interface EquipmentLayerProps {
  format: MatchFormatId
  dimensions: PitchDimensions
  controlsRef: RefObject<OrbitControlsImpl | null>
  equipmentOverride?: readonly TrainingEquipmentItem[]
  hiddenIds?: readonly string[]
  locked?: boolean
  onMoveEquipment?: (equipmentId: string, point: NormalizedPoint) => void
  liveSimulation?: LiveSimulationRef
  textures?: FootballTextureSet | null
  ballScale?: number
  shadows?: boolean
}

function groundPointFromClient(clientX: number, clientY: number, dom: HTMLCanvasElement, camera: Parameters<Raycaster['setFromCamera']>[1], dimensions: PitchDimensions): NormalizedPoint | null {
  const rect = dom.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const pointer = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  const raycaster = new Raycaster()
  raycaster.setFromCamera(pointer, camera)
  const hit = new Vector3()
  if (!raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), hit)) return null
  return clampToPitch({ x: hit.x / dimensions.length + 0.5, y: hit.z / dimensions.width + 0.5 })
}

/** Accepts equipment dragged from the palette and drops it exactly under the pointer on the pitch. */
function useEquipmentDrop(dimensions: PitchDimensions) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    const dom = gl.domElement
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes(EQUIPMENT_DRAG_MIME)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (event: DragEvent) => {
      const raw = event.dataTransfer?.getData(EQUIPMENT_DRAG_MIME) ?? ''
      if (!EQUIPMENT_TYPES.includes(raw as EquipmentType)) return
      event.preventDefault()
      const point = groundPointFromClient(event.clientX, event.clientY, dom, camera, dimensions) ?? { x: 0.5, y: 0.5 }
      const id = useStudioStore.getState().addEquipment(raw as EquipmentType, point)
      const color = event.dataTransfer?.getData(EQUIPMENT_DRAG_COLOR_MIME) ?? ''
      if (id && raw !== 'extra-ball' && /^#[0-9a-f]{6}$/i.test(color)) useStudioStore.getState().setEquipmentColor(id, color)
    }
    dom.addEventListener('dragover', onDragOver)
    dom.addEventListener('drop', onDrop)
    return () => {
      dom.removeEventListener('dragover', onDragOver)
      dom.removeEventListener('drop', onDrop)
    }
  }, [camera, dimensions, gl])
}

function equipmentHitbox(item: TrainingEquipmentItem, scale: number): { radius: number; height: number } {
  const info = EQUIPMENT_ITEM_INFO[item.type]
  const config = resolveEquipmentConfig(item.type, item.config)
  let radius = Math.max(0.45, info.footprintMeters / 2)
  if (item.type === 'mannequin') {
    radius = Math.max(radius, ((config.count - 1) * MANNEQUIN_WALL_SPACING_METERS) / 2 + 0.5)
  }
  if (item.type === 'slalom-pole' && config.paired) {
    radius = Math.max(radius, PASSING_GATE_HALF_GAP_METERS + 0.4)
  }
  return {
    radius,
    height: Math.max(0.8, EQUIPMENT_MODEL_HEIGHT_METERS[item.type] * (item.type === 'extra-ball' ? scale : 1)),
  }
}

const EMPTY_EQUIPMENT: readonly TrainingEquipmentItem[] = []

/** Three.js representation of every placed training equipment item, with selection and drag. */
export function EquipmentLayer({
  format,
  dimensions,
  controlsRef,
  equipmentOverride,
  hiddenIds,
  locked = false,
  onMoveEquipment,
  liveSimulation,
  textures,
  ballScale = 1,
  shadows = true,
}: EquipmentLayerProps) {
  const storedEquipment = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.equipment ?? EMPTY_EQUIPMENT)
  const stored = equipmentOverride ?? storedEquipment
  const equipment = hiddenIds?.length ? stored.filter((item) => !hiddenIds.includes(item.id)) : stored
  const selectedId = useStudioStore((state) => state.selectedEquipmentId)
  const tool = useStudioStore((state) => state.editorTool)
  const { startDrag } = useEquipmentDrag({ controlsRef, dimensions, onMove: onMoveEquipment })
  useEquipmentDrop(dimensions)
  const scale = getPitchObjectScale(format).equipment

  return <group>
    {equipment.map((item) => (
      <EquipmentItem
        key={item.id}
        item={item}
        format={format}
        dimensions={dimensions}
        scale={scale}
        selected={selectedId === item.id}
        locked={locked}
        tool={tool}
        shadows={shadows}
        textures={textures}
        ballScale={ballScale}
        liveSimulation={liveSimulation}
        onStartDrag={startDrag}
      />
    ))}
  </group>
}

interface EquipmentItemProps {
  item: TrainingEquipmentItem
  format: MatchFormatId
  dimensions: PitchDimensions
  scale: number
  selected: boolean
  locked: boolean
  tool: string
  shadows: boolean
  textures?: FootballTextureSet | null
  ballScale: number
  liveSimulation?: LiveSimulationRef
  onStartDrag: (equipmentId: string, native: PointerEvent) => void
}

function EquipmentItem({
  item,
  format,
  dimensions,
  scale,
  selected,
  locked,
  tool,
  shadows,
  textures,
  ballScale,
  liveSimulation,
  onStartDrag,
}: EquipmentItemProps) {
  const groupRef = useRef<Group | null>(null)
  const initialPosition: [number, number, number] = [(item.x - 0.5) * dimensions.length, 0, (item.y - 0.5) * dimensions.width]
  const initialRotation = -(item.rotation * Math.PI) / 180
  const declaredPosition = useRef<[number, number, number]>(initialPosition)
  const declaredRotation = useRef(initialRotation)
  useLayoutEffect(() => {
    declaredPosition.current = [(item.x - 0.5) * dimensions.length, 0, (item.y - 0.5) * dimensions.width]
    declaredRotation.current = -(item.rotation * Math.PI) / 180
  }, [item.x, item.y, item.rotation, dimensions.length, dimensions.width])
  const hit = equipmentHitbox(item, scale)
  const config = resolveEquipmentConfig(item.type, item.config)
  const ballGeometry = extraBallVisualGeometry(format, ballScale, scale)

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const live = liveSimulation?.current
    const pose = live?.active ? live.pose?.equipment?.[item.id] : undefined
    if (live?.active && live.pose && live.dimensions && pose) {
      const point = liveWorldFromNormalized([pose[0], pose[1]], live.dimensions)
      group.position.set(point.x, 0, point.z)
      group.rotation.y = -(pose[2] * Math.PI) / 180
      return
    }
    group.position.set(declaredPosition.current[0]!, 0, declaredPosition.current[2]!)
    group.rotation.y = declaredRotation.current
  })

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (tool !== 'select' || locked) return
    const native = event.nativeEvent
    if (native.pointerType === 'mouse' && native.button !== 0) return
    event.stopPropagation()
    onStartDrag(item.id, native)
  }

  return <group
    ref={groupRef}
    position={initialPosition}
    rotation={[0, initialRotation, 0]}
    onPointerDown={handlePointerDown}
  >
    {/* One group scale keeps the model, hitbox and selection ring matched to the new visual size. */}
    <group scale={[scale, scale, scale]}>
      <mesh position={[0, hit.height / 2, 0]}>
        <cylinderGeometry args={[hit.radius, hit.radius, hit.height, 12]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      <EquipmentModel
        type={item.type}
        color={item.color}
        config={config}
        shadows={shadows}
        textures={textures}
        format={format}
        ballScale={ballScale}
        liveSimulation={liveSimulation}
        item={item}
        dimensions={dimensions}
        localBallRadius={ballGeometry.localRadius}
        localBallGroundY={ballGeometry.localGroundY}
        localBallWorldRadius={ballGeometry.worldRadius}
      />
      {selected ? <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <ringGeometry args={[hit.radius + 0.08, hit.radius + 0.2, 40]} />
        <meshBasicMaterial color="#FFF0BA" transparent opacity={0.95} depthWrite={false} toneMapped={false} side={DoubleSide} />
      </mesh> : null}
    </group>
  </group>
}

interface EquipmentModelProps {
  type: EquipmentType
  color: string
  config: Required<Pick<TrainingEquipmentConfig, 'count' | 'linked' | 'rungs' | 'paired' | 'heightCm' | 'variant' | 'shape'>>
  shadows: boolean
  textures?: FootballTextureSet | null
  format: MatchFormatId
  ballScale: number
  liveSimulation?: LiveSimulationRef
  item: TrainingEquipmentItem
  dimensions: PitchDimensions
  localBallRadius: number
  localBallGroundY: number
  localBallWorldRadius: number
}

function EquipmentModel({
  type,
  color,
  config,
  shadows,
  textures,
  liveSimulation,
  item,
  dimensions,
  localBallRadius,
  localBallGroundY,
  localBallWorldRadius,
}: EquipmentModelProps) {
  const white = '#F8FAFC'
  const dark = '#1F2937'
  switch (type) {
    case 'cone':
      return <>
        <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.52, 0.06, 0.52]} />
          <meshStandardMaterial color={dark} roughness={0.76} />
        </mesh>
        <mesh position={[0, 0.31, 0]} castShadow>
          <coneGeometry args={[0.18, 0.48, 20]} />
          <meshStandardMaterial color={color} roughness={0.62} />
        </mesh>
      </>
    case 'flat-disc-cone':
      return <FlatDiscMarker color={color} />
    case 'slalom-pole': {
      const poles = config.paired ? [-PASSING_GATE_HALF_GAP_METERS, PASSING_GATE_HALF_GAP_METERS] : [0]
      return <>
        {poles.map((x) => <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.28, 0.07, 18]} />
            <meshStandardMaterial color={dark} roughness={0.72} />
          </mesh>
          <mesh position={[0, 1.0, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.045, 1.9, 12]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          {[0.72, 1.28].map((y) => <mesh key={y} position={[0, y, 0]} castShadow>
            <cylinderGeometry args={[0.047, 0.047, 0.18, 12]} />
            <meshStandardMaterial color={dark} roughness={0.52} />
          </mesh>)}
        </group>)}
        {config.paired ? <mesh position={[0, 1.64, 0]} castShadow>
          <boxGeometry args={[PASSING_GATE_HALF_GAP_METERS * 2, 0.065, 0.065]} />
          <meshStandardMaterial color={color} roughness={0.52} />
        </mesh> : null}
      </>
    }
    case 'agility-ring':
      return <>
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.45, 30]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.18} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
          <torusGeometry args={[0.34, 0.052, 12, 36]} />
          <meshStandardMaterial color={color} roughness={0.64} />
        </mesh>
      </>
    case 'hurdle': {
      const height = config.heightCm / 100
      return <>
        {[-0.58, 0.58].map((x) => <group key={x}>
          <mesh position={[x, 0.035, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.1, 0.07, 0.62]} />
            <meshStandardMaterial color={dark} roughness={0.74} />
          </mesh>
          <mesh position={[x, height / 2 + 0.035, 0]} castShadow>
            <boxGeometry args={[0.055, height, 0.055]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
        </group>)}
        <mesh position={[0, height + 0.035, 0]} castShadow>
          <boxGeometry args={[1.24, 0.07, 0.06]} />
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
        <mesh position={[0, height * 0.58 + 0.035, 0]} castShadow>
          <boxGeometry args={[1.16, 0.04, 0.04]} />
          <meshStandardMaterial color={white} roughness={0.5} />
        </mesh>
      </>
    }
    case 'agility-ladder': {
      const rungs = config.rungs
      const length = Math.max(2, rungs * 0.3 + 0.24)
      return <>
        {[-0.33, 0.33].map((x) => <mesh key={x} position={[x, 0.025, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.055, 0.03, length]} />
          <meshStandardMaterial color={color} roughness={0.58} />
        </mesh>)}
        {Array.from({ length: rungs }, (_, index) => {
          const z = -length / 2 + (index + 0.5) * (length / rungs)
          return <mesh key={index} position={[0, 0.03, z]} castShadow>
            <boxGeometry args={[0.68, 0.025, 0.045]} />
            <meshStandardMaterial color={white} roughness={0.58} />
          </mesh>
        })}
      </>
    }
    case 'mini-goal': {
      const target = config.variant === 'target'
      const width = target ? 1.5 : 2.4
      const height = target ? 0.88 : 1.24
      const half = width / 2
      return <>
        {[-half, half].map((x) => <mesh key={x} position={[x, height / 2 + 0.04, 0]} castShadow>
          <boxGeometry args={[0.075, height, 0.075]} />
          <meshStandardMaterial color={color} roughness={0.42} metalness={0.22} />
        </mesh>)}
        <mesh position={[0, height + 0.04, 0]} castShadow>
          <boxGeometry args={[width + 0.075, 0.075, 0.075]} />
          <meshStandardMaterial color={color} roughness={0.42} metalness={0.22} />
        </mesh>
        {[-half, half].map((x) => <mesh key={`b-${x}`} position={[x, height * 0.47, -0.38]} rotation={[0.5, 0, 0]}>
          <boxGeometry args={[0.05, height * 0.98, 0.05]} />
          <meshStandardMaterial color={color} roughness={0.48} />
        </mesh>)}
        <mesh position={[0, height * 0.47, -0.38]} rotation={[-0.38, 0, 0]}>
          <planeGeometry args={[width - 0.08, height]} />
          <meshBasicMaterial color={white} transparent opacity={0.15} side={DoubleSide} depthWrite={false} />
        </mesh>
        {target ? [-0.24, 0.24].map((x) => <mesh key={x} position={[x, height * 0.78, -0.36]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.16, 0.022, 8, 24]} />
          <meshStandardMaterial color="#FACC15" roughness={0.42} />
        </mesh>) : null}
      </>
    }
    case 'mannequin': {
      const count = config.count
      const xs = Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * MANNEQUIN_WALL_SPACING_METERS)
      return <>
        {xs.map((x) => <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.045, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.3, 0.09, 20]} />
            <meshStandardMaterial color={dark} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.35, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 0.58, 10]} />
            <meshStandardMaterial color={white} roughness={0.62} />
          </mesh>
          <mesh position={[0, 1.08, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.17, 1.05, 16]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
          <mesh position={[0, 1.73, 0]} castShadow>
            <sphereGeometry args={[0.15, 18, 14]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
        </group>)}
        {config.linked && count > 1 ? <mesh position={[0, 1.28, 0]} castShadow>
          <boxGeometry args={[(count - 1) * MANNEQUIN_WALL_SPACING_METERS + 0.28, 0.055, 0.055]} />
          <meshStandardMaterial color={white} roughness={0.48} metalness={0.15} />
        </mesh> : null}
      </>
    }
    case 'rebounder': {
      const width = 2.42
      const height = 1.48
      return <>
        <group position={[0, 0.92, -0.08]} rotation={[-0.2, 0, 0]}>
          <mesh position={[0, height / 2, 0]} castShadow><boxGeometry args={[width, 0.075, 0.075]} /><meshStandardMaterial color={white} roughness={0.42} metalness={0.25} /></mesh>
          <mesh position={[0, -height / 2, 0]} castShadow><boxGeometry args={[width, 0.075, 0.075]} /><meshStandardMaterial color={white} roughness={0.42} metalness={0.25} /></mesh>
          {[-(width / 2 - 0.03), width / 2 - 0.03].map((x) => <mesh key={x} position={[x, 0, 0]} castShadow><boxGeometry args={[0.075, height + 0.08, 0.075]} /><meshStandardMaterial color={white} roughness={0.42} metalness={0.25} /></mesh>)}
          <mesh position={[0, 0, 0]} receiveShadow><planeGeometry args={[width - 0.14, height - 0.16]} /><meshStandardMaterial color={color} transparent opacity={0.55} roughness={0.68} side={DoubleSide} /></mesh>
        </group>
        {[-0.95, 0.95].map((x) => <mesh key={`leg-${x}`} position={[x, 0.28, -0.28]} rotation={[0.5, 0, 0]} castShadow>
          <boxGeometry args={[0.07, 0.75, 0.07]} />
          <meshStandardMaterial color={dark} roughness={0.68} />
        </mesh>)}
      </>
    }
    case 'extra-ball':
      return <ExtraBallModel
        radius={localBallRadius}
        groundY={localBallGroundY}
        worldRadius={localBallWorldRadius}
        shadows={shadows}
        textures={textures}
        liveSimulation={liveSimulation}
        item={item}
        dimensions={dimensions}
      />
    case 'shaded-zone':
      return <>
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          {config.shape === 'circle'
            ? <circleGeometry args={[2.05, 44]} />
            : <planeGeometry args={[4.3, 3.2]} />}
          <meshBasicMaterial color={color} transparent opacity={0.52} depthWrite={false} side={DoubleSide} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          {config.shape === 'circle'
            ? <ringGeometry args={[1.96, 2.08, 48]} />
            : <planeGeometry args={[4, 2.9]} />}
          <meshBasicMaterial color={color} transparent opacity={config.shape === 'circle' ? 0.46 : 0.3} depthWrite={false} side={DoubleSide} toneMapped={false} />
        </mesh>
      </>
  }
}

/** Ribbed, low-profile rubber training marker with a recessed centre and contact shadow. */
function FlatDiscMarker({ color }: { color: string }) {
  return <>
    <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <circleGeometry args={[0.48, 36]} />
      <meshBasicMaterial color="#000000" transparent opacity={0.2} depthWrite={false} />
    </mesh>
    <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[0.36, 0.41, 0.056, 44, 1, false]} />
      <meshStandardMaterial color={color} roughness={0.8} metalness={0.01} />
    </mesh>
    <mesh position={[0, 0.069, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.255, 0.345, 44]} />
      <meshStandardMaterial color={color} roughness={0.74} side={DoubleSide} />
    </mesh>
    <mesh position={[0, 0.062, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.25, 40]} />
      <meshStandardMaterial color="#08130f" roughness={0.92} />
    </mesh>
    <mesh position={[0, 0.058, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <ringGeometry args={[0.225, 0.25, 40]} />
      <meshBasicMaterial color="#000000" transparent opacity={0.24} depthWrite={false} />
    </mesh>
  </>
}

function ExtraBallModel({
  radius,
  groundY,
  worldRadius,
  shadows,
  textures,
  liveSimulation,
  item,
  dimensions,
}: {
  radius: number
  groundY: number
  worldRadius: number
  shadows: boolean
  textures?: FootballTextureSet | null
  liveSimulation?: LiveSimulationRef
  item: TrainingEquipmentItem
  dimensions: PitchDimensions
}) {
  const runtimeRef = useRef<FootballBallRuntime | null>(null)
  const previous = useRef<{ x: number; z: number } | null>(null)
  const roll = useRef(0)
  const axis = useRef<[number, number]>([0, -1])
  const latest = useRef({ item, dimensions, radius, groundY, worldRadius })
  useLayoutEffect(() => {
    latest.current = { item, dimensions, radius, groundY, worldRadius }
  }, [item, dimensions, radius, groundY, worldRadius])

  useFrame(() => {
    const runtime = runtimeRef.current
    if (!runtime) return
    const live = liveSimulation?.current
    const pose = live?.active ? live.pose?.equipment?.[item.id] : undefined
    let world: { x: number; z: number } | null = null
    if (live?.active && live.pose && live.dimensions) {
      if (pose) world = liveWorldFromNormalized([pose[0], pose[1]], live.dimensions)
      else {
        const base = latest.current
        world = { x: (base.item.x - 0.5) * base.dimensions.length, z: (base.item.y - 0.5) * base.dimensions.width }
      }
    }
    if (!world) {
      previous.current = null
      roll.current = 0
      axis.current = [0, -1]
      runtime.setTransform({ x: 0, z: 0, centerY: radius, elevation: 0, roll: 0, axisX: 0, axisZ: -1 })
      return
    }
    const last = previous.current
    if (last) {
      const dx = world.x - last.x
      const dz = world.z - last.z
      const travelled = Math.hypot(dx, dz)
      if (travelled > 1e-5) {
        axis.current = [dz / travelled, -dx / travelled]
        roll.current += travelled / Math.max(0.01, latest.current.worldRadius)
      }
    }
    previous.current = { ...world }
    runtime.setTransform({
      x: 0,
      z: 0,
      centerY: radius,
      elevation: 0,
      roll: roll.current,
      axisX: axis.current[0],
      axisZ: axis.current[1],
    })
  })

  return <FootballBall
    radius={radius}
    position={[0, radius, 0]}
    groundY={groundY}
    shadows={shadows}
    textures={textures}
    runtimeRef={runtimeRef}
  />
}
