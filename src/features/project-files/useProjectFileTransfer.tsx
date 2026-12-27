import { useRef, useState } from 'react'
import { useLanguage } from '@/services/localization'
import { currentProject, replaceProject } from '@/store/projectStore'
import { downloadBlob } from '@/services/export/download'
import { validateProject } from '@/services/persistence/validation'
import {
  MAX_PROJECT_FILE_BYTES,
  PROJECT_FILE_ACCEPT,
  ProjectFileError,
  importProjectFile,
  projectFileErrorMessage,
  projectFileFilename,
  projectForSession,
  serializeProjectFile,
} from '@/services/projectFiles/projectFile'

export interface ProjectFileTransferMessage {
  tone: 'ok' | 'error'
  text: string
}

/**
 * Shared Dashboard/Studio project-file actions. Every export/import goes
 * through the strict schema validator in `projectFile.ts`; this hook only
 * handles the file input, download and user feedback.
 */
export function useProjectFileTransfer() {
  const { language, t } = useLanguage()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<ProjectFileTransferMessage | null>(null)

  const exportProject = () => {
    try {
      const project = validateProject(currentProject())
      const text = serializeProjectFile(project)
      downloadBlob(new Blob([text], { type: 'application/json' }), projectFileFilename(project.data.sessions.find((s) => s.id === project.data.activeSessionId)?.name ?? 'tactical-genius-project'))
      setMessage({ tone: 'ok', text: t('Project exported as .json.') })
    } catch (error) {
      setMessage({ tone: 'error', text: projectFileErrorMessage(error instanceof ProjectFileError ? error.code : 'unknown', language) })
    }
  }

  const exportSession = (sessionId: string) => {
    try {
      const project = projectForSession(validateProject(currentProject()), sessionId)
      const session = project.data.sessions[0]!
      const text = serializeProjectFile(project)
      downloadBlob(new Blob([text], { type: 'application/json' }), projectFileFilename(session.name))
      setMessage({ tone: 'ok', text: t('Board exported as .json.') })
    } catch (error) {
      setMessage({ tone: 'error', text: projectFileErrorMessage(error instanceof ProjectFileError ? error.code : 'unknown', language) })
    }
  }

  const importFile = async (file: File | null | undefined) => {
    if (!file || busy) return
    setBusy(true)
    setMessage(null)
    try {
      if (file.size > MAX_PROJECT_FILE_BYTES) throw new ProjectFileError('too-large')
      let text: string
      try { text = await file.text() } catch { throw new ProjectFileError('invalid-json') }
      const result = importProjectFile(text, currentProject(), { language, byteLength: file.size })
      if (!await replaceProject(result.project)) throw new ProjectFileError('unknown')
      setMessage({ tone: 'ok', text: language === 'ar' ? `تم استيراد ${result.importedSessions} لوحة. تم الحفاظ على عملك الحالي.` : `Imported ${result.importedSessions} board${result.importedSessions === 1 ? '' : 's'}. Existing work was kept.` })
    } catch (error) {
      setMessage({ tone: 'error', text: projectFileErrorMessage(error instanceof ProjectFileError ? error.code : 'unknown', language) })
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const openImport = () => inputRef.current?.click()

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={PROJECT_FILE_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      data-project-file-input=""
      onChange={(event) => { void importFile(event.target.files?.[0] ?? null) }}
    />
  )

  return { input, exportProject, exportSession, importFile, openImport, busy, message, setMessage }
}
