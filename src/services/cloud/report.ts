import type { ProjectEnvelope } from '@/services/persistence/project'

export function buildProjectReport(project: ProjectEnvelope): string {
  const { sessions, squads, formations } = project.data
  const lines = sessions.map((session) => `<li><strong>${escapeHtml(session.name)}</strong> · ${session.activeFormat} · ${Object.keys(session.workspaces).length} format workspace(s)</li>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Tactical Genius coaching report</title><style>body{font:16px system-ui;background:#0a100d;color:#e6f0ea;max-width:900px;margin:40px auto;padding:0 24px}h1{color:#72dba6}li{margin:10px 0}</style></head><body><h1>Tactical Genius</h1><p>Local project report · generated ${new Date().toISOString()}</p><p>${sessions.length} session(s) · ${squads.length} squad(s) · ${formations.length} custom formation(s)</p><h2>Sessions</h2><ul>${lines || '<li>No saved sessions.</li>'}</ul><p>All values in this report come from the exported project. No performance rating or match statistic is inferred.</p></body></html>`
}
function escapeHtml(value: string): string { return value.replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] ?? character) }
