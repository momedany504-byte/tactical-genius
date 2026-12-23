import { useEffect } from 'react'
import type { RefObject } from 'react'
import { useThree } from '@react-three/fiber'
import { DoubleSide, Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ThreeEvent } from '@react-three/fiber'
import { clampToPitch, EQUIPMENT_ITEM_INFO, EQUIPMENT_MODEL_HEIGHT_METERS, EQUIPMENT_TYPES, getPitchObjectScale } from '@/domain'
import type { EquipmentType, MatchFormatId, NormalizedPoint, PitchDimensions, TrainingEquipmentItem } from '@/domain'
import { useStudioStore } from '@/store'
import { EQUIPMENT_DRAG_MIME } from '../editor/equipmentUi'
import { useEquipmentDrag } from './useEquipmentDrag'

interface EquipmentLayerProps {
  format: MatchFormatId
  dimensions: PitchDimensions
  controlsRef: RefObject<OrbitControlsImpl | null>
  equipmentOverride?: readonly TrainingEquipmentItem[]
  locked?: boolean
  onMoveEquipment?: (equipmentId: string, point: NormalizedPoint) => void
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
      useStudioStore.getState().addEquipment(raw as EquipmentType, point)
    }
    dom.addEventListener('dragover', onDragOver)
    dom.addEventListener('drop', onDrop)
    return () => {
      dom.removeEventListener('dragover', onDragOver)
      dom.removeEventListener('drop', onDrop)
    }
  }, [camera, dimensions, gl])
}

/** Three.js representation of every placed training equipment item, with selection and drag. */
const EMPTY_EQUIPMENT: readonly TrainingEquipmentItem[] = []

export function EquipmentLayer({ format, dimensions, controlsRef, equipmentOverride, locked = false, onMoveEquipment }: EquipmentLayerProps) {
  const storedEquipment = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.equipment ?? EMPTY_EQUIPMENT)
  const equipment = equipmentOverride ?? storedEquipment
  const selectedId = useStudioStore((state) => state.selectedEquipmentId)
  const tool = useStudioStore((state) => state.editorTool)
  const { startDrag } = useEquipmentDrag({ controlsRef, dimensions, onMove: onMoveEquipment })
  useEquipmentDrop(dimensions)
  const scale = getPitchObjectScale(format).equipment

  return <group>
    {equipment.map((item) => {
      const selected = selectedId === item.id
      const info = EQUIPMENT_ITEM_INFO[item.type]
      const hitbox = {
        radius: Math.max(0.45, info.footprintMeters / 2),
        height: Math.max(0.8, EQUIPMENT_MODEL_HEIGHT_METERS[item.type]),
      }
      const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
        if (tool !== 'select' || locked) return
        const native = event.nativeEvent
        if (native.pointerType === 'mouse' && native.button !== 0) return
        event.stopPropagation()
        startDrag(item.id, native)
      }
      return <group
        key={item.id}
        position={[(item.x - 0.5) * dimensions.length, 0, (item.y - 0.5) * dimensions.width]}
        rotation={[0, -(item.rotation * Math.PI) / 180, 0]}
        onPointerDown={handlePointerDown}
      >
        {/* One group scale keeps the model, hitbox and selection ring matched to the new visual size. */}
        <group scale={[scale, scale, scale]}>
          <mesh position={[0, hitbox.height / 2, 0]}>
            <cylinderGeometry args={[hitbox.radius, hitbox.radius, hitbox.height, 12]} />
            <meshBasicMaterial visible={false} />
          </mesh>
          <EquipmentModel type={item.type} color={item.color} />
          {selected ? <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
            <ringGeometry args={[hitbox.radius + 0.08, hitbox.radius + 0.2, 40]} />
            <meshBasicMaterial color="#FFF0BA" transparent opacity={0.95} depthWrite={false} toneMapped={false} side={DoubleSide} />
          </mesh> : null}
        </group>
      </group>
    })}
  </group>
}

