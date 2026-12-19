import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetInvitationLink, readInvitationLink } from '../invitationLink'

describe('workspace invitation acceptance link', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the one-use token in tab storage and removes it from browser history', () => {
    const data = new Map<string, string>()
    const history = { replaceState: vi.fn() }
    vi.stubGlobal('window', {
      location: { pathname: '/workspace', search: '?invitation=11111111-1111-4111-8111-111111111111&invite_token=' + 'a'.repeat(64), hash: '#access_token=session' },
      sessionStorage: { setItem: (key: string, value: string) => data.set(key, value), getItem: (key: string) => data.get(key) ?? null, removeItem: (key: string) => data.delete(key) },
      history,
    })
    expect(readInvitationLink()).toEqual({ id: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64) })
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/workspace?invitation=11111111-1111-4111-8111-111111111111#access_token=session')
    forgetInvitationLink()
    expect(data.size).toBe(0)
  })

  it('rejects malformed or incomplete invite tokens', () => {
    vi.stubGlobal('window', {
      location: { pathname: '/workspace', search: '?invitation=bad&invite_token=short', hash: '' },
      sessionStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }, history: { replaceState: vi.fn() },
    })
    expect(readInvitationLink()).toBeNull()
  })
})
