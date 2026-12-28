import { describe, expect, it } from 'vitest'
import { createMatchweek } from '@/domain'
import type { ClubBrandKit } from '@/domain'
import { makeProject } from '@/test/fixtures'
import { buildPlayerBriefSharePayload } from '../playerBriefShare'
import { validateSharedBoardPayload } from '../sharePayload'

describe('read-only Player Brief share payload', () => {
  it('reuses the board share contract, branding and sanitization without private squad data', () => {
    const project = makeProject()
    const workspace = project.data.sessions[0]!.workspaces['11-a-side']!
    const squads = structuredClone(project.data.squads)
    squads[0]!.notes = 'private note'
    squads[0]!.players[0]!.photoUrl = 'data:image/jpeg;base64,private'
    squads[0]!.players[0]!.attributes = { pace: 91 }
    const kit: ClubBrandKit = {
      teamName: 'North FC', primaryColor: '#0B2419', secondaryColor: '#E8C468',
      coachName: 'Coach Ada', logoDataUrl: null, logoUrl: null, updatedAt: project.savedAt,
    }
    const matchweek = {
      ...createMatchweek({ opponent: 'South FC', matchDate: '2027-01-09', format: '11-a-side' }, { id: 'mwk_brief', now: project.savedAt }),
      focus: { attack: 'Play wide', defense: 'Stay compact', setPieces: 'Front post run' },
      playerNotes: [{ id: 'nte_gk', playerName: 'Alex', position: 'GK', task: 'Start quickly', starter: true }],
    }
    const payload = validateSharedBoardPayload(buildPlayerBriefSharePayload({
      matchweek, workspace, squads, brandKit: kit, language: 'ar',
    }))
    expect(payload.title).toContain('موجز اللاعبين')
    expect(payload.playerBrief).toMatchObject({
      opponent: 'South FC', matchDate: '2027-01-09', format: '11-a-side',
      branding: { source: 'club', teamName: 'North FC', coachName: 'Coach Ada', primaryColor: '#0B2419' },
    })
    expect(payload.playerBrief?.focus.attack).toEqual(['Play wide'])
    expect(payload.playerBrief?.players[0]).toMatchObject({ playerName: 'Alex', task: 'Start quickly', starter: true })
    expect(JSON.stringify(payload)).not.toContain('private note')
    expect(JSON.stringify(payload)).not.toContain('data:image/jpeg;base64,private')
  })

  it('rejects mismatched formats and malformed brief content at the share boundary', () => {
    const project = makeProject()
    const workspace = project.data.sessions[0]!.workspaces['11-a-side']!
    const matchweek = createMatchweek({ opponent: 'South FC', format: '7-a-side' }, { id: 'mwk_bad', now: project.savedAt })
    expect(() => buildPlayerBriefSharePayload({
      matchweek, workspace, squads: project.data.squads, brandKit: null, language: 'en',
    })).toThrow(/format must match/)

    const valid = buildPlayerBriefSharePayload({
      matchweek: createMatchweek({ opponent: 'South FC', format: '11-a-side' }, { id: 'mwk_ok', now: project.savedAt }),
      workspace, squads: project.data.squads, brandKit: null, language: 'en',
    })
    const malformed = structuredClone(valid)
    malformed.playerBrief!.focus.attack = Array.from({ length: 4 }, () => 'Too many bullets')
    expect(() => validateSharedBoardPayload(malformed)).toThrow(/Invalid shared player brief/)
  })
})
