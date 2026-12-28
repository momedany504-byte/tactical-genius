import type { FormationSnapshotMarker } from '@/services/matchDayPack'
import { cn } from '@/lib/cn'

/**
 * Lightweight, read-only 2D formation snapshot. Coordinates are the same
 * global normalized pitches used by Studio, so 11v11, 7v7 and 5v5 all share
 * one renderer with no WebGL dependency on mobile.
 */
export function PitchSnapshotSvg({
  markers,
  selectedKey,
  label,
  className,
  ball,
}: {
  markers: readonly FormationSnapshotMarker[]
  selectedKey?: string | null
  label: string
  className?: string
  ball?: { x: number; y: number } | null
}) {
  const left = 20
  const top = 16
  const width = 600
  const height = 388
  const px = (x: number) => left + Math.max(0, Math.min(1, x)) * width
  const py = (y: number) => top + Math.max(0, Math.min(1, y)) * height
  return <svg viewBox="0 0 640 420" role="img" aria-label={label} className={cn('block h-auto w-full', className)} data-pitch-snapshot="">
    <defs>
      <linearGradient id="tg-brief-pitch" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#0d3022" />
        <stop offset="0.5" stopColor="#0a261b" />
        <stop offset="1" stopColor="#071b13" />
      </linearGradient>
    </defs>
    <rect x={left} y={top} width={width} height={height} rx="16" fill="url(#tg-brief-pitch)" stroke="#6eaa8d" strokeWidth="2.5" />
    <g fill="none" stroke="#b9d7c6" strokeOpacity="0.65" strokeWidth="1.8">
      <line x1={px(0.5)} y1={top} x2={px(0.5)} y2={top + height} />
      <circle cx={px(0.5)} cy={py(0.5)} r="48" />
      <circle cx={px(0.5)} cy={py(0.5)} r="3" fill="#b9d7c6" />
      <rect x={left} y={py(0.22)} width="78" height={py(0.78) - py(0.22)} />
      <rect x={left + width - 78} y={py(0.22)} width="78" height={py(0.78) - py(0.22)} />
      <rect x={left} y={py(0.37)} width="30" height={py(0.63) - py(0.37)} />
      <rect x={left + width - 30} y={py(0.37)} width="30" height={py(0.63) - py(0.37)} />
    </g>
    {markers.map((marker) => {
      const selected = selectedKey === marker.slotId || selectedKey === marker.playerId
      const fill = marker.side === 'home' ? '#2fbf7a' : '#e8c468'
      const ink = marker.side === 'home' ? '#06120c' : '#1a1303'
      const cx = px(marker.x)
      const cy = py(marker.y)
      return <g key={`${marker.side}:${marker.slotId}`} data-pitch-marker={marker.key}>
        {selected ? <circle cx={cx} cy={cy} r="22" fill="none" stroke="#ffffff" strokeWidth="3" strokeDasharray="4 3" /> : null}
        <circle cx={cx} cy={cy} r={selected ? 15 : 13} fill={fill} stroke={marker.playerId ? '#eef8f1' : '#94ad9f'} strokeWidth="2" />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={ink}>
          {marker.shirtNumber ?? '·'}
        </text>
      </g>
    })}
    {ball ? <circle cx={px(ball.x)} cy={py(ball.y)} r="4.5" fill="#f7f3dd" stroke="#07150e" strokeWidth="1.5" /> : null}
  </svg>
}
