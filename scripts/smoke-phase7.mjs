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
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    const check = (value, message) => { checks += 1; if (!value) throw new Error(message) }
    const goto = async (path) => page.goto(new URL(path, base).href, { waitUntil: 'networkidle' })
    try {
      await goto('/analyst')
      check(await page.getByRole('heading', { name: 'Tactical Analyst' }).count() === 1, 'analyst route is live')
      check(await page.getByRole('button', { name: 'Analyse my setup' }).isDisabled(), 'analysis is disabled without real assigned players')
      check((await page.locator('[data-analysis-result]').count()) === 0, 'no canned findings are rendered')

      await goto('/squads')
      await page.locator('[data-new-squad]').click()
      await page.locator('[data-field="squad-name"]').fill('Analyst Home')
      await page.locator('[data-field="squad-short-name"]').fill('ANH')
      await page.locator('[data-field="squad-scope"] select').selectOption('all')
      await page.locator('[data-save-squad]').click(); await page.locator('[data-project-status="saved"]').waitFor()
      await page.locator('[data-add-player]').click()
      await page.locator('[data-field="player-name"]').fill('Evidence Keeper')
      await page.locator('[data-field="shirt-number"]').fill('1')
      await page.locator('[data-field="main-position"] select').selectOption('GK')
      await page.locator('[data-save-player]').click(); await page.locator('[data-project-status="saved"]').waitFor()
      const squadId = await page.locator('[data-squad-detail]').getAttribute('data-squad-detail')
      await goto('/studio')
      await page.locator('[data-studio-viewport] canvas').waitFor()
      await page.locator('[data-side-option="home"]').click()
      await page.locator('[data-squad-select] select').selectOption(squadId)
      await page.locator('[data-project-status="saved"]').waitFor()
      await goto('/analyst')
      await page.locator('[data-analysis-result]').waitFor({ state: 'detached' })
      check(await page.getByRole('button', { name: 'Analyse my setup' }).isEnabled(), 'assigned workspace enables analysis')

      let requestPayload
      await page.route('**/api/analyze', async (route) => {
        requestPayload = route.request().postDataJSON()
        const firstFact = requestPayload.facts[0]
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          schemaVersion: 1, analysisId: `ana_${viewport.name}`, createdAt: new Date().toISOString(), provider: { model: 'browser-test-model', version: 'mock-1' }, disclaimer: 'Mocked server response for browser verification.', facts: requestPayload.facts, findings: [{ id: 'finding-1', category: 'positioning', severity: 'info', title: 'Review the supplied shape', explanation: 'This finding cites a fact supplied by the active workspace.', recommendation: 'Review the referenced setup with the coaching staff.', evidence: [{ kind: 'fact', id: firstFact.id, label: firstFact.label }], assumptions: ['Browser test provider response.'] }],
        }) })
      })
      await page.getByRole('button', { name: 'Analyse my setup' }).click()
      await page.locator('[data-analysis-result]').waitFor()
      check(requestPayload?.schemaVersion === 1 && requestPayload?.workspace && Array.isArray(requestPayload?.facts), 'request contains versioned workspace and grounded facts')
      check((await page.locator('[data-analysis-result]').innerText()).includes('Review the supplied shape'), 'validated evidence-linked finding renders')
      check((await page.locator('[data-analysis-result]').innerText()).includes('Suggested adjustment:'), 'guidance renders with the validated finding')
      await page.screenshot({ path: join(output, `phase7-analyst-${viewport.name}.png`), fullPage: true })
      check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow')
      check(errors.length === 0, `console errors: ${errors.join(' | ')}`)
      console.log(`✓ ${viewport.name}: grounded facts, no-canned-data state, mocked server response and validated finding`)
    } catch (error) {
      failed = true
      console.error(`✗ ${viewport.name}: ${error.stack ?? error}`)
      await page.screenshot({ path: join(output, `phase7-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log(`${checks} Phase 7 browser checks across ${viewports.length} viewports`)
if (failed) process.exitCode = 1
