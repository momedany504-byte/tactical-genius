import { TokenLabelOverlay } from './TokenLabelOverlay'
import type {
  LineupSlot,
  PitchDimensions,
  Player,
  PlayerLabelMode,
  TeamColors,
  TeamSide,
} from '@/domain'
import { cn } from '@/lib/cn'
import {
  TOKEN_LABEL_HEIGHT,
  getContrastText,
  lineupPointToWorld,
  playerTokenLabel,
  resolveTokenKit,
} from './playerTokens3d'
import { meterToWorld } from '@/domain'

interface PlayerLabelProps {
  slot: LineupSlot
  player: Player
  side: TeamSide
  colors: TeamColors
  labelMode: PlayerLabelMode
  selected: boolean
  hovered: boolean
  isCaptain: boolean
  dimensions: PitchDimensions
  simulationPosition?: { x: number; y: number }
}

/**
 * Floating DOM chip above a 3D player token. Rendered through TokenLabelOverlay
 * with pointer events disabled so mouse/touch input reaches the WebGL canvas
 * underneath. The chip exposes data attributes used by diagnostics and tests.
 */
export function PlayerLabel({
  slot,
  player,
  side,
  colors,
  labelMode,
  selected,
  hovered,
  isCaptain,
  dimensions,
  simulationPosition,
}: PlayerLabelProps) {
  const world = simulationPosition
    ? meterToWorld(simulationPosition, dimensions, TOKEN_LABEL_HEIGHT)
    : lineupPointToWorld(slot, side, dimensions, TOKEN_LABEL_HEIGHT)
  const kit = resolveTokenKit(colors, player, slot.position)
  const showNumber = labelMode !== 'name'
  const showName = labelMode !== 'number'

  return (
    <TokenLabelOverlay position={[world.x, world.y, world.z]}>
      <div
        data-player-token={slot.id}
        data-side={side}
        data-slot-id={slot.id}
        data-player-id={player.id}
        data-slot-x={slot.x}
        data-slot-y={slot.y}
        data-selected={selected ? 'true' : 'false'}
        data-hovered={hovered ? 'true' : 'false'}
        data-label-mode={labelMode}
        data-captain={isCaptain ? 'true' : 'false'}
        data-shirt-number={player.shirtNumber}
        data-player-name={player.fullName}
        data-label-text={playerTokenLabel(player, labelMode)}
        className={cn(
          'pointer-events-none flex select-none items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none backdrop-blur-sm transition-colors duration-150',
          selected
            ? 'border-gold-300 bg-[#0d1f17]/95 text-white shadow-[0_0_0_2px_rgba(232,196,104,0.3),0_6px_16px_rgba(0,0,0,0.5)]'
            : hovered
              ? 'border-turf-300/80 bg-[#0b1a13]/95 text-white shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
              : 'border-white/20 bg-[#08130f]/85 text-[#eef5f0] shadow-[0_4px_12px_rgba(0,0,0,0.4)]',
        )}
      >
        {isCaptain ? (
          <span
            data-captain-badge=""
            className="inline-flex size-3.5 items-center justify-center rounded-full bg-gold-300 font-mono text-[8.5px] font-bold text-[#1b1403]"
          >
            C
          </span>
        ) : null}
        {isCaptain ? ' ' : null}
        {showNumber ? (
          <span
            data-shirt-badge=""
            style={{ backgroundColor: kit.shirt, color: getContrastText(kit.shirt) }}
            className="inline-flex min-w-4 items-center justify-center rounded-full px-1 py-px font-mono text-[9.5px] font-bold tabular-nums"
          >
            #{player.shirtNumber}
          </span>
        ) : null}
        {showNumber && showName ? ' ' : null}
        {showName ? <span className="max-w-[120px] truncate"><bdi>{player.fullName}</bdi></span> : null}
      </div>
    </TokenLabelOverlay>
  )
}

interface EmptySlotLabelProps {
  slot: LineupSlot
  side: TeamSide
  dimensions: PitchDimensions
}

/** Dashed chip marking an unfilled starting slot (for example a short squad). */
export function EmptySlotLabel({ slot, side, dimensions }: EmptySlotLabelProps) {
  const world = lineupPointToWorld(slot, side, dimensions, 1.35)
  return (
    <TokenLabelOverlay position={[world.x, world.y, world.z]}>
      <div
        data-empty-slot={slot.id}
        data-side={side}
        data-slot-id={slot.id}
        data-slot-x={slot.x}
        data-slot-y={slot.y}
        className="pointer-events-none flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-white/35 bg-[#08130f]/70 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-white/75"
      >
        <span>{slot.label}</span>
        <span className="text-white/45">Empty</span>
      </div>
    </TokenLabelOverlay>
  )
}
