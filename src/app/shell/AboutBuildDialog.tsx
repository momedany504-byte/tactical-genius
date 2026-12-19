import { CircleCheck, Clock, Copy, Database, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/toast/toastContext'
import { BRAND } from '@/config/brand'
import { PLANNED_MODULES } from '@/config/modules'
import { copyText } from '@/lib/clipboard'
import { buildBuildSummary } from './buildSummary'

interface AboutBuildDialogProps {
  open: boolean
  onClose: () => void
}

const INCLUDED = [
  'Routed application shell with responsive sidebar and mobile navigation drawer',
  'Live 3D Tactical Studio with format-accurate pitches, goals, flags and camera presets',
  'Official and training pitch standards generated from the tested domain specifications',
  'Squads & Players workspace: real squad profiles, rosters, positions, optional attributes and photos',
  'Formations workspace: 26 built-in presets across three formats and a custom formation editor',
  'Studio lineups with draggable 3D player tokens, bench swaps, captains and label modes',
  'Eight tactical drawing kinds, player/team instructions, keyboard shortcuts and grouped undo/redo',
  'Local autosave, session management, reusable libraries, JSON projects, PNG export and deterministic simulation',
  'Rule-based simulation, grounded analysis, saved-run performance summaries and a filterable nine-phase delivery roadmap',
] as const

const NOT_INCLUDED =
  'Live cloud deployment and cross-user RLS verification, external match-data imports, invitations, scoped sharing and real-time collaboration.'

export function AboutBuildDialog({ open, onClose }: AboutBuildDialogProps) {
  const { notify } = useToast()

  const handleCopy = async () => {
    const copied = await copyText(buildBuildSummary())
    notify(
      copied
        ? { message: 'Build summary copied to clipboard', tone: 'success' }
        : { message: 'Could not access the clipboard in this browser.', tone: 'error' },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="About this build"
      description={`${BRAND.name} v${BRAND.version} · ${BRAND.phase} — ${BRAND.phaseLabel}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleCopy}>
            <Copy className="size-4" strokeWidth={1.8} aria-hidden="true" />
            Copy build summary
          </Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="turf" icon={CircleCheck}>
          Phases 0–7 complete
        </Badge>
        <Badge tone="gold" icon={Clock}>
          Phase 8 in progress · external launch checks pending
        </Badge>
      </div>

      <p className="mt-4 text-[13px] leading-6 text-ink-muted">
        Tactical Genius is delivered in nine gated phases. Phases 0–7 are complete, including the
        multi-format studio, local project management, deterministic simulation, grounded analysis and
        saved-run performance summaries. Phase 8 adds the local-first Coach Workspace; live cloud and
        hosting checks still need operator configuration.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-line bg-canvas/45 p-4">
          <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
            <ShieldCheck className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
            Included in this build
          </h3>
          <ul className="mt-3 space-y-2 text-[12px] leading-5 text-ink-muted">
            {INCLUDED.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-[7px] size-1 shrink-0 rounded-full bg-turf-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-line bg-canvas/45 p-4">
          <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
            <Database className="size-4 text-ink-subtle" strokeWidth={1.8} aria-hidden="true" />
            Not in this build
          </h3>
          <p className="mt-3 text-[12px] leading-5 text-ink-muted">{NOT_INCLUDED}</p>
          <p className="mt-3 border-t border-line/80 pt-3 text-[11.5px] leading-5 text-ink-subtle">
            Session and library data are saved in this browser using IndexedDB. Nothing is uploaded.
            Check save status and keep JSON backups; browser storage can be cleared or unavailable.
            Planned modules contain no placeholder charts, fake players or canned AI insights.
          </p>
        </section>
      </div>

      <section className="mt-4 rounded-xl border border-line bg-canvas/45 p-4">
        <h3 className="text-[12.5px] font-semibold text-ink">Planned module targets</h3>
        <ul className="mt-3 grid gap-x-4 gap-y-2 text-[12px] sm:grid-cols-2">
          {PLANNED_MODULES.map((module) => (
            <li key={module.id} className="flex items-center justify-between gap-3">
              <span className="truncate text-ink-muted">{module.label}</span>
              <Badge tone="neutral" size="sm">
                Planned · {module.targetPhase}
              </Badge>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-4 font-mono text-[10px] uppercase leading-5 tracking-[0.1em] text-ink-subtle">
        Docs in repository: README.md · docs/ARCHITECTURE.md · docs/DATA_MODELS.md ·
        docs/IMPLEMENTATION_PLAN.md · DEVELOPMENT_PROGRESS.md
      </p>
    </Dialog>
  )
}
