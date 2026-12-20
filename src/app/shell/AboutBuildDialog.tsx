import { Copy, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/toast/toastContext'
import { BRAND } from '@/config/brand'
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
  'Local autosave, session management, reusable libraries, PNG export and deterministic simulation',
  'Tactical analysis and saved-run performance summaries',
] as const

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
      description={`${BRAND.name} v${BRAND.version}`}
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
      <div className="grid gap-4">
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

      </div>

    </Dialog>
  )
}
