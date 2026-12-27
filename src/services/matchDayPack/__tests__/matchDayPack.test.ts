import { describe, expect, it } from 'vitest'
import {
  getBuiltInFormation,
  isValidBrandKit,
} from '@/domain'
import type {
  ClubBrandKit,
  Formation,
  SimulationKeyframe,
} from '@/domain'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { createEmptyWorkspace } from '@/store/studioTeamSetup'
import {
  PLAYER_CARD_HEIGHT,
  PLAYER_CARD_WIDTH,
  buildComparisonLayout,
  buildMatchDayBrief,
  buildMatchDayReportModel,
  buildPlayerCardModel,
  buildSinglePageImagePdfBytes,
  buildTacticalComparison,
  contrastRatio,
  dataUrlToBytes,
  defaultPlayerCardNote,
  defaultReportFields,
  formatLabel,
  hasInstructionContent,
  initialsOf,
  instructionSummary,
  instructionTagLabel,
  isValidComparisonPoint,
  listPlayerCardCandidates,
  mapComparisonPoint,
  matchDayPackFilename,
  parseHexColor,
  packCopy,
  packFormat,
  packText,
  positionLabel,
  readableInk,
  resolvePackBranding,
  resolvePlayerCardCandidate,
  sanitizePackSlug,
  selectInitialPlayerCardKey,
  selectKeyframePair,
  whatsappShareUrl,
} from '../index'

const VALID_BRAND: ClubBrandKit = {
  teamName: '  Al Noor  ',
  primaryColor: '#123456',
  secondaryColor: '#FEDCBA',
  coachName: '  Coach Hana  ',
  logoDataUrl: 'data:image/png;base64,AAAA',
  updatedAt: '2026-12-18T00:00:00.000Z',
}

function setup() {
  const squads = makeSquads()
  const workspace = makeWorkspace(squads)
  return { squads, workspace }
}

function frame(
  id: string,
  players: Record<string, [number, number]>,
  duration = 1.5,
): SimulationKeyframe {
  return { id, duration, players, ball: { x: 0.5, y: 0.5 } }
}

describe('Match Day Pack copy and labels', () => {
  it('provides full English/Arabic pack copy and interpolates values', () => {
    expect(packText('en', 'packTitle')).toBe('Unified Match Day Pack')
    expect(packText('ar', 'packTitle')).toBe('حزمة يوم المباراة الموحّدة')
    expect(packText('ar', 'exportReport')).not.toBe(packText('en', 'exportReport'))
    expect(packFormat('ar', 'comparisonMovedSummary', { moved: 3, total: 11 })).toContain('3')
    expect(packFormat('en', 'briefCharacters', { count: 42 })).toBe('42 characters')
    expect(packFormat('en', 'briefCharacters', { count: 4 })).not.toContain('{count}')
    for (const key of Object.keys(packCopy('en')) as (keyof ReturnType<typeof packCopy>)[]) {
      expect(packCopy('ar')[key].trim().length).toBeGreaterThan(0)
    }
  })

  it('localizes position, duty, instruction and format labels', () => {
    expect(positionLabel('ST', 'en')).toBe('Striker')
    expect(positionLabel('ST', 'ar')).toBe('مهاجم صريح')
    expect(instructionTagLabel('stay-wide', 'ar')).toBe('ابقَ واسعاً')
    expect(formatLabel('5-a-side', 'en')).toBe('Futsal')
    expect(formatLabel('5-a-side', 'ar')).toBe('خماسي الصالات')
    expect(formatLabel('7-a-side', 'en')).toBe('7-a-side')
  })
})

describe('filename sanitizing', () => {
  it('preserves Arabic and strips filesystem-hostile characters', () => {
    expect(sanitizePackSlug('  خطة المباراة!!  ')).toBe('خطة-المباراة')
    expect(sanitizePackSlug('Tactical Genius: Week 04 / Plan')).toBe('tactical-genius-week-04-plan')
    expect(sanitizePackSlug('***')).toBe('')
    expect(matchDayPackFilename('report', '  خطة المباراة  ', 'ar', 'pdf', { timestamp: 1234 }))
      .toBe('خطة-المباراة-1234.pdf')
    expect(matchDayPackFilename('comparison', '', 'en', 'png', { timestamp: 55 }))
      .toBe('tactical-comparison-55.png')
    expect(matchDayPackFilename('player-card', '', 'ar', 'png', { timestamp: 7 }))
      .toBe('بطاقة-لاعب-7.png')
    expect(matchDayPackFilename('report', 'x'.repeat(100), 'en', 'pdf', { timestamp: 9 }).length)
      .toBeLessThanOrEqual(64 + 1 + 10 + 1 + 4)
  })
})

