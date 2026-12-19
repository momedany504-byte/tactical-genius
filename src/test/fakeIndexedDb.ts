interface StoreData {
  keyPath: string | null
  rows: Map<unknown, unknown>
}
interface DatabaseData {
  version: number
  stores: Map<string, StoreData>
}
type Handler = ((event?: unknown) => void) | null | undefined

function fire(handler: Handler, event?: unknown): void {
  if (typeof handler === 'function') handler(event)
}
function clone<T>(value: T): T {
  return structuredClone(value)
}
function cloneRows(rows: Map<unknown, unknown>): Map<unknown, unknown> {
  return new Map([...rows.entries()].map(([key, value]) => [key, clone(value)]))
}

class FakeRequest {
  result: unknown = undefined
  error: unknown = null
  onsuccess: Handler = null
  onerror: Handler = null
  onblocked: Handler = null
  onupgradeneeded: Handler = null
}

class FakeTransaction {
  oncomplete: Handler = null
  onabort: Handler = null
  onerror: Handler = null
  error: unknown = null
  private readonly data: DatabaseData
  private readonly allowed: Set<string>
  private readonly snapshot = new Map<string, Map<unknown, unknown>>()
  private finished = false
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(data: DatabaseData, names: string[]) {
    this.data = data
    this.allowed = new Set(names)
    for (const name of names) {
      const store = data.stores.get(name)
      if (!store) throw new Error(`Object store "${name}" is missing.`)
      this.snapshot.set(name, cloneRows(store.rows))
    }
    this.timer = setTimeout(() => {
      if (this.finished) return
      this.finished = true
      this.timer = null
      fire(this.oncomplete, { target: this })
    }, 0)
  }

  objectStore(name: string) {
    if (!this.allowed.has(name)) throw new Error(`Object store "${name}" is not part of this transaction.`)
    const store = this.data.stores.get(name)
    if (!store) throw new Error(`Object store "${name}" is missing.`)
    return new FakeObjectStore(store, this.finished ? null : this)
  }

  abort(): void {
    if (this.finished) return
    this.finished = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    for (const [name, rows] of this.snapshot) {
      const store = this.data.stores.get(name)
      if (store) store.rows = rows
    }
    fire(this.onabort, { target: this })
  }
}

class FakeObjectStore {
  private readonly store: StoreData
  private readonly transaction: FakeTransaction | null

  constructor(store: StoreData, transaction: FakeTransaction | null) {
    this.store = store
    this.transaction = transaction
  }

  private deliver<T>(result: T): FakeRequest {
    const request = new FakeRequest()
    request.result = result
    queueMicrotask(() => {
      if (this.transaction && !this.transaction.oncomplete) {
        // The transaction still owns the request; resolve after handlers are attached.
      }
      fire(request.onsuccess, { target: request })
    })
    return request
  }

  private keyFor(value: unknown, explicitKey?: unknown): unknown {
    if (explicitKey !== undefined) return explicitKey
    if (!this.store.keyPath || !value || typeof value !== 'object') throw new Error('A key is required for this object store.')
    return (value as Record<string, unknown>)[this.store.keyPath]
  }

  get(key: unknown): FakeRequest {
    return this.deliver(this.store.rows.has(key) ? clone(this.store.rows.get(key)) : undefined)
  }

  getAll(): FakeRequest {
    return this.deliver([...this.store.rows.values()].map((value) => clone(value)))
  }

  count(): FakeRequest {
    return this.deliver(this.store.rows.size)
  }

  put(value: unknown, explicitKey?: unknown): FakeRequest {
    const key = this.keyFor(value, explicitKey)
    this.store.rows.set(key, clone(value))
    return this.deliver(key)
  }

  add(value: unknown, explicitKey?: unknown): FakeRequest {
    const key = this.keyFor(value, explicitKey)
    if (this.store.rows.has(key)) throw new Error('ConstraintError: key already exists.')
    this.store.rows.set(key, clone(value))
    return this.deliver(key)
  }

