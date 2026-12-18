import { Select } from '@/components/ui/Select'
import { TextField } from '@/components/ui/TextField'
import type { FormationSlot, PlayerPosition } from '@/domain'
import { FORMATION_POSITION_OPTIONS } from './formationUi'

interface FormationSlotControlsProps {
  slot: FormationSlot
  xText: string
  yText: string
  onUpdate: (patch: Partial<FormationSlot>) => void
  onCoordinateChange: (axis: 'x' | 'y', raw: string) => void
}

/** Keyboard-accessible alternative to dragging slots on the preview. */
export function FormationSlotControls({ slot, xText, yText, onUpdate, onCoordinateChange }: FormationSlotControlsProps) {
  return (
    <fieldset className="rounded-xl border border-line/80 bg-canvas/40 p-3.5" data-slot-controls="">
      <legend className="px-1 text-[11px] font-semibold text-ink-muted">
        Selected slot · {slot.label || 'unnamed'}
      </legend>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Label" value={slot.label} onChange={(value) => onUpdate({ label: value })}
          placeholder="e.g. LCM" maxLength={6} data-field="slot-label" />
        <div data-field="slot-position">
          <Select label="Position" value={slot.position}
            onChange={(value) => onUpdate({ position: value as PlayerPosition })}
            options={FORMATION_POSITION_OPTIONS} />
        </div>
        <TextField label="Slot key" value={slot.key} onChange={(value) => onUpdate({ key: value })}
          placeholder="e.g. lcm" maxLength={16} hint="Unique in formation" data-field="slot-key" />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(['x', 'y'] as const).map((axis) => (
          <label key={axis} className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-ink-muted">
              {axis === 'x' ? 'X coordinate (0 = own goal, 1 = opponent goal)' : 'Y coordinate (0 = left, 1 = right touchline)'}
            </span>
            <input type="text" inputMode="decimal" value={axis === 'x' ? xText : yText}
              onChange={(event) => onCoordinateChange(axis, event.target.value)}
              {...{ [`data-slot-${axis}-input`]: '' }}
              className="h-9 w-full rounded-lg border border-line bg-canvas/70 px-3 font-mono text-[12.5px] text-ink outline-none transition-colors hover:border-line-strong focus:border-turf-400/50" />
          </label>
        ))}
      </div>
    </fieldset>
  )
}
