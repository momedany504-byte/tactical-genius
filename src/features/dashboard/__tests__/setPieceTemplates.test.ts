import { describe, expect, it } from 'vitest'
import { FIXTURE_DATE } from '@/test/fixtures'
import { validateProject, validateWorkspaceSnapshot } from '@/services/persistence/validation'
import { SET_PIECE_TEMPLATES, boardMatchesFilter, buildSetPieceSession, getSetPieceTemplate } from '../../../store/setPieceTemplates'

describe('Set-Piece Playbook templates and Dashboard filters', () => {
  it('covers 11/7/5 formats with free starters and clearly marked Pro variations (no Academy tier)', () => {
    expect(new Set(SET_PIECE_TEMPLATES.map((template) => template.format))).toEqual(new Set(['11-a-side', '7-a-side', '5-a-side']))
    expect(new Set(SET_PIECE_TEMPLATES.map((template) => template.tier))).toEqual(new Set(['free', 'pro']))
    for (const format of ['11-a-side', '7-a-side', '5-a-side'] as const) {
      expect(SET_PIECE_TEMPLATES.some((template) => template.format === format && template.tier === 'free')).toBe(true)
      expect(SET_PIECE_TEMPLATES.some((template) => template.format === format && template.tier === 'pro')).toBe(true)
      if (format !== '5-a-side') {
        expect(SET_PIECE_TEMPLATES.some((template) => template.format === format && template.setPieceType === 'corner_attack')).toBe(true)
      }
    }
    expect(SET_PIECE_TEMPLATES.some((template) => template.setPieceType === 'kick_in' && template.format === '5-a-side')).toBe(true)
    expect(SET_PIECE_TEMPLATES.some((template) => template.setPieceType === 'kick_off' && template.format === '5-a-side')).toBe(true)
    for (const template of SET_PIECE_TEMPLATES) {
      expect(template.name.en.length).toBeGreaterThan(3)
      expect(template.name.ar).toMatch(/[\u0600-\u06FF]/)
      expect(template.description.ar).toMatch(/[\u0600-\u06FF]/)
      expect(template).not.toHaveProperty('academy')
    }
  })

  it('filters boards by All / Open Play / Set Pieces with undefined treated as open play', () => {
    expect(boardMatchesFilter({}, 'all')).toBe(true)
    expect(boardMatchesFilter({}, 'open_play')).toBe(true)
    expect(boardMatchesFilter({}, 'set_piece')).toBe(false)
    expect(boardMatchesFilter({ boardCategory: 'open_play' }, 'open_play')).toBe(true)
    expect(boardMatchesFilter({ boardCategory: 'set_piece' }, 'set_piece')).toBe(true)
    expect(boardMatchesFilter({ boardCategory: 'set_piece' }, 'open_play')).toBe(false)
  })

  it('builds a valid Studio session straight from a set-piece starter with category/set-piece metadata', () => {
    for (const id of ['corner-attack-11', 'corner-defense-11', 'free-kick-11', 'corner-attack-7', 'kick-in-5', 'kick-off-5']) {
      const template = getSetPieceTemplate(id)!
      expect(template.tier).toBe('free')
      const session = buildSetPieceSession(template, 'en')
      expect(session.name).toBe(template.name.en)
      expect(session.description).toBe(template.description.en)
      expect(session.boardCategory).toBe('set_piece')
      expect(session.setPieceType).toBe(template.setPieceType)
      const workspace = session.workspaces[template.format]!
      expect(workspace.drawings.length).toBeGreaterThan(0)
      expect(workspace.home.lineup).toHaveLength({ '11-a-side': 11, '7-a-side': 7, '5-a-side': 5 }[template.format])
      expect(workspace.home.lineup.every((slot) => slot.playerId === null)).toBe(true)
      expect(() => validateWorkspaceSnapshot(workspace)).not.toThrow()
      expect(() => validateProject({
        schemaVersion: 1, savedAt: FIXTURE_DATE,
        data: { activeSessionId: session.id, sessions: [session], squads: [], formations: [] },
      })).not.toThrow()
    }
  })

  it('localizes template names/descriptions and produces an Arabic board title when requested', () => {
    const template = getSetPieceTemplate('corner-attack-11')!
    const session = buildSetPieceSession(template, 'ar')
    expect(session.name).toBe(template.name.ar)
    expect(session.description).toBe(template.description.ar)
    expect(template.name.ar).not.toBe(template.name.en)
  })
})
