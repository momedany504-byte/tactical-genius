import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { FormationSlot } from '@/domain'
import { FormationSlotMarker, PitchSurface } from './FormationPitchPreview'
import { PITCH_VIEW, slotRadius, slotToSvg, svgToFormationPoint } from './formationUi'

interface FormationEditorPitchProps {
  slots: readonly FormationSlot[]
  selectedIndex: number
  draggingIndex: number | null
  onSelectSlot: (index: number) => void
  onDragSlot: (index: number, x: number, y: number) => void
  onDragStateChange: (index: number | null) => void
}

/**
 * Interactive top-view formation pitch for the editor. Slots are addressed by
 * index so duplicate or edited keys during a rename never confuse a drag.
 * Mouse, touch and pen pointers are supported; coordinates are clamped inside
 * the pitch. Keyboard and numeric controls sit beside the pitch.
 */
export function FormationEditorPitch({
  slots,
  selectedIndex,
  draggingIndex,
  onSelectSlot,
  onDragSlot,
  onDragStateChange,
}: FormationEditorPitchProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<{ index: number; pointerId: number } | null>(null)

  const pointFromClient = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return null
    const matrix = svg.getScreenCTM()
    if (!matrix) return null
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
    return svgToFormationPoint(point.x, point.y)
  }

  const handleSlotPointerDown = (index: number, event: ReactPointerEvent<SVGGElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    onSelectSlot(index)
    dragRef.current = { index, pointerId: event.pointerId }
    try {
      svgRef.current?.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is best-effort (synthetic events may not support it).
    }
    onDragStateChange(index)
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      dragRef.current = null
      onDragStateChange(null)
      return
    }
    const point = pointFromClient(event.clientX, event.clientY)
    if (point) onDragSlot(drag.index, point.x, point.y)
  }

  const finishDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    try {
      svgRef.current?.releasePointerCapture(event.pointerId)
    } catch {
      // Capture may already be released.
    }
    dragRef.current = null
    onDragStateChange(null)
  }

  const handleLostCapture = () => {
    if (!dragRef.current) return
    dragRef.current = null
    onDragStateChange(null)
  }

  const count = slots.length

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${PITCH_VIEW.viewWidth} ${PITCH_VIEW.viewHeight}`}
      className="block h-auto w-full touch-none select-none"
      style={{ aspectRatio: `${PITCH_VIEW.viewWidth} / ${PITCH_VIEW.viewHeight}` }}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={handleLostCapture}
      data-formation-pitch=""
      role="img"
      aria-label="Editable formation pitch. Drag a slot or use the numeric controls beside it."
    >
      <PitchSurface />
      {slots.map((slot, index) => {
        const { cx, cy } = slotToSvg(slot)
        const selected = selectedIndex === index
        const dragging = draggingIndex === index
        return (
          <g
            key={index}
            data-editor-pitch-slot={index}
            data-slot-key={slot.key}
            data-slot-x={slot.x}
            data-slot-y={slot.y}
            data-selected={selected ? 'true' : 'false'}
            className={dragging ? 'cursor-grabbing' : 'cursor-grab'}
            onPointerDown={(event) => handleSlotPointerDown(index, event)}
          >
            <circle cx={cx} cy={cy} r={slotRadius(count) + 6} fill="transparent" />
            <FormationSlotMarker slot={slot} slotCount={count} highlighted={selected} />
          </g>
        )
      })}
    </svg>
  )
}
