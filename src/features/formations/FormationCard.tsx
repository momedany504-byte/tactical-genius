import { Copy, Pencil, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import type { Formation } from '@/domain'
import { FormationPitchPreview } from './FormationPitchPreview'
import { summariseFormationSlots } from './formationUi'

interface FormationCardProps {
  formation: Formation
  /** Number of Studio teams currently using this formation as their shape. */
  usageCount: number
  onEdit: (formation: Formation) => void
  onDuplicate: (formation: Formation) => void
  onDelete: (formation: Formation) => void
}

/**
 * Gallery card for one formation: top-view SVG preview, shape summary and
 * actions. Built-in presets expose only duplicate-as-custom; custom formations
 * can be edited, duplicated or deleted.
 */
export function FormationCard({
  formation,
  usageCount,
  onEdit,
  onDuplicate,
  onDelete,
}: FormationCardProps) {
  return (
    <Card
      className="flex min-w-0 flex-col p-3.5"
      data-formation-card={formation.id}
      data-built-in={formation.isBuiltIn ? 'true' : 'false'}
    >
      <div className="rounded-xl border border-line/70 bg-canvas/60 p-2">
        <FormationPitchPreview
          slots={formation.slots}
          className="mx-auto max-w-[158px]"
          label={`${formation.name} formation preview`}
        />
      </div>

      <div className="mt-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-[14px] font-semibold tracking-[-0.015em] text-ink">
            {formation.name}
          </h3>
          <p className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-subtle">
            {summariseFormationSlots(formation.slots)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge size="sm" tone={formation.isBuiltIn ? 'neutral' : 'turf'}>
            {formation.isBuiltIn ? 'Built-in' : 'Custom'}
          </Badge>
          {usageCount > 0 ? (
            <Badge size="sm" tone="gold">
              In Studio · {usageCount}
            </Badge>
          ) : null}
        </div>
      </div>

      <p className="mt-2 line-clamp-2 min-h-10 text-[11.5px] leading-5 text-ink-muted">
        {formation.description || (formation.isBuiltIn ? 'Built-in preset.' : 'Custom coach formation.')}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-3">
        {formation.isBuiltIn ? (
          <>
            <span className="mr-auto text-[10px] font-medium text-ink-subtle">Protected preset</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onDuplicate(formation)}
              title="Duplicate this preset as a custom formation"
              data-duplicate-formation=""
            >
              <Copy className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Duplicate
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onEdit(formation)}
              data-edit-formation=""
              aria-label={`Edit ${formation.name}`}
            >
              <Pencil className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Edit
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onDuplicate(formation)}
              data-duplicate-formation=""
              aria-label={`Duplicate ${formation.name}`}
            >
              <Copy className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Duplicate
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onDelete(formation)}
              data-delete-formation=""
              aria-label={`Delete ${formation.name}`}
              className="ml-auto text-red-200 hover:bg-red-500/10 hover:text-red-100"
            >
              <Trash2 className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
              Delete
            </Button>
          </>
        )}
      </div>
    </Card>
  )
}
