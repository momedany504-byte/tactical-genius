import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const output = join(process.cwd(), 'test-results')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const viewports = [{ name: 'desktop', width: 1440, height: 1000 }, { name: 'laptop', width: 1024, height: 768 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'mobile', width: 390, height: 844 }].filter((v) => !process.env.SMOKE_VIEWPORT || v.name === process.env.SMOKE_VIEWPORT)
if (!viewports.length) throw new Error('Unknown SMOKE_VIEWPORT')
let checks = 0
let failed = false
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    const check = (condition, message) => { checks += 1; if (!condition) throw new Error(message) }
    const waitCount = (count) => page.waitForFunction((n) => document.querySelector('[data-drawing-count]')?.getAttribute('data-drawing-count') === String(n), count)
    const canvas = page.locator('[data-studio-viewport] canvas')
    const camera = () => page.locator('[data-studio-viewport]').getAttribute('data-camera-position')
    const selectTool = async (tool) => { await page.locator(`[data-editor-tool="${tool}"]`).click(); await canvas.scrollIntoViewIfNeeded(); await page.waitForTimeout(250) }
    const point = async (x, y) => { const box = await canvas.boundingBox(); return { x: box.x + box.width * x, y: box.y + box.height * y } }
    const clickPoint = async (x, y) => { const p = await point(x, y); await page.mouse.click(p.x, p.y) }
    const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(250) }
    const nav = async (path) => {
      if (viewport.width < 1024) { await page.getByRole('button', { name: 'Open navigation' }).click(); await page.locator(`#mobile-navigation a[href="${path}"]`).click() }
      else await page.locator(`[data-sidebar] a[href="${path}"]`).click()
      await page.waitForURL(new URL(path, base).href)
    }
    try {
      await page.goto(new URL('/studio', base).href, { waitUntil: 'networkidle' })
      await canvas.waitFor()
      await page.getByRole('group', { name: 'Camera presets' }).getByRole('button', { name: 'Tactical', exact: true }).click()
      await page.waitForTimeout(1000)
      check(await page.locator('[data-editor-tool]').count() === 9, 'nine editing tools')
      for (const [key, tool] of [['v', 'select'], ['p', 'pass'], ['m', 'movement'], ['r', 'run'], ['d', 'defensive-line'], ['z', 'pressing-zone'], ['a', 'tactical-area'], ['f', 'freehand'], ['n', 'note']]) {
        await page.keyboard.press(key)
        check(await page.locator(`[data-editor-tool="${tool}"]`).getAttribute('aria-pressed') === 'true', `${key} selects ${tool}`)
      }
      let count = 0
      for (const tool of ['pass', 'movement', 'defensive-line', 'run', 'pressing-zone', 'tactical-area', 'freehand', 'note']) {
        await selectTool(tool)
        const before = await camera()
        if (['pass', 'movement', 'defensive-line'].includes(tool)) {
          if (tool === 'movement') { await clickPoint(0.38, 0.47); await clickPoint(0.62, 0.53) }
          else await drag(await point(0.38, 0.47), await point(0.62, 0.53))
        } else if (['run', 'pressing-zone', 'tactical-area'].includes(tool)) {
          await clickPoint(0.4, 0.45); await clickPoint(0.6, 0.45); await clickPoint(0.5, 0.57)
          if (tool === 'tactical-area') await clickPoint(0.4, 0.45)
          else if (tool === 'run') { const end = await point(0.5, 0.57); await page.mouse.dblclick(end.x, end.y) }
          else await page.keyboard.press('Enter')
        } else if (tool === 'freehand') await drag(await point(0.4, 0.55), await point(0.6, 0.5))
        else {
          await clickPoint(0.5, 0.5)
          await page.locator('[data-note-text]').fill('Protect the central lane')
          await page.locator('[data-save-note]').click()
        }
        await waitCount(++count)
        const drawing = page.locator(`[data-drawing-kind="${tool}"]`)
        await drawing.waitFor({ state: 'attached' })
        check(await drawing.count() === 1, `${tool} created`)
        if (tool !== 'note') check(Number(await drawing.getAttribute('data-drawing-vertices')) > 0, `${tool} produces render geometry`)
        check(await camera() === before, `${tool} leaves camera stationary`)
      }
      await page.locator('[data-editor-undo]').click(); await waitCount(7)
      await page.locator('[data-editor-redo]').click(); await waitCount(8)
      check(await page.locator('[data-drawing-kind="note"]').innerText() === 'Protect the central lane', 'redo restores text note')
      await selectTool('select'); await clickPoint(0.5, 0.5)
      check(await page.locator('[data-drawing-kind="note"]').getAttribute('data-drawing-selected') === 'true', 'pitch click selects note geometry')
      await selectTool('pass'); await clickPoint(0.4, 0.5); await page.keyboard.press('Escape')
      check(await page.locator('[data-editor-tool="select"]').getAttribute('aria-pressed') === 'true', 'Escape returns to selection')
      await waitCount(8)
      await page.locator('[data-drawing-item]').first().click()
      await page.locator('[data-drawing-color-input]').fill('#FF8833')
      await page.locator('[data-drawing-label-input]').fill('Switch play')
      await page.getByLabel('Dashed line', { exact: true }).check()
      await page.getByLabel('Stroke width', { exact: true }).press('End')
      await page.getByLabel('Drawing opacity', { exact: true }).press('Home')
      for (let i = 0; i < 8; i += 1) await page.getByLabel('Drawing opacity', { exact: true }).press('ArrowRight')
      await page.locator('[data-apply-drawing-style]').click()
      await page.waitForFunction(() => document.querySelector('[data-drawing-kind="pass"]')?.getAttribute('data-drawing-color') === '#FF8833')
      check((await page.locator('[data-drawing-kind="pass"]').innerText()).includes('Switch play'), 'caption applied')
      check(await page.locator('[data-drawing-kind="pass"]').getAttribute('data-drawing-width') === '1.5', 'stroke width applied')
      check(await page.locator('[data-drawing-kind="pass"]').getAttribute('data-drawing-opacity') === '0.5', 'opacity applied')
      check(await page.locator('[data-drawing-kind="pass"]').getAttribute('data-drawing-dashed') === 'true', 'dashed style applied')
      await page.locator('[data-delete-drawing]').click(); await waitCount(7)
      await page.keyboard.press('Control+z'); await waitCount(8)
      await page.locator('[data-clear-drawings]').click()
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click(); await waitCount(8)
      await page.locator('[data-clear-drawings]').click(); await page.locator('[data-confirm-clear-drawings]').click(); await waitCount(0)
      await page.locator('[data-editor-undo]').click(); await waitCount(8)
      for (const format of ['7-a-side', '5-a-side', '11-a-side']) {
        await page.locator(`[data-format-selector] button[data-format="${format}"]`).click()
        await waitCount(format === '11-a-side' ? 8 : 0)
      }
      await page.locator('[data-team-instructions] summary').click()
      await page.getByLabel('Mentality', { exact: true }).selectOption('attacking')
      await page.getByLabel('Team notes', { exact: true }).fill('Press together')
      await page.keyboard.press('p')
      check(await page.locator('[data-editor-tool="select"]').getAttribute('aria-pressed') === 'true', 'shortcuts ignored while typing')
      await page.locator('[data-apply-team-tactics]').click()
      check(JSON.parse(await page.locator('[data-team-tactics]').getAttribute('data-team-tactics')).mentality === 'attacking', 'team instructions applied')
      await page.locator('[data-editor-undo]').click()
      check(JSON.parse(await page.locator('[data-team-tactics]').getAttribute('data-team-tactics')).mentality === 'balanced', 'team instructions undone')
      await canvas.scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(output, `phase4-drawings-${viewport.name}.png`), fullPage: true })
      await nav('/squads')
      await page.locator('[data-new-squad]').click()
      await page.locator('[data-field="squad-name"]').fill('Editor United')
      await page.locator('[data-field="squad-short-name"]').fill('EDU')
      await page.locator('[data-save-squad]').click()
      const squadId = await page.locator('[data-squad-detail]').getAttribute('data-squad-detail')
      await page.locator('[data-add-player]').click()
      await page.locator('[data-field="player-name"]').fill('Editor Keeper')
      await page.locator('[data-field="shirt-number"]').fill('1')
      await page.locator('[data-field="main-position"] select').selectOption('GK')
      await page.locator('[data-save-player]').click()
      await nav('/studio'); await canvas.waitFor()
      await page.locator('[data-squad-select] select').selectOption(squadId)
      await page.locator('[data-lineup-slot][data-slot-label="GK"]').click()
      await page.getByLabel('Player duty', { exact: true }).selectOption('defend')
      await page.getByLabel('Sweeper-keeper', { exact: true }).check()
      await page.getByLabel('Player note', { exact: true }).fill('Cover behind the line')
      await page.locator('[data-apply-player-instructions]').click()
      const instruction = JSON.parse(await page.locator('[data-player-instructions]').getAttribute('data-player-instructions'))
      check(instruction.duty === 'defend' && instruction.tags.includes('sweeper-keeper') && instruction.note === 'Cover behind the line', 'player duty tags and note applied')
      await page.locator('[data-editor-undo]').click()
      await page.locator('[data-lineup-slot][data-slot-label="GK"]').click()
      check(JSON.parse(await page.locator('[data-player-instructions]').getAttribute('data-player-instructions')).duty === 'support', 'player instructions undone')
      await page.getByRole('group', { name: 'Camera presets' }).getByRole('button', { name: 'Tactical', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded(); await page.waitForTimeout(1000)
      const token = page.locator('[data-player-token]').first()
      const position = async () => [await token.getAttribute('data-slot-x'), await token.getAttribute('data-slot-y')].join(',')
      const originalPosition = await position()
      const tokenBox = await token.boundingBox()
      const center = { x: tokenBox.x + tokenBox.width / 2, y: tokenBox.y + tokenBox.height / 2 }
      await drag(center, { x: center.x + 25, y: center.y + 15 })
      const movedPosition = await position()
      check(movedPosition !== originalPosition, 'player drag updates position')
      await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
      check(await position() === originalPosition, 'one undo restores entire player drag')
      await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250)
      check(await position() === movedPosition, 'keyboard redo restores player drag')
      const movedBox = await token.boundingBox()
      await page.mouse.move(movedBox.x + movedBox.width / 2, movedBox.y + movedBox.height / 2)
      await page.mouse.down()
      await page.mouse.move(movedBox.x + movedBox.width / 2 + 25, movedBox.y + movedBox.height / 2 + 15, { steps: 6 })
      await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(250)
      check(await position() === movedPosition, 'Escape rolls back an active player drag')
      const formation = page.locator('[data-formation-select] select')
      const originalFormation = await formation.inputValue()
      await formation.selectOption('builtin-11-4-4-2')
      await page.locator('[data-editor-undo]').click()
      check(await formation.inputValue() === originalFormation, 'formation change can be undone')
      check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow')
      check(errors.length === 0, `console errors: ${errors.join(' | ')}`)
      console.log(`✓ ${viewport.name}: eight drawing kinds, styles, instructions, history, cancellation and formats`)
    } catch (error) {
      failed = true
      console.error(`✗ ${viewport.name}: ${error.stack ?? error}`)
      await page.screenshot({ path: join(output, `phase4-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log(`${checks} Phase 4 checks across ${viewports.length} viewports`)
if (failed) process.exitCode = 1