describe('brand kit boundary', () => {
  it('validates and trims a saved kit, otherwise falls back to Tactical Genius chrome', () => {
    expect(isValidBrandKit(VALID_BRAND)).toBe(true)
    const kit = resolvePackBranding(VALID_BRAND)
    expect(kit).toMatchObject({
      source: 'club',
      teamName: 'Al Noor',
      coachName: 'Coach Hana',
      primaryColor: '#123456',
      secondaryColor: '#FEDCBA',
      logoDataUrl: VALID_BRAND.logoDataUrl,
    })
    expect(resolvePackBranding(null)).toMatchObject({
      source: 'default',
      teamName: 'Tactical Genius',
      coachName: null,
      logoDataUrl: null,
    })
    expect(resolvePackBranding({ ...VALID_BRAND, primaryColor: 'red' }).source).toBe('default')
    expect(resolvePackBranding({ ...VALID_BRAND, teamName: '   ' }).source).toBe('default')
    expect(resolvePackBranding({ ...VALID_BRAND, logoDataUrl: 'data:image/svg+xml;base64,AAAA' }).source)
      .toBe('default')
    expect(resolvePackBranding({ ...VALID_BRAND, coachName: undefined }).coachName).toBeNull()
  })

  it('keeps kit colours out of brand chrome and uses readable ink', () => {
    const { workspace, squads } = setup()
    const model = buildMatchDayReportModel({
      workspace,
      squads,
      sessionName: 'Derby',
      fields: { title: 'Derby plan', notes: 'Press high' },
      brandKit: VALID_BRAND,
      language: 'en',
      date: new Date('2026-12-18T00:00:00Z'),
    })
    const goalkeeper = model.groups[0].entries[0]!
    const outfield = model.groups[0].entries[1]!
    expect(goalkeeper.kitColor).toBe(workspace.home.colors.goalkeeper)
    expect(outfield.kitColor).toBe(workspace.home.colors.primary)
    expect(model.branding.primaryColor).toBe('#123456')
    expect(readableInk('#FFFFFF')).toBe('#07110C')
    expect(readableInk('#000000')).toBe('#F6FAF7')
    expect(contrastRatio('#FFFFFF', '#000000')).toBeGreaterThan(20)
    expect(parseHexColor('#12abEF')).toEqual({ r: 18, g: 171, b: 239 })
    expect(parseHexColor('oops')).toBeNull()
  })
})

