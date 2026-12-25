import { BRAND } from '@/config/brand'
import { MODULES } from '@/config/modules'

/** Plain-text summary copied from the About dialog; built from the same config the UI renders. */
export function buildBuildSummary(): string {
  const live = MODULES.filter((module) => module.status === 'live').map((module) => module.label)

  return [
    `${BRAND.name} v${BRAND.version}`,
    `Live modules: ${live.join(', ')}.`,
  ].join('\n')
}
