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
    const context = await browser.newContext({ viewport, acceptDownloads: true })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    const check = (value, message) => { checks += 1; if (!value) throw new Error(message) }
    const goto = async (path) => page.goto(new URL(path, base).href, { waitUntil: 'networkidle' })
    try {
      await goto('/performance-analysis')
      check(await page.getByRole('heading', { name: 'Performance Analysis' }).count() === 1, 'performance-analysis alias is live')
      check(await page.getByRole('heading', { name: 'Performance summaries need saved source data' }).count() === 1, 'empty state explains missing run data')
      check(await page.getByRole('link', { name: 'Open Match Simulator' }).count() > 0, 'empty state links to simulator')
      check(await page.getByRole('link', { name: 'Open Tactical Studio' }).count() > 0, 'empty state links to Studio')

      await goto('/squads')
      const createSquad = async (name, shortName, player) => {
        await page.locator('[data-new-squad]').click()
        await page.locator('[data-field="squad-name"]').fill(name)
        await page.locator('[data-field="squad-short-name"]').fill(shortName)
        await page.locator('[data-field="squad-scope"] select').selectOption('all')
        await page.locator('[data-save-squad]').click()
        await page.locator('[data-project-status="saved"]').waitFor()
        await page.locator('[data-add-player]').click()
        await page.locator('[data-field="player-name"]').fill(player)
        await page.locator('[data-field="shirt-number"]').fill('8')
        await page.locator('[data-field="main-position"] select').selectOption('CM')
        await page.locator('[data-save-player]').click()
        await page.locator('[data-project-status="saved"]').waitFor()
        return page.locator('[data-squad-detail]').getAttribute('data-squad-detail')
      }
      const homeId = await createSquad('Performance Home', 'PFH', 'Passing Player')
      const awayId = await createSquad('Performance Away', 'PFA', 'Zone Player')
      await goto('/studio')
      await page.locator('[data-studio-viewport] canvas').waitFor()
      await page.locator('[data-side-option="home"]').click()
      await page.locator('[data-squad-select] select').selectOption(homeId)
      await page.locator('[data-project-status="saved"]').waitFor()
      await page.locator('[data-side-option="away"]').click()
      await page.locator('[data-squad-select] select').selectOption(awayId)
      await page.locator('[data-project-status="saved"]').waitFor()
      await goto('/simulator')
      await page.getByLabel('Scenario name', { exact: true }).fill('Performance baseline')
      await page.getByLabel('Simulation duration seconds').fill('5')
      await page.getByLabel('Simulation tick seconds').fill('0.5')
      await page.getByRole('button', { name: 'Run simulation' }).click()
      await page.locator('[data-simulation-results]').waitFor()
      await page.getByLabel('Scenario name', { exact: true }).fill('Performance alternative')
      await page.getByLabel('Simulation seed').fill('2028')
      await page.getByRole('button', { name: 'Run simulation' }).click()
      await page.locator('[data-simulation-scenario]').filter({ hasText: 'Performance alternative' }).waitFor()

      await goto('/performance')
      await page.getByRole('heading', { name: 'Watch, download or delete a saved run' }).waitFor()
      check(await page.locator('[data-performance-run]').count() === 2, 'completed saved runs are listed')
      check(await page.locator('[data-performance-3d-review]').count() === 1, '3D review player renders for the saved runs')
      check(await page.locator('[data-performance-review-run]').count() === 1, 'the first saved run is loaded in the 3D review player')
      check(await page.getByRole('heading', { name: 'Passing, zones and workload' }).count() === 0, 'removed aggregate workload section is no longer rendered')
      check(await page.locator('[data-performance-comparison]').count() === 0, 'removed saved run comparison controls are no longer rendered')
      const baselineId = await page.locator('[data-performance-run]').filter({ hasText: 'Performance baseline' }).getAttribute('data-performance-run')
      await page.getByLabel('Saved simulation for 3D review').selectOption({ label: 'Performance baseline · 11-a-side' })
      await page.locator(`[data-performance-review-run="${baselineId}"]`).waitFor()
      check(await page.locator('[data-performance-review-run]').count() === 1, 'saved run review selection switches the 3D playback')
      const [report] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export coaching report' }).click()])
      check(report.suggestedFilename() === 'tactical-genius-performance-report.html', 'performance report exports from existing download service')
      const alternativeRun = page.locator('[data-performance-run]').filter({ hasText: 'Performance alternative' })
      const alternativeId = await alternativeRun.getAttribute('data-performance-run')
      await page.locator(`[data-delete-performance-run="${alternativeId}"]`).click()
      await page.getByRole('dialog').waitFor()
      check((await page.getByRole('dialog').innerText()).includes('Delete saved run?'), 'delete confirmation dialog explains the deletion')
      await page.locator('[data-confirm-delete-performance-run]').click()
      await page.locator(`[data-performance-run="${alternativeId}"]`).waitFor({ state: 'detached' })
      check(await page.locator('[data-performance-run]').count() === 1, 'confirmed deletion removes the saved run from the list')
      await page.reload({ waitUntil: 'networkidle' })
      await page.getByRole('heading', { name: 'Watch, download or delete a saved run' }).waitFor()
      check(await page.locator('[data-performance-run]').count() === 1, 'deleted saved run stays removed after reload')
      check(await page.getByText('Performance alternative').count() === 0, 'deleted saved run does not reappear')
      const overflow = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, elements: [...document.querySelectorAll('body *')].map((element) => ({ tag: element.tagName, className: typeof element.className === 'string' ? element.className : '', text: element.textContent?.trim().slice(0, 35), right: Math.round(element.getBoundingClientRect().right), width: Math.round(element.getBoundingClientRect().width) })).filter((element) => element.right > window.innerWidth + 1).slice(0, 8) }))
      check(overflow.scrollWidth <= overflow.width + 1, `no horizontal overflow: ${JSON.stringify(overflow)}`)
      await page.screenshot({ path: join(output, `performance-analysis-${viewport.name}.png`), fullPage: true })
      check(errors.length === 0, `console errors: ${errors.join(' | ')}`)
      console.log(`✓ ${viewport.name}: empty state, saved runs, 3D review, deletion and report export`)
    } catch (error) {
      failed = true
      console.error(`✗ ${viewport.name}: ${error.stack ?? error}`)
      await page.screenshot({ path: join(output, `performance-analysis-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log(`${checks} Performance Analysis browser checks across ${viewports.length} viewports`)
if (failed) process.exitCode = 1
