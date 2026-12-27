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
  TOKEN_FIGURE_HEIGHT,
  TOKEN_FIGURE_RADIUS,
  getContrastText,
  lineupPointToWorld,
  playerTokenLabel,
  resolveTokenKit,
} from './playerTokens3d'
import { meterToWorld } from '@/domain'
import { labelTextDirection } from '@/lib/tokenLabelLayout'
import type { PlayerRepresentation } from '@/config/studio'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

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
  /** Dense 11-a-side lineups shrink chips slightly more to reduce overlaps. */
  compact?: boolean
  representation?: PlayerRepresentation
  liveSimulation?: LiveSimulationRef
  playerKey?: string
}

/**
 * Compact floating DOM chip above a 3D player token. Rendered through
 * TokenLabelOverlay with pointer events disabled so mouse/touch input reaches
 * the WebGL canvas underneath. The chip exposes data attributes used by
 * diagnostics and tests.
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
  compact = false,
  representation = '3d',
  liveSimulation,
  playerKey,
}: PlayerLabelProps) {
  const elevated = selected || hovered
  const world = simulationPosition
    ? meterToWorld(simulationPosition, dimensions, 0)
    : lineupPointToWorld(slot, side, dimensions, 0)
  const kit = resolveTokenKit(colors, player, slot.position)
  const showNumber = labelMode !== 'name'
  const showName = labelMode !== 'number'
  const direction = labelTextDirection(player.fullName || '0')
  const compactFigure = representation === 'discs'

  return (
    <TokenLabelOverlay
      position={[world.x, 0, world.z]}
      elevated={elevated}
      compact={compact}
      figureHeight={compactFigure ? 0.12 : TOKEN_FIGURE_HEIGHT}
      figureRadius={compactFigure ? 0.66 : TOKEN_FIGURE_RADIUS}
      liveSimulation={liveSimulation}
      livePlayerKey={playerKey}
    >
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
        data-label-direction={direction}
        data-captain={isCaptain ? 'true' : 'false'}
        data-shirt-number={player.shirtNumber}
        data-player-name={player.fullName}
        data-label-text={playerTokenLabel(player, labelMode)}
        dir={direction}
        className={cn(
          'pointer-events-none flex max-w-[128px] select-none items-center gap-1 rounded-[10px] border px-1.5 py-0.5 text-[9px] font-semibold leading-none backdrop-blur-sm transition-colors duration-150',
          selected
            ? 'border-gold-300 bg-[#0a1812]/95 text-white shadow-[0_0_0_1.5px_rgba(232,196,104,0.4),0_4px_12px_rgba(0,0,0,0.55)]'
            : hovered
              ? 'border-turf-300/85 bg-[#0a1812]/95 text-white shadow-[0_4px_12px_rgba(0,0,0,0.5)]'
              : 'border-white/25 bg-[#06100c]/90 text-[#f2f7f4] shadow-[0_2px_8px_rgba(0,0,0,0.55)]',
        )}
      >
        {isCaptain ? (
          <span
            data-captain-badge=""
            dir="ltr"
            className="inline-flex size-3 shrink-0 items-center justify-center rounded-full bg-gold-300 font-mono text-[7px] font-bold leading-none text-[#1b1403]"
          >
            C
          </span>
        ) : null}
        {showNumber ? (
          <span
            data-shirt-badge=""
            dir="ltr"
            style={{ backgroundColor: kit.shirt, color: getContrastText(kit.shirt) }}
            className="inline-flex h-[11px] min-w-3 shrink-0 items-center justify-center rounded-full px-0.5 font-mono text-[8px] font-bold leading-none tabular-nums"
          >
            #{player.shirtNumber}
          </span>
        ) : null}
        {showName ? (
          <span className="min-w-0 max-w-[88px] break-words [overflow-wrap:anywhere] text-start leading-[1.12]" title={player.fullName}>
            <bdi dir={direction}>{player.fullName}</bdi>
          </span>
        ) : null}
      </div>
    </TokenLabelOverlay>
  )
}

interface EmptySlotLabelProps {
  slot: LineupSlot
  side: TeamSide
  dimensions: PitchDimensions
  compact?: boolean
}

/** Dashed micro-chip marking an unfilled starting slot (for example a short squad). */
export function EmptySlotLabel({ slot, side, dimensions, compact = false }: EmptySlotLabelProps) {
  const world = lineupPointToWorld(slot, side, dimensions, 0)
  return (
    <TokenLabelOverlay
      position={[world.x, 0, world.z]}
      compact={compact}
      figureHeight={0.35}
      figureRadius={0.55}
    >
      <div
        data-empty-slot={slot.id}
        data-side={side}
        data-slot-id={slot.id}
        data-slot-x={slot.x}
        data-slot-y={slot.y}
        className="pointer-events-none flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-white/40 bg-[#06100c]/80 px-1.5 py-px text-[8.5px] font-semibold leading-none text-white/85"
      >
        <bdi>{slot.label}</bdi>
        <span className="text-white/50">Empty</span>
      </div>
    </TokenLabelOverlay>
  )
}