  delete(key: unknown): FakeRequest {
    this.store.rows.delete(key)
    return this.deliver(undefined)
  }

  clear(): FakeRequest {
    this.store.rows.clear()
    return this.deliver(undefined)
  }
}

class FakeDatabase {
  readonly name: string
  readonly version: number
  private readonly data: DatabaseData
  onversionchange: Handler = null
  readonly objectStoreNames: { contains: (name: string) => boolean; readonly length: number }

  constructor(name: string, data: DatabaseData) {
    this.name = name
    this.data = data
    this.version = data.version
    this.objectStoreNames = {
      contains: (storeName: string) => data.stores.has(storeName),
      get length() { return data.stores.size },
    }
  }

  createObjectStore(name: string, options?: { keyPath?: string | string[] | null }) {
    if (this.data.stores.has(name)) throw new Error(`Object store "${name}" already exists.`)
    const keyPath = typeof options?.keyPath === 'string' ? options.keyPath : null
    const store: StoreData = { keyPath, rows: new Map() }
    this.data.stores.set(name, store)
    return new FakeObjectStore(store, null)
  }

  transaction(storeNames: string | string[], _mode?: string): FakeTransaction {
    const names = Array.isArray(storeNames) ? storeNames : [storeNames]
    return new FakeTransaction(this.data, names)
  }

  close(): void {
    // No shared connection state is held by the fake; closing is a no-op.
  }
}

export interface FakeIndexedDb {
  factory: {
    open: (name: string, version?: number) => FakeRequest
    databases: () => Promise<Array<{ name: string; version: number }>>
    deleteDatabase: (name: string) => FakeRequest
  }
  seed: (name: string, stores: Record<string, { keyPath?: string; entries: Array<[unknown, unknown]> }>) => void
  dump: (name: string, storeName: string) => unknown[]
  hasDatabase: (name: string) => boolean
}

export function createFakeIndexedDb(): FakeIndexedDb {
  const databases = new Map<string, DatabaseData>()
  const ensure = (name: string): DatabaseData => {
    let data = databases.get(name)
    if (!data) { data = { version: 1, stores: new Map() }; databases.set(name, data) }
    return data
  }
  const factory: FakeIndexedDb['factory'] = {
    open: (name: string, version?: number) => {
      const request = new FakeRequest()
      queueMicrotask(() => {
        const requested = typeof version === 'number' ? version : 1
        let data = databases.get(name)
        const isNew = !data
        if (!data) { data = { version: requested, stores: new Map() }; databases.set(name, data) }
        if (requested < data.version) {
          request.error = new Error('VersionError')
          fire(request.onerror, { target: request })
          return
        }
        const needsUpgrade = isNew || requested > data.version
        if (needsUpgrade) data.version = Math.max(data.version, requested)
        const database = new FakeDatabase(name, data)
        request.result = database
        try {
          if (needsUpgrade) fire(request.onupgradeneeded, { target: request, oldVersion: isNew ? 0 : data.version, newVersion: data.version })
          fire(request.onsuccess, { target: request })
        } catch (error) {
          request.error = error
          fire(request.onerror, { target: request })
        }
      })
      return request
    },
    databases: () => Promise.resolve([...databases.entries()].map(([name, data]) => ({ name, version: data.version }))),
    deleteDatabase: (name: string) => {
      const request = new FakeRequest()
      queueMicrotask(() => {
        databases.delete(name)
        fire(request.onsuccess, { target: request })
      })
      return request
    },
  }
  return {
    factory,
    seed: (name, stores) => {
      const data = ensure(name)
      for (const [storeName, definition] of Object.entries(stores)) {
        const store: StoreData = { keyPath: definition.keyPath ?? null, rows: new Map(definition.entries) }
        data.stores.set(storeName, store)
      }
    },
    dump: (name, storeName) => {
      const store = databases.get(name)?.stores.get(storeName)
      return store ? [...store.rows.values()].map((value) => clone(value)) : []
    },
    hasDatabase: (name) => databases.has(name),
  }
}
