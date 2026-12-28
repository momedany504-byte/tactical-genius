import { describe, expect, it } from 'vitest'
import playerBriefView from '../PlayerBriefView.tsx?raw'
import playerBriefDialog from '../PlayerBriefDialog.tsx?raw'
import qrCode from '../QrCode.tsx?raw'
import sharedBoardPage from '../../share/SharedBoardPage.tsx?raw'
import comparisonExport from '../../../services/export/comparison.ts?raw'

describe('interactive Match Day Brief, role-card QR and watermark UI', () => {
  it('exposes interactive brief controls without mutating Matchweek data', () => {
    for (const marker of [
      'data-brief-tabs', 'data-brief-tab="overview"', 'data-brief-tab="roles"',
      'data-brief-print', 'data-brief-role-search', 'data-brief-role-scope',
      'data-brief-focus-section', 'data-brief-open-roles', 'data-brief-watermark',
    ]) expect(playerBriefView).toContain(marker)
    expect(playerBriefView).not.toContain('saveProjectMatchweek')
    expect(playerBriefView).toContain('window.print()')
  })

  it('renders per-player QR codes offline and reuses the read-only shared brief URL', () => {
    expect(qrCode).toContain("from 'qrcode-generator'")
    expect(qrCode).toContain('data-qr-code')
    expect(playerBriefView).toContain("id={`player-${encodeURIComponent(player.id)}`}")
    expect(playerBriefView).toContain('data-brief-role-qr')
    expect(playerBriefView).toContain('shareUrl}#player-')
    expect(playerBriefDialog).toContain('shareUrl={link || null}')
    expect(sharedBoardPage).toContain('shareUrl={shareUrl}')
  })

  it('keeps a Tactical Genius watermark on the exported comparison and the brief', () => {
    expect(comparisonExport).toContain("context.fillText('Tactical Genius'")
    expect(comparisonExport).toContain('context.globalAlpha = 0.42')
    expect(playerBriefView).toContain('data-brief-watermark')
  })
})
