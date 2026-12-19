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
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    const check = (value, message) => { checks += 1; if (!value) throw new Error(message) }
    const goto = async (path) => page.goto(new URL(path, base).href, { waitUntil: 'networkidle' })
    try {
      await goto('/squads')
      const createSquad = async (name, shortName, player) => {
        await page.locator('[data-new-squad]').click()
        await page.locator('[data-field="squad-name"]').fill(name)
        await page.locator('[data-field="squad-short-name"]').fill(shortName)
        await page.locator('[data-field="squad-scope"] select').selectOption('all')
        await page.locator('[data-save-squad]').click()
        await page.locator('[data-project-status="saved"]').waitFor()
        await page.locator('[data-squad-detail]').waitFor()
        await page.locator('[data-add-player]').click()
        await page.locator('[data-field="player-name"]').fill(player)
        await page.locator('[data-field="shirt-number"]').fill('1')
        await page.locator('[data-field="main-position"] select').selectOption('GK')
        await page.locator('[data-save-player]').click()
        await page.locator('[data-project-status="saved"]').waitFor()
        await page.locator('[data-player-row]').waitFor()
        return page.locator('[data-squad-detail]').getAttribute('data-squad-detail')
      }
      const homeId = await createSquad('Rehearsal Home', 'RHM', 'Home Keeper')
      const awayId = await createSquad('Rehearsal Away', 'RAW', 'Away Keeper')
      check(Boolean(homeId && awayId && homeId !== awayId), 'real home and away player squads created')

      await goto('/studio')
      await page.locator('[data-studio-viewport] canvas').waitFor()
      await page.locator('[data-format-selector] button[data-format="5-a-side"]').click()
      await page.locator('[data-side-option="home"]').click()
      await page.locator('[data-squad-select] select option').filter({ hasText: 'Rehearsal Home' }).waitFor({ state: 'attached' })
      await page.locator('[data-squad-select] select').selectOption(homeId)
      await page.locator('[data-project-status="saved"]').waitFor()
      check(await page.locator('[data-squad-select] select').inputValue() === homeId, 'home squad assigned to the active workspace')
      await page.locator('[data-side-option="away"]').click()
      await page.locator('[data-squad-select] select').selectOption(awayId)
      await page.locator('[data-project-status="saved"]').waitFor()
      check(await page.locator('[data-squad-select] select').inputValue() === awayId, 'away squad assigned to the active workspace')
      await page.goto(new URL('/simulator', base).href, { waitUntil: 'networkidle' })
      await page.locator('[data-studio-viewport] canvas').waitFor()
      check(await page.getByRole('heading', { name: 'Match Simulator' }).count() === 1, 'live simulator route and 3D viewport open')
      check((await page.locator('[data-simulation-scenario]').count()) === 0, 'scenario starts without hidden sample records')
      check((await page.getByText(/Assigned players: 1 home · 1 away/).count()) === 1, 'only real assigned lineup players enter the scenario')

      await page.getByLabel('Scenario name', { exact: true }).fill('Baseline rehearsal')
      await page.getByLabel('Simulation duration seconds').fill('5')
      await page.getByLabel('Simulation tick seconds').fill('0.5')
      await page.getByLabel('Simulation seed').fill('2026')
      await page.getByRole('button', { name: 'Run simulation' }).click()
      await page.locator('[data-simulation-playback]').waitFor()
      await page.locator('[data-simulation-results]').waitFor()
      check(await page.locator('[data-simulation-playback]').innerText().then((text) => text.includes('rules-1')), 'run is labelled with its engine version')
      check(await page.locator('[data-simulation-results]').innerText().then((text) => text.includes('not observed match statistics')), 'metrics clearly identify simulated results')
      check(await page.locator('[data-simulation-scenario]').count() === 1, 'scenario and run are saved locally')
      await page.getByLabel('Simulation timeline').fill('4')
      check(await page.locator('[data-simulation-playback]').innerText().then((text) => text.includes('2.0 s')), 'timeline scrubbing selects a produced frame')
      await page.getByRole('button', { name: 'Play', exact: true }).click()
      await page.waitForTimeout(450)
      await page.getByRole('button', { name: 'Pause', exact: true }).click()
      check(await page.locator('[data-simulation-playback]').count() === 1, 'playback can play and pause')

      const [exported] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export scenario JSON' }).click()])
      const exportPath = join(output, `phase6-scenario-${viewport.name}.json`)
      await exported.saveAs(exportPath)
      check(exported.suggestedFilename().endsWith('.json'), 'scenario JSON export downloads')

      await page.getByLabel('Scenario name', { exact: true }).fill('Alternative rehearsal')
      await page.getByLabel('Simulation seed').fill('2027')
      await page.getByLabel('Ball horizontal position percent').fill('68')
      await page.getByRole('button', { name: 'Run simulation' }).click()
      await page.locator('[data-simulation-scenario]').filter({ hasText: 'Alternative rehearsal' }).waitFor()
      const baselineId = await page.locator('[data-simulation-scenario]').filter({ hasText: 'Baseline rehearsal' }).getAttribute('data-simulation-scenario')
      await page.locator(`[data-simulation-scenario="${baselineId}"] button`).first().click()
      await page.locator('[data-simulation-playback]').waitFor()
      await page.locator('[data-simulation-scenario]').filter({ hasText: 'Alternative rehearsal' }).getByRole('button', { name: 'Compare' }).click()
      await page.locator('[data-simulation-comparison]').waitFor()
      check(await page.locator('[data-simulation-comparison]').innerText().then((text) => text.includes('Alternative rehearsal minus Baseline rehearsal')), 'equal-duration saved scenarios compare with labelled deltas')

      await page.reload({ waitUntil: 'networkidle' })
      await page.locator('[data-simulation-scenario]').first().waitFor()
      check(await page.locator('[data-simulation-scenario]').count() === 2, 'saved scenarios survive reload')
      await page.locator(`[data-simulation-scenario="${baselineId}"] button`).first().click()
      await page.locator('[data-simulation-playback]').waitFor()
      check(await page.locator('[data-simulation-results]').count() === 1, 'saved run reproduces after reload')

      await page.evaluate(() => new Promise((resolve, reject) => {
        const opening = indexedDB.open('tactical-genius-simulations:guest', 1)
        opening.onerror = () => reject(opening.error)
        opening.onsuccess = () => { const tx = opening.result.transaction('scenarios', 'readwrite'); tx.objectStore('scenarios').put({ id: 'raw-invalid', schemaVersion: 99, payload: 'preserve-me' }); tx.oncomplete = () => { opening.result.close(); resolve(true) }; tx.onerror = () => reject(tx.error) }
      }))
      await page.reload({ waitUntil: 'networkidle' })
      await page.getByRole('button', { name: 'Download raw scenario backup' }).waitFor()
      const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download raw scenario backup' }).click()])
      check(backup.suggestedFilename().includes('recovery'), 'unsupported scenario records remain exportable for recovery')

      await page.screenshot({ path: join(output, `phase6-simulator-${viewport.name}.png`), fullPage: true })
      check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow')
      check(errors.length === 0, `console errors: ${errors.join(' | ')}`)
      console.log(`✓ ${viewport.name}: real lineup snapshot, deterministic run, 3D playback, persistence, comparison and recovery`)
    } catch (error) {
      failed = true
      console.error(`✗ ${viewport.name}: ${error.stack ?? error}`)
      await page.screenshot({ path: join(output, `phase6-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log(`${checks} Phase 6 browser checks across ${viewports.length} viewports`)
if (failed) process.exitCode = 1