describe('report model', () => {
  it('collects editable defaults, meta lines and grouped instructions', () => {
    const { workspace, squads } = setup()
    workspace.home.tactics.notes = 'Press high after goal kicks.'
    workspace.away.tactics.notes = 'Stay compact between the lines.'
    const fields = defaultReportFields(workspace, '  Derby Plan  ', 'en')
    expect(fields.title).toBe('Derby Plan')
    expect(fields.notes).toContain('Press high after goal kicks.')
    expect(fields.notes).toContain('Stay compact between the lines.')
    expect(fields.notes).toContain('Home · home test squad')

    workspace.home.lineup[1]!.instruction = {
      duty: 'attack',
      tags: ['stay-wide', 'overlap'],
      note: 'Attack the left channel.',
    }
    const model = buildMatchDayReportModel({
      workspace,
      squads,
      sessionName: 'Derby Plan',
      fields: { ...fields, notes: 'Keep the first pass clean.' },
      language: 'en',
      date: new Date('2026-12-18T00:00:00Z'),
    })
    expect(model.title).toBe('Derby Plan')
    expect(model.kicker).toBe('Tactical Genius · Match Day Report')
    expect(model.metaLine).toContain('home test squad vs away test squad')
    expect(model.metaLine).toContain('11-a-side')
    expect(model.coachLine).toBeNull()
    expect(model.groups[0].heading).toBe('Home · home test squad')
    expect(model.groups[0].formationName).toBe('4-3-3')
    expect(model.groups[0].entries[1]!.summary)
      .toBe('Attack · Stay wide · Overlap — Attack the left channel.')
    expect(model.groups[0].entries[1]!.positionLabel).toBe('Left Back')
    expect(model.totalPlayers).toBe(22)
    expect(model.boardTitle).toBe('Tactical board')
    expect(model.footerGeneratedBy).toBe('Generated in Tactical Genius')

    const arabic = buildMatchDayReportModel({
      workspace,
      squads,
      sessionName: '',
      fields: { title: '   ', notes: '' },
      language: 'ar',
    })
    expect(arabic.title).toBe('تقرير يوم المباراة')
    expect(arabic.groups[0].heading).toContain('صاحب الأرض')
    expect(arabic.metaLine).toContain('ضد')
    expect(arabic.notesTitle).toBe('الملاحظات الرئيسية')
    expect(arabic.groups[0].entries[0]!.positionLabel).toBe('حارس مرمى')
  })

  it('omits empty unassigned slots, keeps instruction-only slots and localizes duties', () => {
    const { workspace, squads } = setup()
    const slot = workspace.away.lineup[2]!
    slot.playerId = null
    slot.instruction = { duty: 'defend', tags: ['cover-space'], note: '' }
    const model = buildMatchDayReportModel({
      workspace,
      squads,
      sessionName: 'Derby',
      fields: { title: 'Derby', notes: '' },
      language: 'en',
    })
    const entry = model.groups[1].entries.find((candidate) => candidate.slotKey === slot.key)!
    expect(entry.playerName).toBeNull()
    expect(entry.shirtNumber).toBeNull()
    expect(entry.summary).toBe('Defend · Cover space')
    expect(hasInstructionContent({ duty: 'support', tags: [], note: '   ' })).toBe(false)
    expect(hasInstructionContent({ duty: 'support', tags: [], note: 'x' })).toBe(true)
    expect(instructionSummary({ duty: 'support', tags: ['stay-wide'], note: '' }, 'en', { includeDefaultDuty: false }))
      .toBe('Stay wide')
    expect(instructionSummary({ duty: 'support', tags: [], note: '' }, 'ar')).toBe('مساندة')
    expect(model.groups[1].entries.some((candidate) => candidate.playerName === null)).toBe(true)
  })
})

