import { Badge } from '@/components/ui/Badge'
import type { SimulationRunSource } from '@/domain/simulation'
import { useLanguage } from '@/services/localization'

/** Small source label shared by Match Simulator and Performance Analysis. */
export function SimulationSourceBadge({ source, className }: { source: SimulationRunSource; className?: string }) {
  const { t } = useLanguage()
  const saved = source === 'studio-keyframes'
  return (
    <span data-simulation-source={source}>
      <Badge size="sm" tone={saved ? 'turf' : 'neutral'} className={className}>
        {t(saved ? 'Saved Studio Frames' : 'Auto Match Simulation')}
      </Badge>
    </span>
  )
}
