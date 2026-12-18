import type { AnalysisResult } from '@/domain/analysis'

const KEY = 'tg:analysis-history:v1'
const isResult = (value: unknown): value is AnalysisResult => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && (value as { schemaVersion?: unknown }).schemaVersion === 1

export function readAnalysisHistory(): AnalysisResult[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(value) ? value.filter(isResult).slice(0, 20) : []
  } catch { return [] }
}

export function saveAnalysisHistory(result: AnalysisResult): void {
  try { window.localStorage.setItem(KEY, JSON.stringify([result, ...readAnalysisHistory().filter((item) => item.analysisId !== result.analysisId)].slice(0, 20))) } catch { /* Best effort; the result stays visible in memory. */ }
}
