import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Network, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { useToast } from '@/components/ui/toast/toastContext'
import {
  BUILT_IN_FORMATION_COUNTS,
  MATCH_FORMAT_IDS,
  cloneFormationSlots,
  getDefaultFormation,
  getFormationsForFormat,
} from '@/domain'
import type { Formation, MatchFormatId } from '@/domain'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useStudioStore } from '@/store'
import { FormationCard } from './FormationCard'
import { FormationEditor } from './FormationEditor'
import {
  describeFormationLink,
  findFormationLinks,
  formationToDraft,
  formatTitle,
  newFormationDraft,
  suggestFormationCopyName,
  type FormationDraft,
} from './formationUi'

const FORMAT_TAB_LABELS: Record<MatchFormatId, string> = {
  '11-a-side': '11-a-side',
  '7-a-side': '7-a-side',
  '5-a-side': 'Futsal',
}

const FORMAT_TABS = MATCH_FORMAT_IDS.map((id) => ({ value: id, label: FORMAT_TAB_LABELS[id] }))

interface EditorState {
  mode: 'create' | 'edit'
  formation: Formation | null
  initialDraft: FormationDraft
  templateLabel: string
}

/**
 * Formations workspace (Phase 3). Browses 26 built-in presets across the three
 * formats and lets coaches create, duplicate, edit and delete custom
 * formations with live SVG previews and domain-validated slot coordinates.
 * Everything is held in memory for this page session until Phase 5.
 */
import { ProjectStatus } from '@/features/sessions/ProjectStatus'

