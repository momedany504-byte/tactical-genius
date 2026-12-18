import { Database } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { SectionHeader } from '@/components/ui/SectionHeader'
import {
  DRAWING_KINDS,
  MATCH_FORMAT_IDS,
  PLAYER_INSTRUCTION_TAGS,
  PLAYER_POSITIONS,
} from '@/domain'

const CAPABILITIES = [
  { value: MATCH_FORMAT_IDS.length, label: 'Match formats', detail: 'IFAB · FA · FIFA' },
  { value: DRAWING_KINDS.length, label: 'Drawing tools', detail: 'Passes, runs, zones, notes' },
  { value: PLAYER_POSITIONS.length, label: 'Position codes', detail: 'GK through to striker' },
  { value: PLAYER_INSTRUCTION_TAGS.length, label: 'Instruction tags', detail: 'Controlled coaching vocabulary' },
] as const

export function FoundationToolkitCard() {
  return (
    <section aria-labelledby="toolkit-heading">
      <Card className="p-5 sm:p-6">
        <SectionHeader
          id="toolkit-heading"
          eyebrow="Domain toolkit"
          title="Modelled before it is built."
          description="Framework-free data that the live workspaces and later phases build on."
        />

        <dl className="mt-4 grid grid-cols-2 gap-2.5">
          {CAPABILITIES.map((item) => (
            <div key={item.label} className="rounded-xl border border-line/70 bg-canvas/45 px-3.5 py-3">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
                {item.label}
              </dt>
              <dd className="mt-1.5 font-mono text-xl font-semibold leading-none text-turf-200">
                {item.value}
              </dd>
              <dd className="mt-1.5 text-[11px] leading-4 text-ink-subtle">{item.detail}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-4 flex items-start gap-2 border-t border-line/70 pt-4 text-[11.5px] leading-5 text-ink-subtle">
          <Database className="mt-0.5 size-3.5 shrink-0 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
          <span>
            Pure TypeScript in <span className="font-mono text-[11px] text-ink-muted">src/domain</span>{' '}
            — no React or Three.js imports. Plain, versioned JSON with unit-tested validators.
          </span>
        </p>
      </Card>
    </section>
  )
}