describe('comparison selection and layout', () => {
  it('validates keyframe pairs and uses first/last shared player positions', () => {
    const { workspace } = setup()
    const homeKey = workspace.home.lineup[0]!.playerId!
    const awayKey = workspace.away.lineup[0]!.playerId!
    expect(isValidComparisonPoint([0, 0.5])).toBe(true)
    expect(isValidComparisonPoint([1.1, 0.5])).toBe(false)
    expect(isValidComparisonPoint(['x', 0.5])).toBe(false)
    expect(selectKeyframePair(undefined)).toBeNull()
    expect(selectKeyframePair([])).toBeNull()
    expect(selectKeyframePair({ frames: [frame('one', { [homeKey]: [0.1, 0.5] })] })).toBeNull()
    expect(selectKeyframePair({ frames: [frame('one', {}), frame('two', {})] })).toBeNull()
    expect(selectKeyframePair({
      frames: [
        frame('one', { [homeKey]: [2, 0.5] }),
        frame('two', { [homeKey]: [0.2, 0.5] }),
      ],
    })).toBeNull()

    const frames = [
      frame('one', { [homeKey]: [0.1, 0.5], [awayKey]: [0.9, 0.5] }, 1.5),
      frame('two', { [homeKey]: [0.2, 0.5] }, 2),
      frame('three', { [homeKey]: [0.3, 0.5], [awayKey]: [0.8, 0.5] }, 0.5),
    ]
    const pair = selectKeyframePair({ frames })
    expect(pair).not.toBeNull()
    expect(pair!.first.id).toBe('one')
    expect(pair!.last.id).toBe('three')
    expect(pair!.frameCount).toBe(3)
    expect(pair!.sharedKeys.sort()).toEqual([homeKey, awayKey].sort())
    expect(pair!.firstStartSeconds).toBe(0)
    expect(pair!.lastStartSeconds).toBeCloseTo(3.5, 5)
  })

  it('prefers valid keyframes and falls back to formation slots honestly', () => {
    const { workspace, squads } = setup()
    const homeKey = workspace.home.lineup[0]!.playerId!
    const awayKey = workspace.away.lineup[0]!.playerId!
    workspace.simulation = {
      frames: [
        frame('first', { [homeKey]: [0.08, 0.5], [awayKey]: [0.92, 0.5] }),
        frame('last', { [homeKey]: [0.18, 0.45], [awayKey]: [0.84, 0.55] }),
      ],
    }
    const keyframeModel = buildTacticalComparison({ workspace, squads, language: 'en' })
    expect(keyframeModel).not.toBeNull()
    expect(keyframeModel!.mode).toBe('keyframes')
    expect(keyframeModel!.sourceLabel).toBe('Studio keyframes')
    expect(keyframeModel!.players).toHaveLength(2)
    expect(keyframeModel!.baselineCaption).toBe('First keyframe · 0.0s')
    expect(keyframeModel!.adjustedCaption).toBe('Last keyframe · 1.5s')
    expect(keyframeModel!.framesSummary).toBe('Keyframes: 2 · first to last')
    const moved = keyframeModel!.players.find((player) => player.playerKey === homeKey)!
    expect(moved.baseline).toEqual({ x: 0.08, y: 0.5 })
    expect(moved.adjusted).toEqual({ x: 0.18, y: 0.45 })
    expect(moved.hasMoved).toBe(true)
    expect(moved.distanceMeters).toBeGreaterThan(0.5)
    expect(keyframeModel!.stats.moved).toBe(2)

    // Invalid keyframe data (no shared usable position) falls back to the
    // formation baseline instead of fabricating a comparison.
    workspace.simulation = {
      frames: [
        frame('broken', { [homeKey]: [0.1, 0.5] }),
        frame('empty', {}),
      ],
    }
    const formationModel = buildTacticalComparison({ workspace, squads, language: 'en' })
    expect(formationModel).not.toBeNull()
    expect(formationModel!.mode).toBe('formation')
    expect(formationModel!.sourceLabel).toBe('Formation vs lineup')
    expect(formationModel!.players).toHaveLength(22)
    expect(formationModel!.players.find((player) => player.playerId === homeKey)!.hasMoved).toBe(false)
  })

  it('maps formation originals by key and mirrors away coordinates to global space', () => {
    const { workspace, squads } = setup()
    const team = workspace.home
    const formation = getBuiltInFormation(team.formationId!)!
    const slot = team.lineup[1]!
    const original = formation.slots.find((candidate) => candidate.key === slot.key)!
    team.lineup[1] = { ...slot, x: Math.min(1, original.x + 0.12), y: original.y }
    const awaySlot = workspace.away.lineup[1]!
    const awayFormation = getBuiltInFormation(workspace.away.formationId!)!
    const awayOriginal = awayFormation.slots.find((candidate) => candidate.key === awaySlot.key)!
    const model = buildTacticalComparison({ workspace, squads, language: 'en' })!
    const home = model.players.find((player) => player.side === 'home' && player.slotKey === slot.key)!
    const away = model.players.find((player) => player.side === 'away' && player.slotKey === awaySlot.key)!
    expect(home.baseline).toEqual({ x: original.x, y: original.y })
    expect(home.adjusted.x).toBeCloseTo(original.x + 0.12, 6)
    expect(home.hasMoved).toBe(true)
    expect(away.baseline.x).toBeCloseTo(1 - awayOriginal.x, 6)
    expect(away.baseline.y).toBeCloseTo(1 - awayOriginal.y, 6)
    expect(away.adjusted.x).toBeCloseTo(1 - awaySlot.x, 6)
    expect(model.players).toHaveLength(22)
  })

  it('looks up custom formations and returns null when no source or formation exists', () => {
    const { workspace, squads } = setup()
    workspace.home.formationId = 'custom-shape'
    workspace.home.formationName = 'Custom shape'
    const base = getBuiltInFormation('builtin-11-4-3-3')!
    const custom: Formation = { ...base, id: 'custom-shape', name: 'Custom shape', isBuiltIn: false }
    const customModel = buildTacticalComparison({
      workspace,
      squads,
      customFormations: [custom],
      language: 'en',
    })
    expect(customModel?.mode).toBe('formation')
    expect(customModel?.players).toHaveLength(22)

    workspace.home.formationId = null
    workspace.away.formationId = null
    workspace.simulation = undefined
    expect(buildTacticalComparison({ workspace, squads, language: 'en' })).toBeNull()
  })

  it('builds localizable captions and a valid mirrored layout', () => {
    const { workspace, squads } = setup()
    const english = buildTacticalComparison({ workspace, squads, language: 'en' })!
    const arabic = buildTacticalComparison({ workspace, squads, language: 'ar' })!
    expect(english.title).toBe('Tactical comparison')
    expect(arabic.title).toBe('مقارنة تكتيكية')
    expect(arabic.description).toContain('التشكيل')
    expect(arabic.baselineCaption).toBe('مراكز التشكيل الأصلية')
    expect(arabic.sourceLabel).toBe('من التشكيل الأصلي إلى التشكيلة')
    expect(arabic.statsLabel).toBe('لم تتغيّر مواقع أي لاعب بين اللقطتين.')
    expect(english.statsLabel).toBe('No player positions changed between the snapshots.')

    const layout = buildComparisonLayout()
    expect(layout.width).toBe(2400)
    expect(layout.height).toBe(1360)
    const [first, second] = layout.panels
    expect(first.panel.width).toBe(second.panel.width)
    expect(first.panel.x).toBeLessThan(second.panel.x)
    expect(first.panel.x + first.panel.width).toBeLessThan(second.panel.x)
    for (const panel of layout.panels) {
      expect(panel.pitch.x).toBeGreaterThanOrEqual(panel.pitchArea.x)
      expect(panel.pitch.y).toBeGreaterThanOrEqual(panel.pitchArea.y)
      expect(panel.pitch.x + panel.pitch.width).toBeLessThanOrEqual(panel.pitchArea.x + panel.pitchArea.width + 0.001)
      expect(panel.pitch.y + panel.pitch.height).toBeLessThanOrEqual(panel.pitchArea.y + panel.pitchArea.height + 0.001)
      expect(panel.pitch.width / panel.pitch.height).toBeCloseTo(105 / 68, 2)
    }
    const center = mapComparisonPoint({ x: 0.5, y: 0.5 }, first.pitch)
    expect(center.x).toBeCloseTo(first.pitch.x + first.pitch.width / 2, 5)
    expect(center.y).toBeCloseTo(first.pitch.y + first.pitch.height / 2, 5)

    const tall = buildComparisonLayout({ aspect: 2 })
    const futsalPitch = tall.panels[0].pitch
    expect(futsalPitch.width / futsalPitch.height).toBeCloseTo(2, 2)
    expect(futsalPitch.height).toBeLessThanOrEqual(tall.panels[0].pitchArea.height)
  })
})