export function FormationsPage() {
  useDocumentTitle('Formations')
  const { notify } = useToast()
  const customFormations = useStudioStore((state) => state.customFormations)
  const workspaces = useStudioStore((state) => state.session.workspaces)
  const createFormation = useStudioStore((state) => state.createFormation)
  const updateFormation = useStudioStore((state) => state.updateFormation)
  const deleteFormation = useStudioStore((state) => state.deleteFormation)

  const [format, setFormat] = useState<MatchFormatId>('11-a-side')
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorNonce, setEditorNonce] = useState(0)
  const [deleting, setDeleting] = useState<Formation | null>(null)
  const editorAnchorRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!editor) return
    editorAnchorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [editor])

  const openEditor = (next: EditorState) => {
    setEditorNonce((nonce) => nonce + 1)
    setEditor(next)
  }

  const openCreate = () => {
    const template = getDefaultFormation(format)
    openEditor({
      mode: 'create',
      formation: null,
      initialDraft: newFormationDraft(format),
      templateLabel: template.name,
    })
  }

  const openDuplicate = (formation: Formation) => {
    openEditor({
      mode: 'create',
      formation: null,
      initialDraft: {
        name: suggestFormationCopyName(format, formation.name, customFormations),
        description: formation.description,
        slots: cloneFormationSlots(formation),
      },
      templateLabel: formation.name,
    })
  }

  const openEdit = (formation: Formation) => {
    openEditor({
      mode: 'edit',
      formation,
      initialDraft: formationToDraft(formation),
      templateLabel: '',
    })
  }

  const handleFormatChange = (next: MatchFormatId) => {
    setFormat(next)
    setEditor(null)
  }

  const handleSave = (draft: FormationDraft): boolean => {
    if (!editor) return false
    if (editor.mode === 'edit' && editor.formation) {
      const changed = updateFormation(editor.formation.id, draft)
      notify(
        changed
          ? { message: `Saved "${draft.name.trim()}"`, tone: 'success' }
          : { message: 'No changes to save.', tone: 'info' },
      )
      setEditor(null)
      return true
    }
    const id = createFormation({
      name: draft.name,
      description: draft.description,
      slots: draft.slots,
      format,
    })
    if (!id) {
      notify({ message: 'Could not save the formation — check the fields.', tone: 'error' })
      return false
    }
    notify({ message: `Created custom formation "${draft.name.trim()}"`, tone: 'success' })
    setEditor(null)
    return true
  }

  const handleConfirmDelete = () => {
    if (!deleting) return
    const name = deleting.name
    deleteFormation(deleting.id)
    if (editor?.formation?.id === deleting.id) setEditor(null)
    setDeleting(null)
    notify({ message: `Deleted custom formation "${name}"`, tone: 'success' })
  }

  const formations = getFormationsForFormat(format, customFormations)
  const builtIns = formations.filter((formation) => formation.isBuiltIn)
  const customs = formations.filter((formation) => !formation.isBuiltIn)
  const deletingLinks = deleting ? findFormationLinks(workspaces, deleting.id) : []
  const deletingDefaultName = deleting ? getDefaultFormation(deleting.format).name : ''
  const usageFor = (formation: Formation) => findFormationLinks(workspaces, formation.id).length

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <ProjectStatus />
        <PageHeader
          eyebrow="Workspace · Shape and structure"
          title="Formations"
          description="Browse format-specific built-in shapes, duplicate one as a starting template, or design a custom formation slot by slot. Built-in presets stay protected; custom shapes autosave in your local library."
          icon={Network}
          meta={
            <>
              <Badge tone="turf" icon={CircleCheck}>
                Live · local library
              </Badge>
              <Badge tone="neutral">
                {BUILT_IN_FORMATION_COUNTS['11-a-side'] + BUILT_IN_FORMATION_COUNTS['7-a-side'] + BUILT_IN_FORMATION_COUNTS['5-a-side']}{' '}
                built-in presets
              </Badge>
            </>
          }
          actions={
            <Button variant="primary" onClick={openCreate} data-new-formation="">
              <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
              New formation
            </Button>
          }
        />

        <Tabs
          items={FORMAT_TABS}
          value={format}
          onChange={handleFormatChange}
          idPrefix="formations-format"
          label="Formation format"
        >
          <div data-format-panel={format} className="grid gap-5">
            {editor ? (
              <div ref={editorAnchorRef} className="scroll-mt-24">
                <FormationEditor
                  key={`${editor.mode}-${editor.formation?.id ?? 'new'}-${editorNonce}`}
                  mode={editor.mode}
                  format={format}
                  initialDraft={editor.initialDraft}
                  editingId={editor.formation?.id ?? null}
                  templateLabel={editor.templateLabel}
                  onSave={handleSave}
                  onCancel={() => setEditor(null)}
                />
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-ink-muted" data-formation-counts={format}>
                <span className="font-semibold text-ink">{formatTitle(format)}</span> · {builtIns.length}{' '}
                built-in presets · {customs.length} custom
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Coordinates · team-relative 0–1
              </p>
            </div>

            {customs.length > 0 ? (
              <section aria-labelledby="custom-formations-heading" data-custom-formations="">
                <div className="flex items-center gap-2">
                  <h2 id="custom-formations-heading" className="text-[13px] font-semibold text-ink">
                    Custom formations
                  </h2>
                  <Badge size="sm" tone="turf">
                    {customs.length}
                  </Badge>
                </div>
                <div className="mt-3 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                  {customs.map((formation) => (
                    <FormationCard
                      key={formation.id}
                      formation={formation}
                      usageCount={usageFor(formation)}
                      onEdit={openEdit}
                      onDuplicate={openDuplicate}
                      onDelete={setDeleting}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <section aria-labelledby="builtin-formations-heading" data-builtin-formations="">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="builtin-formations-heading" className="text-[13px] font-semibold text-ink">
                  Built-in presets
                </h2>
                <Badge size="sm" tone="neutral">
                  {builtIns.length}
                </Badge>
                <span className="text-[11px] text-ink-subtle">
                  Read-only — duplicate one to customise every slot.
                </span>
              </div>
              <div className="mt-3 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {builtIns.map((formation) => (
                  <FormationCard
                    key={formation.id}
                    formation={formation}
                    usageCount={usageFor(formation)}
                    onEdit={openEdit}
                    onDuplicate={openDuplicate}
                    onDelete={setDeleting}
                  />
                ))}
              </div>
            </section>
          </div>
        </Tabs>
      </div>

      {deleting ? (
        <ConfirmDialog
          open
          title={`Delete ${deleting.name}?`}
          description={`Custom formation · ${formatTitle(deleting.format)}`}
          confirmLabel="Delete formation"
          confirmDataAttr="confirm-delete-formation"
          onConfirm={handleConfirmDelete}
          onClose={() => setDeleting(null)}
        >
          <p>
            The custom formation is removed from the formation library for {formatTitle(deleting.format)}.
            Built-in presets are never affected.
          </p>
          {deletingLinks.length > 0 ? (
            <p>
              Currently used by {deletingLinks.length}{' '}
              {deletingLinks.length === 1 ? 'Studio team' : 'Studio teams'} (
              {deletingLinks.map(describeFormationLink).join(' · ')}). Those teams reset to the default{' '}
              {deletingDefaultName} shape and re-pick suitable squad players where a squad is linked.
            </p>
          ) : (
            <p>No Studio team currently uses this formation, so no lineups change.</p>
          )}
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
