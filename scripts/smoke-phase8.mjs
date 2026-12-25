import { chromium } from 'playwright-core'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const output = join(process.cwd(), 'test-results')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const viewports = [{ name: 'desktop', width: 1440, height: 1000 }, { name: 'laptop', width: 1024, height: 768 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'mobile', width: 390, height: 844 }].filter((v) => !process.env.SMOKE_VIEWPORT || v.name === process.env.SMOKE_VIEWPORT)
let checks = 0
let failed = false
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const errors = []
    const cloudRequests = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('request', (request) => { if (/\/auth\/v1\/|\/rest\/v1\//.test(request.url())) cloudRequests.push(request.url()) })
    const check = (value, message) => { checks += 1; if (!value) throw new Error(message) }
    try {
      await page.goto(new URL('/workspace', base).href, { waitUntil: 'networkidle' })
      check(await page.getByRole('heading', { name: 'Account & workspace' }).count() === 1, 'workspace route is live')
      check((await page.locator('body').innerText()).includes('Cloud sync is not configured. Work stays on this device.'), 'missing environment reports local-only mode')
      check(await page.getByRole('button', { name: 'Download project JSON' }).count() === 0, 'the project JSON backup button is removed')
      check(await page.getByRole('button', { name: 'Import workspace JSON' }).count() === 0, 'the workspace JSON import control is removed')
      check(await page.getByRole('button', { name: 'Review copies' }).count() === 0 && await page.getByRole('button', { name: 'Refresh copy review' }).count() === 0, 'manual copy-review controls are absent')

      await page.locator('summary').filter({ hasText: 'More' }).click()
      const reportDownload = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export coaching report' }).click()
      check((await reportDownload).suggestedFilename() === 'tactical-genius-coaching-report.html', 'coaching report downloads from More')

      await context.setOffline(true)
      await page.evaluate(() => window.dispatchEvent(new Event('offline')))
      check(await page.getByText('Offline', { exact: true }).count() === 1, 'offline state is visible')
      check(cloudRequests.length === 0, 'no cloud request was made in unconfigured mode')
      check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow')
      await page.screenshot({ path: join(output, `phase8-workspace-${viewport.name}.png`), fullPage: true })
      check(errors.length === 0, `console errors: ${errors.join(' | ')}`)
      console.log(`✓ ${viewport.name}: local-only state, report export from More, offline indicator and responsive layout`)
    } catch (error) {
      failed = true
      console.error(`✗ ${viewport.name}: ${error.stack ?? error}`)
      await page.screenshot({ path: join(output, `phase8-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log(`${checks} Phase 8 browser checks across ${viewports.length} viewports`)
if (failed) process.exitCode = 1