describe('player card model', () => {
  it('lists only resolvable assigned players and defaults to the selected slot or first', () => {
    const { workspace, squads } = setup()
    const candidates = listPlayerCardCandidates(workspace, squads)
    expect(candidates).toHaveLength(22)
    expect(candidates[0]!.playerName).toBe('home player 0')
    expect(candidates[0]!.isGoalkeeper).toBe(true)
    expect(candidates[0]!.key).toBe(`home:${workspace.home.lineup[0]!.id}`)
    const selected = workspace.away.lineup[3]!
    expect(selectInitialPlayerCardKey(candidates, { side: 'away', slotId: selected.id }))
      .toBe(`away:${selected.id}`)
    expect(selectInitialPlayerCardKey(candidates, { side: 'home', slotId: 'missing' }))
      .toBe(candidates[0]!.key)
    expect(selectInitialPlayerCardKey(candidates, null)).toBe(candidates[0]!.key)
    expect(resolvePlayerCardCandidate(candidates, 'missing')).toBe(candidates[0])

    workspace.away.lineup[0] = { ...workspace.away.lineup[0]!, playerId: null }
    const filtered = listPlayerCardCandidates(workspace, squads)
    expect(filtered).toHaveLength(21)
    expect(filtered.some((candidate) => candidate.side === 'away' && candidate.playerName === 'away player 0')).toBe(false)

    const empty = makeWorkspace(squads)
    empty.home.lineup = []
    empty.away.lineup = []
    expect(listPlayerCardCandidates(empty, squads)).toEqual([])
  })

  it('builds a complete vertical card model without recolorng the kit', () => {
    const { workspace, squads } = setup()
    const slot = workspace.home.lineup[1]!
    slot.instruction = { duty: 'support', tags: ['stay-wide', 'overlap'], note: '' }
    squads[0]!.players[1]!.tacticalRole = 'Inverted Full-Back'
    const candidates = listPlayerCardCandidates(workspace, squads)
    const candidate = candidates.find((entry) => entry.slotId === slot.id)!
    expect(defaultPlayerCardNote(candidate, 'en')).toBe('Stay wide · Overlap')
    expect(defaultPlayerCardNote(candidate, 'ar')).toBe('ابقَ واسعاً · تجاوز من الخارج')
    const model = buildPlayerCardModel({
      workspace,
      squads,
      candidateKey: candidate.key,
      language: 'en',
      brandKit: VALID_BRAND,
      date: new Date('2026-12-18T00:00:00Z'),
    })!
    expect(PLAYER_CARD_WIDTH).toBe(1080)
    expect(PLAYER_CARD_HEIGHT).toBe(1920)
    expect(model.playerName).toBe('home player 1')
    expect(model.shirtNumberText).toBe('2')
    expect(model.roleLabel).toBe('Inverted Full-Back')
    expect(model.positionLabel).toBe('Left Back')
    expect(model.metaLine).toBe('home test squad · Left Back')
    expect(model.note).toBe('Stay wide · Overlap')
    expect(model.pattern).toBe('solid')
    expect(model.patternLabel).toBe('Solid')
    expect(model.colors.primary).toBe(workspace.home.colors.primary)
    expect(model.branding.teamName).toBe('Al Noor')
    expect(model.branding.primaryColor).toBe('#123456')
    expect(model.kicker).toBe('PLAYER CARD')
    expect(model.noteHeading).toBe('COACHING NOTE')
    expect(model.captainLabel).toBe('CAPTAIN')
    expect(model.footer).toBe('Al Noor · Player Card')

    const noNote = buildPlayerCardModel({ workspace, squads, candidateKey: candidate.key, note: '', language: 'en' })!
    expect(noNote.note).toBeNull()
    const custom = buildPlayerCardModel({ workspace, squads, candidateKey: candidate.key, note: '  Hit the far post.  ', language: 'en' })!
    expect(custom.note).toBe('Hit the far post.')
    const arabic = buildPlayerCardModel({ workspace, squads, candidateKey: candidate.key, language: 'ar' })!
    expect(arabic.kicker).toBe('بطاقة لاعب')
    expect(arabic.noteHeading).toBe('ملاحظة تدريبية')
    expect(arabic.positionLabel).toBe('ظهير أيسر')
    expect(arabic.note).toBe('ابقَ واسعاً · تجاوز من الخارج')

    workspace.home.colors = { ...workspace.home.colors, pattern: 'vertical-stripes' }
    const patterned = buildPlayerCardModel({ workspace, squads, candidateKey: candidate.key, language: 'en' })!
    expect(patterned.pattern).toBe('vertical-stripes')
    expect(patterned.patternLabel.toLowerCase()).toBe('vertical stripes')
  })

  it('returns null when there is no resolvable assigned player', () => {
    const { workspace, squads } = setup()
    workspace.home.lineup = []
    workspace.away.lineup = []
    expect(buildPlayerCardModel({ workspace, squads, language: 'en' })).toBeNull()
  })
})

