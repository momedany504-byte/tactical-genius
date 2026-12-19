import { vi } from 'vitest'

export interface MemoryStorage {
  storage: Storage
  data: Map<string, string>
}

export function createMemoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const data = new Map<string, string>(Object.entries(initial))
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, String(value)) },
    removeItem: (key: string) => { data.delete(key) },
    clear: () => { data.clear() },
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size },
  } as Storage
  return { storage, data }
}

export function installBrowserStubs(storage: Storage, online = true): void {
  vi.stubGlobal('window', {
    localStorage: storage,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  })
  vi.stubGlobal('navigator', {
    onLine: online,
    locks: { request: async (_name: string, action: () => Promise<void>) => action() },
  })
}