function EquipmentModel({ type, color }: { type: TrainingEquipmentItem['type']; color: string }) {
  const white = '#F8FAFC'
  const dark = '#1F2937'
  switch (type) {
    case 'cone':
      return <>
        <mesh position={[0, 0.035, 0]}><boxGeometry args={[0.52, 0.07, 0.52]} /><meshStandardMaterial color={color} roughness={0.6} /></mesh>
        <mesh position={[0, 0.31, 0]}><coneGeometry args={[0.18, 0.48, 16]} /><meshStandardMaterial color={color} roughness={0.55} /></mesh>
      </>
    case 'flat-disc-cone':
      return <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.26, 0.3, 0.07, 22]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh>
    case 'slalom-pole':
      return <>
        <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.24, 0.28, 0.07, 18]} /><meshStandardMaterial color={dark} roughness={0.7} /></mesh>
        <mesh position={[0, 1.0, 0]}><cylinderGeometry args={[0.035, 0.045, 1.9, 10]} /><meshStandardMaterial color={color} roughness={0.45} /></mesh>
        <mesh position={[0, 1.25, 0]}><cylinderGeometry args={[0.047, 0.047, 0.18, 10]} /><meshStandardMaterial color={dark} roughness={0.5} /></mesh>
        <mesh position={[0, 0.7, 0]}><cylinderGeometry args={[0.047, 0.047, 0.18, 10]} /><meshStandardMaterial color={dark} roughness={0.5} /></mesh>
      </>
    case 'agility-ring':
      return <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[0.34, 0.055, 10, 28]} /><meshStandardMaterial color={color} roughness={0.55} /></mesh>
    case 'hurdle':
      return <>
        {[-0.58, 0.58].map((x) => <group key={x}>
          <mesh position={[x, 0.035, 0]}><boxGeometry args={[0.1, 0.07, 0.62]} /><meshStandardMaterial color={dark} roughness={0.7} /></mesh>
          <mesh position={[x, 0.36, 0]}><boxGeometry args={[0.055, 0.72, 0.055]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh>
        </group>)}
        <mesh position={[0, 0.68, 0]}><boxGeometry args={[1.24, 0.075, 0.06]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh>
        <mesh position={[0, 0.38, 0]}><boxGeometry args={[1.16, 0.045, 0.045]} /><meshStandardMaterial color={white} roughness={0.5} /></mesh>
      </>
    case 'agility-ladder':
      return <>
        {[-0.33, 0.33].map((x) => <mesh key={x} position={[x, 0.03, 0]}><boxGeometry args={[0.055, 0.03, 3]} /><meshStandardMaterial color={color} roughness={0.55} /></mesh>)}
        {Array.from({ length: 9 }, (_, index) => -1.4 + index * 0.35).map((z) => <mesh key={z} position={[0, 0.03, z]}><boxGeometry args={[0.68, 0.025, 0.05]} /><meshStandardMaterial color={white} roughness={0.55} /></mesh>)}
      </>
    case 'mini-goal':
      return <>
        {[-1.46, 1.46].map((x) => <mesh key={x} position={[x, 0.62, 0]}><boxGeometry args={[0.085, 1.24, 0.085]} /><meshStandardMaterial color={color} roughness={0.4} metalness={0.2} /></mesh>)}
        <mesh position={[0, 1.24, 0]}><boxGeometry args={[3, 0.085, 0.085]} /><meshStandardMaterial color={color} roughness={0.4} metalness={0.2} /></mesh>
        {[-1.46, 1.46].map((x) => <mesh key={`b-${x}`} position={[x, 0.14, -0.42]} rotation={[0.55, 0, 0]}><boxGeometry args={[0.06, 1.05, 0.06]} /><meshStandardMaterial color={color} roughness={0.45} /></mesh>)}
        <mesh position={[0, 0.64, -0.42]} rotation={[-0.42, 0, 0]}><planeGeometry args={[2.86, 1.24]} /><meshBasicMaterial color={white} transparent opacity={0.16} side={DoubleSide} depthWrite={false} /></mesh>
      </>
    case 'mannequin':
      return <>
        <mesh position={[0, 0.045, 0]}><cylinderGeometry args={[0.3, 0.34, 0.09, 18]} /><meshStandardMaterial color={dark} roughness={0.75} /></mesh>
        <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.045, 0.045, 0.58, 10]} /><meshStandardMaterial color={white} roughness={0.6} /></mesh>
        <mesh position={[0, 1.08, 0]}><cylinderGeometry args={[0.2, 0.17, 1.05, 12]} /><meshStandardMaterial color={color} roughness={0.55} /></mesh>
        <mesh position={[0, 1.73, 0]}><sphereGeometry args={[0.15, 14, 12]} /><meshStandardMaterial color={color} roughness={0.55} /></mesh>
      </>
    case 'rebounder':
      return <>
        <group position={[0, 0.92, -0.08]} rotation={[-0.2, 0, 0]}>
          <mesh position={[0, 0.7, 0]}><boxGeometry args={[2.42, 0.075, 0.075]} /><meshStandardMaterial color={white} roughness={0.4} metalness={0.25} /></mesh>
          <mesh position={[0, -0.7, 0]}><boxGeometry args={[2.42, 0.075, 0.075]} /><meshStandardMaterial color={white} roughness={0.4} metalness={0.25} /></mesh>
          {[-1.18, 1.18].map((x) => <mesh key={x} position={[x, 0, 0]}><boxGeometry args={[0.075, 1.48, 0.075]} /><meshStandardMaterial color={white} roughness={0.4} metalness={0.25} /></mesh>)}
          <mesh position={[0, 0, 0]}><planeGeometry args={[2.28, 1.32]} /><meshStandardMaterial color={color} transparent opacity={0.45} roughness={0.7} side={DoubleSide} /></mesh>
        </group>
        {[-0.95, 0.95].map((x) => <mesh key={`leg-${x}`} position={[x, 0.28, -0.28]} rotation={[0.5, 0, 0]}><boxGeometry args={[0.07, 0.75, 0.07]} /><meshStandardMaterial color={dark} roughness={0.65} /></mesh>)}
      </>
    case 'extra-ball':
      return <>
        <mesh position={[0, 0.22, 0]}><sphereGeometry args={[0.22, 20, 16]} /><meshStandardMaterial color={color} roughness={0.45} /></mesh>
        <mesh position={[0, 0.22, 0]} rotation={[0.5, 0.3, 0]}><torusGeometry args={[0.222, 0.012, 6, 24]} /><meshStandardMaterial color={dark} roughness={0.6} /></mesh>
      </>
    case 'shaded-zone':
      return <>
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[4.3, 3.2]} /><meshBasicMaterial color={color} transparent opacity={0.62} depthWrite={false} side={DoubleSide} toneMapped={false} /></mesh>
        <mesh position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[4, 2.9]} /><meshBasicMaterial color={color} transparent opacity={0.34} depthWrite={false} side={DoubleSide} toneMapped={false} /></mesh>
      </>
  }
}
