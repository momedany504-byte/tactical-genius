import { useMemo } from 'react'
import { buildPitchPlan, formationPointToGlobal } from '@/domain'
import type { SessionWorkspace } from '@/domain'
import { useLanguage } from '@/services/localization'
import type { SimulationFrame } from '@/domain/simulation'

/** Canonical workspace rendering only: no editable overlay, local library, or saved session mutation. */
export function LiveBoard({ workspace, simulationFrame }: { workspace: SessionWorkspace; simulationFrame?: SimulationFrame | null }) {
  const { t } = useLanguage()
  const plan = useMemo(() => buildPitchPlan(workspace.format, workspace.pitch), [workspace.format, workspace.pitch])
  const scale = 100 / workspace.pitch.dimensions.length
  const height = 100 * workspace.pitch.dimensions.width / workspace.pitch.dimensions.length
  return <section className="rounded-2xl bg-[#145b43] p-4" dir="ltr">
    <p className="text-xs text-white">{workspace.format} · {workspace.home.formationName} / {workspace.away.formationName}</p>
    <svg viewBox={`-3 -3 106 ${height + 6}`} className="w-full" role="img" aria-label={t('Read-only live tactical board')}>
      <defs><marker id="live-board-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke"/></marker></defs>
      {[...plan.lines, ...plan.accentLines].map((line) => <polyline key={line.id} points={[...line.points, ...(line.closed ? line.points.slice(0, 1) : [])].map((point) => `${point.x * scale},${point.y * scale}`).join(' ')} fill="none" stroke="white" strokeWidth={Math.max(.15, plan.lineWidth * scale)}/>)}
      {plan.marks.map((mark) => <circle key={mark.id} cx={mark.x * scale} cy={mark.y * scale} r={mark.radius * scale} fill="white"/>)}
      {plan.goals.map((goal) => <rect key={goal.side} x={(goal.goalLineX + (goal.outward < 0 ? -goal.depth : 0)) * scale} y={(goal.centreY - goal.width / 2) * scale} width={goal.depth * scale} height={goal.width * scale} fill="none" stroke="white" strokeWidth=".2"/>)}
      {(['home', 'away'] as const).flatMap((side) => workspace[side].lineup.flatMap((slot) => {
        if (!slot.playerId) return []
        const player = simulationFrame?.players.find((entry) => entry.id === `${side}:${slot.id}`)
        // Only players present in the frozen simulation frame are drawn; never
        // fall back to default positions for slots the run does not contain.
        if (simulationFrame && !player) return []
        const point = formationPointToGlobal(slot, side)
        const x = player ? player.x * scale : point.x * 100
        const y = player ? player.y * scale : point.y * height
        return [<g key={`${side}-${slot.id}`}><circle cx={x} cy={y} r="1.7" fill={workspace[side].colors.primary} stroke="white" strokeWidth=".3"/><text x={x} y={y + 3.6} textAnchor="middle" fontSize="2.4" fill="white">{slot.label}</text></g>]
      }))}
      {simulationFrame && <circle cx={simulationFrame.ball.x / workspace.pitch.dimensions.length * 100} cy={simulationFrame.ball.y / workspace.pitch.dimensions.width * height} r=".8" fill="white" stroke="black" strokeWidth=".2"/>}
      {workspace.drawings.map((drawing) => {
        const zone = drawing.kind === 'pressing-zone' || drawing.kind === 'tactical-area'
        const points = drawing.points.map((point) => `${point.x * 100},${point.y * height}`).join(' ')
        const width = drawing.style.lineWidthMeters / workspace.pitch.dimensions.length * 100
        return <g key={drawing.id} opacity={drawing.style.opacity}>
          {zone ? <polygon points={points} fill={drawing.style.color} stroke={drawing.style.color} strokeWidth={width}/> : <polyline points={points} fill="none" stroke={drawing.style.color} strokeWidth={width} strokeDasharray={drawing.style.dashed ? '1 .6' : undefined} markerEnd={['pass', 'movement', 'run'].includes(drawing.kind) ? 'url(#live-board-arrow)' : undefined}/>}
          {drawing.label && drawing.points[0] && <text x={drawing.points[0].x * 100} y={drawing.points[0].y * height} fontSize="2.5" fill="white">{drawing.label}</text>}
        </g>
      })}
    </svg>
  </section>
}
