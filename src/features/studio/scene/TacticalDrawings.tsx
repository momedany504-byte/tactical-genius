import { useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { PitchDimensions, TacticalDrawing, TacticalLayer } from '@/domain'
import { useStudioStore } from '@/store'
import { drawingFillGeometry, drawingStrokeGeometry } from './drawingGeometry3d'
import { TokenLabelOverlay } from './TokenLabelOverlay'
import { useDrawingInteraction } from './useDrawingInteraction'
import { TacticalLayers } from './TacticalLayers'

export function TacticalDrawings({
  dimensions,
  hiddenIds,
  interactive = true,
  drawingsOverride,
  layersOverride,
}: {
  dimensions: PitchDimensions
  hiddenIds?: readonly string[]
  interactive?: boolean
  drawingsOverride?: readonly TacticalDrawing[]
  layersOverride?: readonly TacticalLayer[]
}) {
  const storedDrawings = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.drawings)
  const allDrawings = drawingsOverride ?? storedDrawings
  const hidden = useMemo(() => new Set(hiddenIds ?? []), [hiddenIds])
  const drawings = allDrawings.filter((drawing) => !hidden.has(drawing.id))
  const selected = useStudioStore((state) => state.selectedDrawingId)
  const tool = useStudioStore((state) => state.editorTool)
  const format = useStudioStore((state) => state.session.activeFormat)
  const select = useStudioStore((state) => state.selectDrawing)
  return <group>
    {drawings.map((drawing) => <DrawingMesh key={drawing.id} drawing={drawing} dimensions={dimensions}
      selected={selected === drawing.id} onSelect={interactive && tool === 'select' ? () => select(drawing.id) : undefined} />)}
    <TacticalLayers dimensions={dimensions} interactive={interactive} layersOverride={layersOverride} />
    {interactive ? <DrawingGesture key={`${format}:${tool}`} dimensions={dimensions} /> : null}
  </group>
}

function DrawingGesture({ dimensions }: { dimensions: PitchDimensions }) {
  const preview = useDrawingInteraction(dimensions)
  return <>
    {preview.drawing ? <DrawingMesh drawing={preview.drawing} dimensions={dimensions} selected={false} preview /> : null}
    {preview.layer ? <TacticalLayers dimensions={dimensions} interactive={false} previewLayer={preview.layer} previewOnly /> : null}
  </>
}

function DrawingMesh({ drawing, dimensions, selected, onSelect, preview = false }: {
  drawing: TacticalDrawing; dimensions: PitchDimensions; selected: boolean; onSelect?: () => void; preview?: boolean
}) {
  const geometry = useMemo(() => ({
    stroke: drawingStrokeGeometry(drawing, dimensions),
    hit: drawingStrokeGeometry(drawing, dimensions, Math.max(1.2, drawing.style.lineWidthMeters)),
    fill: drawingFillGeometry(drawing, dimensions),
  }), [drawing, dimensions])
  useEffect(() => () => { geometry.stroke.dispose(); geometry.hit.dispose(); geometry.fill?.dispose() }, [geometry])
  const handleSelect = (event: ThreeEvent<PointerEvent>) => {
    if (!onSelect) return
    event.stopPropagation()
    onSelect()
  }
  const anchor = drawing.points[0]
  const color = selected ? '#FFF0BA' : drawing.style.color
  const opacity = preview ? 0.55 : drawing.style.opacity
  return <group>
    <mesh geometry={geometry.stroke} renderOrder={3}>
      <meshBasicMaterial color={color} transparent opacity={opacity} side={DoubleSide} depthWrite={false} toneMapped={false} />
    </mesh>
    {!preview ? <mesh geometry={geometry.hit} onPointerDown={handleSelect}>
      <meshBasicMaterial visible={false} side={DoubleSide} />
    </mesh> : null}
    {geometry.fill ? <mesh geometry={geometry.fill} onPointerDown={handleSelect} renderOrder={2}>
      <meshBasicMaterial color={drawing.style.color} transparent opacity={opacity} side={DoubleSide} depthWrite={false} toneMapped={false} />
    </mesh> : null}
    {anchor && drawing.kind === 'note' ? <mesh position={[(anchor.x - 0.5) * dimensions.length, 0.17, (anchor.y - 0.5) * dimensions.width]} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={handleSelect}>
      <circleGeometry args={[0.8, 20]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh> : null}
    {anchor && !preview ? <TokenLabelOverlay position={[(anchor.x - 0.5) * dimensions.length, 0.6, (anchor.y - 0.5) * dimensions.width]}>
      <span data-drawing={drawing.id} data-drawing-kind={drawing.kind} data-drawing-points={JSON.stringify(drawing.points)}
        data-drawing-vertices={geometry.stroke.getAttribute('position').count} data-drawing-color={drawing.style.color} data-drawing-selected={selected ? 'true' : 'false'}
        data-drawing-width={drawing.style.lineWidthMeters} data-drawing-opacity={drawing.style.opacity} data-drawing-dashed={String(drawing.style.dashed)}>
        {drawing.label ? <span className="block max-w-40 rounded-md border border-line-strong bg-canvas/90 px-2 py-1 text-[11px] text-ink whitespace-pre-wrap break-words">{drawing.label}</span> : null}
      </span>
    </TokenLabelOverlay> : null}
  </group>
}
