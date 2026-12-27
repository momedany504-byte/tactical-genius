import { describe, expect, it } from 'vitest'
import studioPage from '../StudioPage.tsx?raw'
import studioHeader from '../StudioHeader.tsx?raw'
import studioViewport from '../StudioViewport.tsx?raw'
import studioExportMenu from '../StudioExportMenu.tsx?raw'
import equipmentLayer from '../scene/EquipmentLayer.tsx?raw'
import performancePage from '../../performance/PerformancePage.tsx?raw'
import localization from '../../../services/localization.ts?raw'

describe('Tactical Studio UI boundaries', () => {
  it('reads the active format and pitch dimensions but renders no format/dimension controls', () => {
    expect(studioPage).toContain('selectActiveFormat')
    expect(studioPage).toContain('selectActiveWorkspace')
    expect(studioPage).toContain('workspace.pitch')
    expect(studioPage).not.toContain('FormatSelector')
    expect(studioHeader).not.toContain('FormatSelector')
    expect(studioHeader).not.toContain('onFormatChange')
    expect(studioViewport).toContain('pitch.dimensions.length')
    expect(studioViewport).toContain('pitch.dimensions.width')
    expect(studioViewport).not.toContain('PITCH_STANDARD_OPTIONS')
    expect(studioViewport).not.toContain('FormatSelector')
  })

  it('offers a quick player representation toggle while keeping 3D as the default', () => {
    expect(studioPage).toContain('representation={representation}')
    expect(studioPage).toContain('onRepresentationChange={setRepresentation}')
    expect(studioViewport).toContain('data-player-representation-toggle')
    expect(studioViewport).toContain("'3D Players'")
    expect(studioViewport).toContain("'Discs'")
    expect(localization).toContain("'Player representation': 'طريقة عرض اللاعبين'")
    expect(localization).toContain("'Discs': 'أقراص'")
  })

  it('keeps image and Drill Card exports in Studio and video exports only in Performance Analysis', () => {
    expect(studioExportMenu).toContain('exportStudioPng')
    expect(studioExportMenu).toContain('data-export-drill-card')
    expect(studioExportMenu).not.toContain('recordSimulationVideo')
    expect(studioExportMenu).not.toContain('captureStream')
    expect(performancePage).not.toContain('exportStudioPng')
    expect(performancePage).not.toContain('Export Drill Card')
    expect(performancePage).toContain('recordSimulationVideo')
    expect(performancePage).toContain('data-video-aspect')
    expect(performancePage).toContain('data-video-resolution')
    expect(performancePage).toContain('data-video-slow-motion')
  })

  it('renders extra balls with the same FootballBall component, geometry and material as the match ball', () => {
    expect(equipmentLayer).toContain("import { FootballBall } from './FootballBall'")
    expect(equipmentLayer).toContain('<ExtraBallModel')
    expect(equipmentLayer).toContain('<FootballBall')
    expect(equipmentLayer).toContain('extraBallVisualGeometry')
    expect(equipmentLayer).not.toContain("case 'extra-ball':\n      return <>\n        <mesh position={[0, 0.22, 0]}")
  })
})