describe('WhatsApp brief', () => {
  it('includes formation, lineup, instructions, notes, analysis and a safe share URL', () => {
    const { workspace, squads } = setup()
    workspace.home.lineup[1]!.instruction = {
      duty: 'attack',
      tags: ['overlap'],
      note: 'Attack the left channel.',
    }
    const brief = buildMatchDayBrief({
      workspace,
      squads,
      language: 'en',
      sessionName: 'Derby Plan',
      title: 'Derby Plan',
      notes: 'Keep the first pass clean.',
      analysisSummary: 'The left half-space is open.',
    })
    expect(brief.isEmpty).toBe(false)
    expect(brief.playerCount).toBe(22)
    expect(brief.title).toBe('Derby Plan')
    expect(brief.text).toContain('*Derby Plan*')
    expect(brief.text).toContain('_Match Day Brief · 11-a-side_')
    expect(brief.text).toContain('*Home · home test squad* — 4-3-3')
    expect(brief.text).toContain('- #1 home player 0 (GK)')
    expect(brief.text).toContain('- #2 home player 1 (LB): Attack · Overlap — Attack the left channel.')
    expect(brief.text).toContain('*Key notes*\nKeep the first pass clean.')
    expect(brief.text).toContain('*Analysis summary*\nThe left half-space is open.')
    expect(brief.text).toContain('_Generated in Tactical Genius_')
    expect(brief.text).not.toContain('- #1 home player 0 (GK): Support')
    expect(brief.shareUrl).toBe(`https://wa.me/?text=${encodeURIComponent(brief.text)}`)
    expect(brief.characterCount).toBe(Array.from(brief.text).length)
    expect(whatsappShareUrl('a b')).toBe('https://wa.me/?text=a%20b')
  })

  it('omits optional sections and localizes Arabic output', () => {
    const { workspace, squads } = setup()
    const english = buildMatchDayBrief({ workspace, squads, language: 'en', sessionName: 'Plan' })
    expect(english.text).not.toContain('*Analysis summary*')
    expect(english.text).not.toContain('*Key notes*')
    const arabic = buildMatchDayBrief({
      workspace,
      squads,
      language: 'ar',
      sessionName: '',
      notes: 'اضغط عالياً',
    })
    expect(arabic.text).toContain('_ملخص يوم المباراة · أحد عشر لاعباً_')
    expect(arabic.text).toContain('*الملاحظات الرئيسية*')
    expect(arabic.text).toContain('صاحب الأرض')
    expect(arabic.text).toContain('- #1 home player 0 (GK)')
    expect(arabic.shareUrl).toContain('https://wa.me/?text=')
  })

  it('returns an empty, non-shareable brief for a genuinely empty workspace', () => {
    const empty = createEmptyWorkspace('11-a-side')
    const brief = buildMatchDayBrief({ workspace: empty, squads: [], language: 'en', sessionName: 'Studio session' })
    expect(brief.isEmpty).toBe(true)
    expect(brief.text).toBe('')
    expect(brief.characterCount).toBe(0)
    expect(brief.shareUrl).toBe('https://wa.me/?text=')

    const formationOnly = { ...empty, home: { ...empty.home, formationName: '4-3-3' } }
    expect(buildMatchDayBrief({ workspace: formationOnly, squads: [], language: 'en', sessionName: '' }).isEmpty)
      .toBe(false)
    expect(buildMatchDayBrief({ workspace: formationOnly, squads: [], language: 'en', sessionName: '' }).text)
      .toContain('*Home* — 4-3-3')
  })
})

