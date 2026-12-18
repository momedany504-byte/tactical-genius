import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { exportStudioPng } from '@/services/export/png'
import { useStudioStore } from '@/store'

export function PngExportButton() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <div><Button variant="secondary" data-export-png="" disabled={busy} onClick={async () => {
    setBusy(true); setError('')
    const session = useStudioStore.getState().session
    try { await exportStudioPng(session.name, session.activeFormat) }
    catch (error) { setError(error instanceof Error ? error.message : 'Export failed.') }
    finally { setBusy(false) }
  }}>{busy ? 'Exporting…' : 'Export PNG'}</Button>{error ? <p role="alert" className="mt-2 text-xs text-red-300">{error}</p> : null}</div>
}
