import { useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { PitchDimensions, TacticalLayer } from '@/domain'
import { tacticalLayerToDrawing } from '@/domain'
import { useStudioStore } from '@/store'
import { drawingFillGeometry, drawingStrokeGeometry } from './drawingGeometry3d'

interface TacticalLayersProps {
  dimensions: PitchDimensions
  interactive: boolean
  previewLayer?: TacticalLayer | null
  previewOnly?: boolean
  layersOverride?: readonly TacticalLayer[]
}

/**
 * Non-destructive Press Zone / Cover Shadow layer renderer. Uses the same
 * Three.js ribbon/fill geometry as TacticalDrawings, so layers appear on the
 * board and are captured crisply in PNG / Drill Card canvas snapshots.
 */
export function TacticalLayers({ dimensions, interactive, previewLayer = null, previewOnly = false, layersOverride }: TacticalLayersProps) {
  const stored = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.tacticalLayers)
  const visible = useStudioStore((state) => state.showTacticalLayers)
  const selected = useStudioStore((state) => state.selectedLayerId)
  const tool = useStudioStore((state) => state.editorTool)
  const selectLayer = useStudioStore((state) => state.selectLayer)
  const layers = previewOnly ? [] : (layersOverride ?? stored ?? [])
  return (
    <group>
      {visible ? layers.map((layer) => (
        <TacticalLayerMesh
          key={layer.id}
          layer={layer}
          dimensions={dimensions}
          selected={selected === layer.id}
          onSelect={interactive && tool === 'select' ? () => selectLayer(layer.id) : undefined}
        />
      )) : null}
      {previewLayer ? (
        <TacticalLayerMesh layer={previewLayer} dimensions={dimensions} selected={false} preview />
      ) : null}
    </group>
  )
}

function TacticalLayerMesh({ layer, dimensions, selected, onSelect, preview = false }: {
  layer: TacticalLayer
  dimensions: PitchDimensions
  selected: boolean
  onSelect?: () => void
  preview?: boolean
}) {
  const drawing = useMemo(() => tacticalLayerToDrawing(layer, dimensions), [layer, dimensions])
  const geometry = useMemo(() => ({
    stroke: drawingStrokeGeometry(drawing, dimensions),
    fill: drawingFillGeometry(drawing, dimensions),
  }), [drawing, dimensions])
  useEffect(() => () => { geometry.stroke.dispose(); geometry.fill?.dispose() }, [geometry])
  const handleSelect = (event: ThreeEvent<PointerEvent>) => {
    if (!onSelect) return
    event.stopPropagation()
    onSelect()
  }
  const color = selected ? '#FFF0BA' : layer.style.color
  const opacity = preview ? 0.55 : layer.style.opacity
  return (
    <group data-tactical-layer-mesh={layer.kind}>
      <mesh geometry={geometry.stroke} renderOrder={3} onPointerDown={handleSelect}>
        <meshBasicMaterial color={color} transparent opacity={opacity} side={DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
      {geometry.fill ? (
        <mesh geometry={geometry.fill} renderOrder={2} onPointerDown={handleSelect}>
          <meshBasicMaterial color={layer.style.color} transparent opacity={opacity} side={DoubleSide} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  )
}
