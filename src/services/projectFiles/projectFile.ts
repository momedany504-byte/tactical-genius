import type { ClubBrandKit } from '@/domain'
import { isValidBrandKit, matchweekReferencesSession } from '@/domain'
import { nowIso } from '@/lib/id'
import type { ProjectEnvelope, ProjectData } from '@/services/persistence/project'
import { validateProject } from '@/services/persistence/validation'
import { mergeProjectData } from '@/services/persistence/mergeProject'

export const PROJECT_FILE_KIND = 'tactical-genius-project' as const
export const PROJECT_FILE_SCHEMA_VERSION = 1 as const
export const MAX_PROJECT_FILE_BYTES = 5 * 1024 * 1024
export const PROJECT_FILE_ACCEPT = '.json,application/json,text/plain'

export interface ProjectFile {
  schemaVersion: typeof PROJECT_FILE_SCHEMA_VERSION
  kind: typeof PROJECT_FILE_KIND
  exportedAt: string
  project: ProjectEnvelope
  brandKit: ClubBrandKit | null
}

export type ProjectFileErrorCode =
  | 'invalid-json'
  | 'too-large'
  | 'unsupported-version'
  | 'incomplete'
  | 'invalid-structure'
  | 'unknown'

export class ProjectFileError extends Error {
  readonly code: ProjectFileErrorCode
  constructor(code: ProjectFileErrorCode, message = code) {
    super(message)
    this.name = 'ProjectFileError'
    this.code = code
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function projectFileErrorMessage(code: ProjectFileErrorCode | string | null | undefined, language: 'en' | 'ar'): string {
  const messages: Record<ProjectFileErrorCode, { en: string; ar: string }> = {
    'invalid-json': {
      en: 'This file is not valid JSON. Choose a project file exported from Tactical Genius.',
      ar: 'هذا الملف ليس بصيغة JSON صالحة. اختر ملف مشروع تم تصديره من Tactical Genius.',
    },
    'too-large': {
      en: 'This project file is larger than 5 MB. Choose a smaller project file.',
      ar: 'ملف المشروع أكبر من 5 ميجابايت. اختر ملف مشروع أصغر.',
    },
    'unsupported-version': {
      en: 'This project file was created by an unsupported version. Update the app and try again.',
      ar: 'تم إنشاء ملف المشروع بإصدار غير مدعوم. حدّث التطبيق ثم حاول مرة أخرى.',
    },
    incomplete: {
      en: 'This project file is incomplete. It must include the project data and board list.',
      ar: 'ملف المشروع غير مكتمل. يجب أن يحتوي على بيانات المشروع وقائمة اللوحات.',
    },
    'invalid-structure': {
      en: 'This project file is damaged or contains unsupported fields. Your existing work was not changed.',
      ar: 'ملف المشروع تالف أو يحتوي على حقول غير مدعومة. لم يتم تغيير عملك الحالي.',
    },
    unknown: {
      en: 'The project file could not be imported. Your existing work was not changed.',
      ar: 'تعذّر استيراد ملف المشروع. لم يتم تغيير عملك الحالي.',
    },
  }
  return messages[(code ?? 'unknown') as ProjectFileErrorCode]?.[language] ?? messages.unknown[language]
}

export function projectFileFilename(title: string): string {
  const slug = title.trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70)
  return `${slug || 'tactical-genius-project'}.json`
}

/** Complete lossless snapshot, schema-validated before leaving the app. */
export function buildProjectFile(project: ProjectEnvelope): ProjectFile {
  const validated = validateProject(project)
  const brandKit = validated.data.brandKit ? structuredClone(validated.data.brandKit) : null
  return {
    schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
    kind: PROJECT_FILE_KIND,
    exportedAt: nowIso(),
    project: structuredClone(validated),
    brandKit,
  }
}

export function serializeProjectFile(project: ProjectEnvelope): string {
  const file = buildProjectFile(project)
  const text = JSON.stringify(file, null, 2)
  if (new TextEncoder().encode(text).byteLength > MAX_PROJECT_FILE_BYTES) throw new ProjectFileError('too-large')
  return text
}

/** A single board plus only the squads/formations it references. */
export function projectForSession(project: ProjectEnvelope, sessionId: string): ProjectEnvelope {
  const validated = validateProject(project)
  const session = validated.data.sessions.find((item) => item.id === sessionId)
  if (!session) throw new ProjectFileError('incomplete')
  const squadIds = new Set<string>()
  const formationIds = new Set<string>()
  for (const workspace of Object.values(session.workspaces)) {
    if (!workspace) continue
    for (const side of ['home', 'away'] as const) {
      const team = workspace[side]
      if (team.squadId) squadIds.add(team.squadId)
      if (team.formationId) formationIds.add(team.formationId)
    }
  }
  const data: ProjectData = {
    activeSessionId: session.id,
    sessions: [structuredClone(session)],
    squads: structuredClone(validated.data.squads.filter((squad) => squadIds.has(squad.id))),
    formations: structuredClone(validated.data.formations.filter((formation) => formationIds.has(formation.id))),
    ...(validated.data.brandKit ? { brandKit: structuredClone(validated.data.brandKit) } : {}),
    ...(validated.data.matchweeks?.some((week) => matchweekReferencesSession(week, session.id))
      ? { matchweeks: structuredClone(validated.data.matchweeks.filter((week) => matchweekReferencesSession(week, session.id))) }
      : {}),
  }
  return validateProject({ schemaVersion: 1, savedAt: validated.savedAt, data })
}

/**
 * Explicit allowlist + type validation. No unchecked spreading into the store:
 * the caller receives a freshly validated, structured-cloned project only.
 */
export function parseProjectFile(text: string, options: { byteLength?: number } = {}): ProjectFile {
  const byteLength = options.byteLength ?? new TextEncoder().encode(text).byteLength
  if (byteLength > MAX_PROJECT_FILE_BYTES) throw new ProjectFileError('too-large')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new ProjectFileError('invalid-json') }
  if (!isRecord(raw)) throw new ProjectFileError('invalid-structure')
  if (raw.schemaVersion !== PROJECT_FILE_SCHEMA_VERSION) throw new ProjectFileError('unsupported-version')
  if (raw.kind !== PROJECT_FILE_KIND) throw new ProjectFileError('invalid-structure')
  const allowed = new Set(['schemaVersion', 'kind', 'exportedAt', 'project', 'brandKit'])
  if (Object.keys(raw).some((key) => !allowed.has(key))) throw new ProjectFileError('invalid-structure')
  if (typeof raw.exportedAt !== 'string' || !Number.isFinite(Date.parse(raw.exportedAt))) throw new ProjectFileError('invalid-structure')
  if (!isRecord(raw.project)) throw new ProjectFileError('incomplete')
  const projectRecord = raw.project
  const data = projectRecord.data
  if (
    !isRecord(data)
    || typeof data.activeSessionId !== 'string'
    || !Array.isArray(data.sessions)
    || !Array.isArray(data.squads)
    || !Array.isArray(data.formations)
  ) {
    throw new ProjectFileError('incomplete')
  }
  if (raw.brandKit !== undefined && raw.brandKit !== null && !isValidBrandKit(raw.brandKit)) {
    throw new ProjectFileError('invalid-structure')
  }
  let project: ProjectEnvelope
  try {
    project = structuredClone(validateProject(projectRecord))
  } catch {
    throw new ProjectFileError('invalid-structure')
  }
  const topLevelBrandKit = raw.brandKit !== undefined && raw.brandKit !== null ? raw.brandKit as ClubBrandKit : null
  if (!project.data.brandKit && topLevelBrandKit) project.data.brandKit = structuredClone(topLevelBrandKit)
  return {
    schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
    kind: PROJECT_FILE_KIND,
    exportedAt: raw.exportedAt,
    project,
    brandKit: project.data.brandKit ? structuredClone(project.data.brandKit) : null,
  }
}

