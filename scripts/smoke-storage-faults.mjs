import { chromium } from 'playwright-core'

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
let checks = 0
const check = (value, message) => { checks += 1; if (!value) throw new Error(message) }
const url = new URL('/sessions', base).href
try {
  const unavailable = await browser.newContext()
  await unavailable.addInitScript(() => Object.defineProperty(globalThis, 'indexedDB', { value: undefined }))
  const memory = await unavailable.newPage()
  await memory.goto(url, { waitUntil: 'networkidle' })
  await memory.locator('[data-project-status="memory"]').waitFor()
  check((await memory.locator('main').innerText()).includes('IndexedDB is unavailable'), 'missing storage has actionable feedback')
  check(await memory.locator('[data-export-project]').isEnabled(), 'memory fallback permits backup export')
  await unavailable.close()

  const quota = await browser.newContext()
  await quota.addInitScript(() => {
    globalThis.failWrites = true
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (globalThis.failWrites && this.name === 'meta') throw new DOMException('Injected full storage', 'QuotaExceededError')
      return original.apply(this, args)
    }
  })
  const full = await quota.newPage()
  await full.goto(url, { waitUntil: 'networkidle' })
  await full.locator('[data-project-status="error"]').waitFor()
  check((await full.locator('main').innerText()).includes('storage is full'), 'quota error is visible')
  const rowsAfterFailure = await full.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('tactical-genius-projects:guest')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => { const db = open.result; const tx = db.transaction('sessions', 'readonly'); const count = tx.objectStore('sessions').count(); count.onsuccess = () => resolve(count.result); tx.oncomplete = () => db.close() }
  }))
  check(rowsAfterFailure === 0, 'synchronous write failure rolls back previously queued session writes')
  await full.evaluate(() => { globalThis.failWrites = false })
  await full.locator('[data-save-project]').click()
  await full.locator('[data-project-status="saved"]').waitFor()
  check(true, 'manual retry saves after quota failure')
  await quota.close()

  const corrupt = await browser.newContext()
  const broken = await corrupt.newPage()
  await broken.goto(url, { waitUntil: 'networkidle' }); await broken.locator('[data-project-status="saved"]').waitFor()
  await broken.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('tactical-genius-projects:guest')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result; const tx = db.transaction('meta', 'readwrite'); const store = tx.objectStore('meta'); const get = store.get('project')
      get.onsuccess = () => store.put({ ...get.result, schemaVersion: 900 }, 'project')
      tx.oncomplete = () => { db.close(); resolve() }; tx.onerror = () => reject(tx.error)
    }
  }))
  await broken.reload({ waitUntil: 'networkidle' }); await broken.locator('[data-project-status="memory"]').waitFor()
  check(await broken.getByRole('button', { name: 'Download raw backup' }).isVisible(), 'corrupt storage offers raw backup')
  check((await broken.locator('main').innerText()).includes('unsupported version 900'), 'corrupt metadata does not crash the app')
  const rawWait = broken.waitForEvent('download')
  await broken.getByRole('button', { name: 'Download raw backup' }).click()
  const raw = await rawWait
  check(raw.suggestedFilename().includes('raw-backup'), 'raw backup can be downloaded')
  await corrupt.close()

  const shared = await browser.newContext()
  const first = await shared.newPage()
  await first.goto(url, { waitUntil: 'networkidle' }); await first.locator('[data-project-status="saved"]').waitFor()
  const second = await shared.newPage()
  await second.goto(url, { waitUntil: 'networkidle' }); await second.locator('[data-project-status="saved"]').waitFor()
  await first.locator('[data-session-name]').fill('First tab plan'); await first.locator('[data-create-session]').click(); await first.locator('[data-project-status="saved"]').waitFor()
  await second.locator('[data-session-name]').fill('Second tab plan'); await second.locator('[data-create-session]').click(); await second.locator('[data-project-status="error"]').waitFor()
  check((await second.locator('main').innerText()).includes('Another tab saved newer work'), 'stale tab cannot overwrite newer revision')
  check(await second.getByRole('heading', { name: 'Second tab plan · Active', exact: true }).isVisible(), 'conflicted work remains available for export')
  await first.reload({ waitUntil: 'networkidle' }); await first.locator('[data-project-status="saved"]').waitFor()
  check(await first.getByRole('heading', { name: 'First tab plan · Active', exact: true }).isVisible(), 'committed first-tab work remains intact')
  await shared.close()
  console.log(`✓ ${checks} storage failure checks: missing IndexedDB, atomic quota rollback/retry, corrupt data and tab conflicts`)
} finally { await browser.close() }