describe('dependency-free PDF bytes', () => {
  it('wraps a JPEG in a valid single-page PDF object structure', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const bytes = buildSinglePageImagePdfBytes({
      jpeg,
      pixelWidth: 2480,
      pixelHeight: 3508,
    })
    const text = new TextDecoder().decode(bytes)
    expect(text.startsWith('%PDF-1.4\n')).toBe(true)
    expect(text).toContain('/Type /Catalog')
    expect(text).toContain('/Count 1')
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]')
    expect(text).toContain('/Type /XObject /Subtype /Image /Width 2480 /Height 3508')
    expect(text).toContain('/Filter /DCTDecode /Length 4')
    expect(text).toContain('startxref')
    expect(text.endsWith('%%EOF\n')).toBe(true)
    expect(() => buildSinglePageImagePdfBytes({ jpeg: new Uint8Array(), pixelWidth: 1, pixelHeight: 1 }))
      .toThrow()
    expect(Array.from(dataUrlToBytes('data:image/jpeg;base64,AQID'))).toEqual([1, 2, 3])
    expect(() => dataUrlToBytes('AQID')).toThrow()
  })
})

describe('test fixture sanity', () => {
  it('exposes the helper name expected by this suite', () => {
    expect(initialsOf('Tactical Genius')).toBe('TG')
  })
})
