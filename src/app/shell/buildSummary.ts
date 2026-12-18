import { BRAND } from '@/config/brand'
import { MODULES, PLANNED_MODULES } from '@/config/modules'
import { ROADMAP_PHASES } from '@/config/roadmap'

/** Plain-text summary copied from the About dialog; built from the same config the UI renders. */
export function buildBuildSummary(): string {
  const live = MODULES.filter((module) => module.status === 'live').map((module) => module.label)
  const planned = PLANNED_MODULES.map((module) => `${module.label} (${module.targetPhase})`)
  const complete = ROADMAP_PHASES.filter((phase) => phase.status === 'complete').length
  const current = ROADMAP_PHASES.filter((phase) => phase.status === 'current').length
  const plannedPhases = ROADMAP_PHASES.filter((phase) => phase.status === 'planned').length

  return [
    `${BRAND.name} v${BRAND.version} — ${BRAND.phase}: ${BRAND.phaseLabel}`,
    `Live modules: ${live.join(', ')}.`,
    `Planned modules: ${planned.join(', ')}.`,
    `Roadmap: ${ROADMAP_PHASES.length} phases — ${complete} complete, ${current} current build, ${plannedPhases} planned.`,
  ].join('\n')
}