export interface ImportedProject {
  project: ProjectEnvelope
  importedSessions: number
  totalSessions: number
}

/**
 * Merges a parsed project file into the current local project. Conflicting
 * board IDs receive a new ID and the localized "(Imported)" suffix; identical
 * boards and referenced squads/formations are not duplicated.
 */
export function importProjectFile(
  text: string,
  existing: ProjectEnvelope,
  options: { language: 'en' | 'ar'; byteLength?: number },
): ImportedProject {
  const file = parseProjectFile(text, { byteLength: options.byteLength })
  const current = validateProject(existing)
  const suffix = options.language === 'ar' ? ' (مستورد)' : ' (Imported)'
  const data = mergeProjectData(current.data, file.project.data, { boardSuffix: suffix })
  const project = validateProject({ schemaVersion: 1, savedAt: nowIso(), data })
  return {
    project,
    importedSessions: file.project.data.sessions.length,
    totalSessions: project.data.sessions.length,
  }
}

/** Browser helper: enforces the size limit before reading the whole file. */
export async function readProjectFile(file: Pick<File, 'size' | 'text'>): Promise<ProjectFile> {
  if (file.size > MAX_PROJECT_FILE_BYTES) throw new ProjectFileError('too-large')
  let text: string
  try { text = await file.text() } catch { throw new ProjectFileError('invalid-json') }
  return parseProjectFile(text, { byteLength: file.size })
}
