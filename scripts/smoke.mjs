/**
 * Browser regression test for the Tactical Genius application (Phase 4 build).
 *
 * Prerequisites: a dev or preview server must already be running.
 * Usage: npm run smoke            (defaults to http://127.0.0.1:5173/)
 *        SMOKE_URL=http://127.0.0.1:4173/ npm run smoke
 *
 * Uses the locally installed Chrome/Edge via playwright-core; no browser
 * download is required. Screenshots are written to test-results/ (gitignored).
 *
 * Coverage:
 *  - dashboard render, fonts, skip link, format explorer tabs (mouse + keyboard)
 *  - roadmap statuses/filters, empty filter state, reset
 *  - hero actions, hash navigation, live studio via CTA and direct load
 *  - live 3D studio: WebGL canvas, three distinct formats, format switching
 *    without remounting the canvas, workspace/standard preservation, per-format
 *    camera preset memory, render diagnostics, quality toggle, canvas resize
 *  - camera: Broadcast / Tactical / Low touchline / End-to-end presets,
 *    orbit drag, wheel zoom, right-drag pan, Reset view, custom camera state
 *  - WebGL-disabled fallback (separate context) and synthetic context-loss
 *    overlay + reload recovery
 *  - planned module pages (honest labels, sibling navigation), 404 page
 *  - browser back / forward navigation
 *  - desktop sidebar collapse + reload persistence, mobile drawer (focus, Escape,
 *    backdrop, link navigation)
 *  - build menu, About dialog focus trap, clipboard toast, Escape + focus restore
 *  - no console errors and no horizontal overflow at four viewport widths
 */
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { runPhase3Flows } from './smoke-phase3.mjs'

const BASE_URL = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const ORIGIN = new URL(BASE_URL).origin
const OUTPUT_DIR = join(process.cwd(), 'test-results')
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

const executablePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate))
if (!executablePath) {
  console.error('No local Chrome/Edge binary found. Set CHROME_PATH to run the smoke test.')
  process.exit(1)
}

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
]
const ACTIVE_VIEWPORTS = VIEWPORTS.filter((item) => !process.env.SMOKE_VIEWPORT || item.name === process.env.SMOKE_VIEWPORT)
if (ACTIVE_VIEWPORTS.length === 0) throw new Error('SMOKE_VIEWPORT must be desktop, laptop, tablet or mobile')

const PLANNED_ROUTES = [
  { path: '/simulator', label: 'Match Simulator', phase: 'Phase 6' },
  { path: '/analyst', label: 'AI Tactical Analyst', phase: 'Phase 7' },
  { path: '/performance', label: 'Performance Analysis', phase: 'Phase 7–8' },
  { path: '/workspace', label: 'Coach Workspace', phase: 'Phase 8' },
]

const DASHBOARD_TITLE = 'Tactical Genius — Football Intelligence Platform'
const STUDIO_TITLE = 'Tactical Studio — Tactical Genius'

mkdirSync(OUTPUT_DIR, { recursive: true })
const browser = await chromium.launch({ executablePath, headless: true })
let failed = false
let totalChecks = 0

function urlFor(path) {
  return new URL(path, BASE_URL).toString()
}

async function settle(page, ms = 450) {
  await page.waitForTimeout(ms)
}

async function snapshot(page, name) {
  await settle(page)
   const path = join(OUTPUT_DIR, `phase4-regression-${name}.png`)
  await page.screenshot({ path, fullPage: true })
  return path
}

async function getActive(page) {
  return page.evaluate(() => {
    const element = document.activeElement
    if (!(element instanceof HTMLElement)) return { tag: '', label: '', id: '', text: '' }
    return {
      tag: element.tagName,
      label: element.getAttribute('aria-label') ?? '',
      id: element.id,
      text: (element.textContent ?? '').trim().slice(0, 80),
    }
  })
}

function parsePosition(value) {
  const parts = (value ?? '').split(',').map((part) => Number(part))
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null
  return { x: parts[0], y: parts[1], z: parts[2] }
}

function positionDistance(a, b) {
  if (!a || !b) return Number.POSITIVE_INFINITY
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

async function studioState(page) {
  return page.evaluate(() => {
    const viewport = document.querySelector('[data-studio-viewport]')
    const canvas = viewport?.querySelector('canvas')
    const rect = viewport?.getBoundingClientRect()
    if (!viewport) return null
    return {
      format: viewport.getAttribute('data-format') ?? '',
      cameraState: viewport.getAttribute('data-camera-state') ?? '',
      cameraPreset: viewport.getAttribute('data-camera-preset') ?? '',
      cameraPosition: viewport.getAttribute('data-camera-position') ?? '',
      quality: viewport.getAttribute('data-quality') ?? '',
      webgl: viewport.getAttribute('data-webgl') ?? '',
      rect: rect ? { width: rect.width, height: rect.height } : null,
      canvas: canvas
        ? {
            width: canvas.width,
            height: canvas.height,
            clientWidth: canvas.clientWidth,
            clientHeight: canvas.clientHeight,
            marked: canvas.dataset.smokeMarker === 'kept',
          }
        : null,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
}

async function waitForStudio(page, timeout = 15000) {
  await page.waitForFunction(
    () => {
      const viewport = document.querySelector('[data-studio-viewport]')
      const canvas = viewport?.querySelector('canvas')
      const position = viewport?.getAttribute('data-camera-position') ?? ''
      return Boolean(
        viewport &&
          canvas &&
          viewport.getAttribute('data-webgl') === 'supported' &&
          position.split(',').length === 3,
      )
    },
    null,
    { timeout },
  )
}

async function clickFormat(page, format) {
  await page.locator(`[data-format-selector] button[data-format="${format}"]`).click()
  await page.waitForFunction(
    (expected) =>
      document.querySelector('[data-studio-viewport]')?.getAttribute('data-format') === expected,
    format,
  )
  await settle(page, 750)
}

async function clickPreset(page, label) {
  await page
    .getByRole('group', { name: 'Camera presets' })
    .getByRole('button', { name: label, exact: true })
    .click()
  await settle(page, 950)
}

async function dragOnCanvas(page, from, to, button = 'left') {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button })
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.up({ button })
  await settle(page, 550)
}

/** WebGL-disabled check runs in its own isolated browser context. */
async function runWebGLFallbackCheck(viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  const problems = []
  const check = (condition, message) => {
    totalChecks += 1
    if (!condition) problems.push(message)
  }

  try {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function patched(type, ...rest) {
        if (typeof type === 'string' && type.toLowerCase().includes('webgl')) return null
        return original.call(this, type, ...rest)
      }
    })
    await page.goto(urlFor('/studio'), { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    // IndexedDB hydration and the lazy scene module can outlive network idle.
    // Wait for capability detection, then assert the fallback independently.
    await page.locator('[data-studio-viewport][data-webgl]').waitFor({ timeout: 20000 })
    await settle(page, 600)

    check(
      (await page.title()) === STUDIO_TITLE,
      `fallback studio title mismatch: "${await page.title()}"`,
    )
    const state = await studioState(page)
    check(state !== null && state.webgl === 'unavailable', 'fallback viewport should report WebGL unavailable')
    check(state !== null && state.canvas === null, 'fallback should not mount a WebGL canvas')
    const fallback = page.locator('[data-webgl-fallback]')
    check(await fallback.isVisible(), 'WebGL-disabled browser should show the fallback panel')
    check((await fallback.getAttribute('role')) === 'alert', 'fallback panel should be an alert')
    const fallbackText = await fallback.innerText()
    check(fallbackText.includes('3D viewport unavailable'), 'fallback should explain the viewport is unavailable')
    check(
      fallbackText.includes('WebGL is unavailable or disabled'),
      'fallback should explain the WebGL cause and remedy',
    )
    check(
      (await page.locator('[data-studio-viewport] canvas').count()) === 0,
      'fallback should not leave a canvas in the DOM',
    )

    // Surrounding studio controls must stay usable without WebGL.
    await clickFormat(page, '5-a-side')
    const futsal = await studioState(page)
    check(futsal !== null && futsal.format === '5-a-side', 'format selector should work without WebGL')
    const viewportCard = page.locator('section[aria-labelledby="studio-viewport-heading"]')
    check(
      (await viewportCard.innerText()).includes('40 × 20 m'),
      'futsal dimensions badge should update in fallback mode',
    )
    await page
      .locator('aside[aria-label="Studio inspector"]')
      .getByRole('button', { name: 'Training', exact: true })
      .click()
    await settle(page, 300)
    check(
      (await page.locator('main header').first().innerText()).includes('Training'),
      'pitch standard toggle should work in fallback mode',
    )
    await page
      .getByRole('group', { name: 'Camera presets' })
      .getByRole('button', { name: 'Tactical', exact: true })
      .click()
    await settle(page, 300)
    const presetState = await studioState(page)
    check(
      presetState !== null && presetState.cameraPreset === 'tactical',
      'camera preset controls should update store state in fallback mode',
    )
    check(
      (await page.getByRole('button', { name: 'Reset view' }).isVisible()),
      'reset view control should stay visible in fallback mode',
    )
    check(state !== null && state.overflow <= 1, 'fallback layout should not overflow horizontally')
    const fallbackScreenshot = join(OUTPUT_DIR, `phase3-studio-fallback-${viewport.name}.png`)
    await page.screenshot({ path: fallbackScreenshot, fullPage: true })
    check(errors.length === 0, `fallback context console errors: ${errors.join(' | ')}`)
  } catch (error) {
    problems.push(`WebGL fallback: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
  }

  await context.close()

  if (problems.length > 0) {
    failed = true
    console.error(`✗ ${viewport.name} WebGL fallback — ${problems.length} problem(s):`)
    for (const problem of problems) console.error(`   - ${problem}`)
  } else {
    console.log(`✓ ${viewport.name}: WebGL-disabled fallback and control checks passed`)
  }
}

async function runViewport(viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const consoleErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  const problems = []
  const check = (condition, message) => {
    totalChecks += 1
    if (!condition) problems.push(message)
  }
  const step = async (name, fn) => {
    try {
      await fn()
    } catch (error) {
      problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
      await page.screenshot({ path: join(OUTPUT_DIR, `phase3-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    }
  }
  const isDesktopNav = viewport.width >= 1024
  const screenshots = []
  const inspector = page.locator('aside[aria-label="Studio inspector"]')
  const viewportCard = page.locator('section[aria-labelledby="studio-viewport-heading"]')
  const presetGroup = page.getByRole('group', { name: 'Camera presets' })

  // Focused reruns aid diagnosis; the phase gate always runs the full suite.
  if (process.env.SMOKE_PHASE3_ONLY === '1') {
    await step('Phase 3 workflows', async () => {
      await runPhase3Flows({ page, viewport, check, snapshot, screenshots, urlFor, waitForStudio, clickFormat, clickPreset, studioState, dragOnCanvas, settle })
    })
    check(consoleErrors.length === 0, `console errors: ${consoleErrors.join(' | ')}`)
    await context.close()
    if (problems.length) {
      failed = true
      console.error(`✗ ${viewport.name}: ${problems.join('\n')}`)
    } else console.log(`✓ ${viewport.name}: Phase 3 workflows passed`)
    return
  }

  await step('initial load', async () => {
    const response = await page.goto(BASE_URL, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await settle(page, 900)
    const report = await page.evaluate(() => ({
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
      rootChildren: document.getElementById('root')?.childElementCount ?? 0,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      fonts: document.fonts.status,
      h1Count: document.querySelectorAll('h1').length,
      lang: document.documentElement.lang,
    }))
    check(Boolean(response && response.ok()), `home HTTP status ${response?.status() ?? 'none'}`)
    check(report.rootChildren >= 1, 'React root is empty')
    check(report.title === DASHBOARD_TITLE, `unexpected dashboard title "${report.title}"`)
    check(report.h1Count === 1, `expected one h1, found ${report.h1Count}`)
    check(report.h1.includes('Build the plan.'), `unexpected dashboard h1 "${report.h1}"`)
    check(report.fonts === 'loaded', `fonts not loaded (${report.fonts})`)
    check(report.lang === 'en', `html lang is "${report.lang}"`)
    check(
      report.overflow <= 1,
      `dashboard horizontal overflow ${report.overflow}px (${report.scrollWidth} > ${report.clientWidth})`,
    )
    const hero = page.locator('section[aria-labelledby="dashboard-hero-heading"]')
    check(
      await hero.getByRole('link', { name: /Open Tactical Studio/ }).isVisible(),
      'hero studio link missing',
    )
    check(
      await hero.getByRole('link', { name: /Explore format specs/ }).isVisible(),
      'hero formats link missing',
    )
    check(
      await page.getByRole('heading', { name: 'Your tactical sessions' }).isVisible(),
      'local session library missing',
    )
    check((await page.locator('[data-roadmap-list] > li').count()) === 9, 'roadmap should list nine phases')
    const p0 = page.locator('[data-phase="P0"]')
    const p1 = page.locator('[data-phase="P1"]')
    const p2 = page.locator('[data-phase="P2"]')
    const p3 = page.locator('[data-phase="P3"]')
    check((await p0.textContent()).includes('Complete'), 'P0 should be marked Complete')
    check((await p1.textContent()).includes('Complete'), 'P1 should be marked Complete')
    check((await p2.textContent()).includes('Complete'), 'P2 should be marked Complete')
    check((await p3.textContent()).includes('Complete'), 'P3 should be marked Complete')
    check((await page.locator('[data-phase="P5"]').textContent()).includes('Current build'), 'P5 should be current')
    check((await page.locator('[data-phase="P5"]').textContent()).includes('Live now · Phase 5'), 'P5 should state it is live now')
    const heroText = await hero.innerText()
    check(heroText.includes('Phases 0–5 live'), 'hero should report Phases 0–5 live')
    check(heroText.includes('Next: Phase 6'), 'hero should name the next planned phase')
    screenshots.push(await snapshot(page, `dashboard-${viewport.name}`))
  })

  await step('skip link', async () => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await settle(page, 500)
    await page.keyboard.press('Tab')
    const focused = await getActive(page)
    check(focused.text === 'Skip to main content', `first Tab focused "${focused.text}" instead of skip link`)
    const box = await page.evaluate(() => {
      const element = document.activeElement
      if (!(element instanceof HTMLElement)) return null
      const rect = element.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    })
    check(Boolean(box && box.width > 20 && box.height > 10), 'skip link is not visible when focused')
    await page.keyboard.press('Enter')
    const after = await getActive(page)
    check(after.id === 'main-content', `skip link focused "${after.id || after.tag}" instead of #main-content`)
  })

  await step('format explorer', async () => {
    const tablist = page.getByRole('tablist', { name: 'Choose a match format' })
    const tabs = tablist.getByRole('tab')
    check((await tabs.count()) === 3, 'format explorer should have three tabs')
    const tab11 = tablist.getByRole('tab', { name: '11-a-side' })
    const tab7 = tablist.getByRole('tab', { name: '7-a-side' })
    const tabFutsal = tablist.getByRole('tab', { name: 'Futsal' })
    const panel = (id) => page.locator(`#dashboard-format-tabs-panel-${id}`)
    check((await tab11.getAttribute('aria-selected')) === 'true', '11-a-side tab should be selected by default')
    check((await panel('11-a-side').innerText()).includes('105 × 68 m'), '11-a-side spec should show 105 × 68 m')
    check((await panel('11-a-side').innerText()).includes('IFAB'), '11-a-side spec should cite IFAB')

    await tab7.click()
    check((await tab7.getAttribute('aria-selected')) === 'true', '7-a-side tab did not activate')
    const sevenText = await panel('7-a-side').innerText()
    check(sevenText.includes('54.86 × 36.58 m'), '7-a-side spec should show 54.86 × 36.58 m')
    check(sevenText.includes('Box · 9.14 × 16.46 m'), '7-a-side spec should show its penalty box')
    check((await panel('11-a-side').isVisible()) === false, 'inactive 11-a-side panel should be hidden')

    await tabFutsal.click()
    const futsalText = await panel('5-a-side').innerText()
    check(futsalText.includes('40 × 20 m'), 'futsal spec should show 40 × 20 m')
    check(futsalText.includes('Arcs · r 6 m, join 3.16 m'), 'futsal spec should show penalty arcs')
    check(/substitution zone/i.test(futsalText), 'futsal spec should mention substitution zones')

    await tabFutsal.focus()
    await page.keyboard.press('Home')
    check((await tab11.getAttribute('aria-selected')) === 'true', 'Home key should select the first format tab')
    await page.keyboard.press('ArrowRight')
    check((await tab7.getAttribute('aria-selected')) === 'true', 'ArrowRight should move to the next format tab')
    check((await getActive(page)).text === '7-a-side', 'focus should follow ArrowRight on tabs')
    await page.keyboard.press('End')
    check((await tabFutsal.getAttribute('aria-selected')) === 'true', 'End key should select the last format tab')
    await page.keyboard.press('ArrowLeft')
    check((await tab7.getAttribute('aria-selected')) === 'true', 'ArrowLeft should move to the previous format tab')
    await tab11.click()
  })

  await step('roadmap filters', async () => {
    const list = page.locator('[data-roadmap-list] > li')
    const search = page.getByLabel('Filter phases', { exact: true })
    const status = page.getByLabel('Filter phases by status')
    await search.fill('simulat')
    check((await list.count()) === 1, `query "simulat" should match 1 phase, got ${await list.count()}`)
    check((await list.first().innerText()).includes('Match simulation engine'), 'query should match Phase 6')
    const countText = await page.locator('#roadmap p[aria-live="polite"]').textContent()
    check(
      (countText ?? '').replace(/\s+/g, ' ').trim() === 'Showing 1 of 9 phases',
      `roadmap count should read "Showing 1 of 9 phases" (got "${countText}")`,
    )

    await status.selectOption('complete')
    check(
      await page.getByRole('heading', { name: 'No phases match those filters' }).isVisible(),
      'empty filter state should show',
    )
    await page.getByRole('button', { name: 'Reset filters' }).click()
    check((await list.count()) === 9, 'Reset filters should restore nine phases')
    check((await search.inputValue()) === '', 'Reset filters should clear the query')
    check((await status.inputValue()) === 'all', 'Reset filters should reset status to all')

    await status.selectOption('current')
    check((await list.count()) === 1, 'status filter "current" should match one phase')
    const currentText = await list.first().innerText()
    check(currentText.includes('Data & project management'), 'current filter should return P5')
    check(currentText.includes('Current build'), 'current filter should show the current-build label')

    await status.selectOption('complete')
    check((await list.count()) === 5, 'status filter "complete" should match P0 through P4')

    await status.selectOption('all')
    await search.fill('pitch')
    const pitchCount = await list.count()
    check(pitchCount > 0 && pitchCount < 9, `query "pitch" should narrow the roadmap (got ${pitchCount})`)
    await page.getByRole('button', { name: 'Clear filters' }).click()
    check((await list.count()) === 9, 'Clear filters should restore nine phases')
  })

  await step('hero actions and live studio shell', async () => {
    const hero = page.locator('section[aria-labelledby="dashboard-hero-heading"]')
    await hero.getByRole('link', { name: /Explore format specs/ }).click()
    await settle(page, 800)
    check(page.url().endsWith('/#formats'), `format action should navigate to /#formats, got ${page.url()}`)
    const scrollY = await page.evaluate(() => window.scrollY)
    check(scrollY > 80, `format action should scroll to the formats section (scrollY=${scrollY})`)
    const formatsTop = await page
      .locator('#formats')
      .evaluate((element) => element.getBoundingClientRect().top)
    check(
      formatsTop >= 0 && formatsTop < viewport.height,
      `format section should be in view (top=${Math.round(formatsTop)})`,
    )

    await hero.getByRole('link', { name: /Open Tactical Studio/ }).click()
    await page.getByRole('heading', { level: 1, name: 'Tactical Studio' }).waitFor()
    await waitForStudio(page)
    await settle(page, 900)
    check(new URL(page.url()).pathname === '/studio', `studio link should navigate to /studio, got ${page.url()}`)
    check((await page.title()) === STUDIO_TITLE, `unexpected studio title "${await page.title()}"`)
    const mainText = await page.locator('main').innerText()
    check(!mainText.includes('Planned · Phase 2'), 'live studio should not be labelled as planned')
    check(!mainText.includes('Not built yet'), 'live studio should not show a not-built notice')
    check(
      (await page.locator('[data-webgl-fallback]').count()) === 0,
      'WebGL fallback should not show when WebGL is supported',
    )
    check(
      (await page.locator('[data-sidebar] a[href="/studio"]').getAttribute('aria-current')) === 'page',
      'sidebar should mark Studio as the current page',
    )

    // Header: live badges from real domain data and format selector state.
    const headerText = await page.locator('main header').first().innerText()
    check(headerText.includes('Official'), '11-a-side studio header should show the Official badge')
    check(headerText.includes('Outdoor grass'), '11-a-side studio header should show the outdoor venue')
    const selector = page.locator('[data-format-selector]')
    check((await selector.getByRole('button').count()) === 3, 'format selector should have three buttons')
    check(
      (await selector.locator('[data-format="11-a-side"]').getAttribute('aria-pressed')) === 'true',
      '11-a-side format button should be pressed',
    )
    check(
      (await selector.locator('[data-format="7-a-side"]').getAttribute('aria-pressed')) === 'false',
      '7-a-side format button should not be pressed yet',
    )

    const state = await studioState(page)
    check(state !== null, 'studio viewport element missing')
    if (!state) return
    check(state.format === '11-a-side', `initial studio format should be 11-a-side, got ${state.format}`)
    check(state.cameraPreset === 'broadcast', `initial camera preset should be broadcast, got ${state.cameraPreset}`)
    check(state.cameraState === 'preset', `initial camera state should be preset, got ${state.cameraState}`)
    check(state.webgl === 'supported', `expected supported WebGL, got ${state.webgl}`)
    check(state.quality === 'high', `default quality should be high fidelity, got ${state.quality}`)
    check(parsePosition(state.cameraPosition) !== null, `camera position telemetry missing "${state.cameraPosition}"`)
    check(state.overflow <= 1, `studio horizontal overflow ${state.overflow}px at ${viewport.width}px`)

    // CSS uppercase transforms affect innerText, so compare headings case-insensitively.
    const viewportText = (await viewportCard.innerText()).toLowerCase()
    check(viewportText.includes('live pitch · 11-a-side'), 'viewport heading should name the active format')
    check(viewportText.includes('105 × 68 m'), 'viewport should show the official 11-a-side dimensions')
    check(viewportText.includes('official spec'), 'viewport should show the Official spec badge')
    const presetButtons = presetGroup.getByRole('button')
    check((await presetButtons.count()) === 4, 'camera preset group should have four buttons')
    check(
      (await presetGroup.getByRole('button', { name: 'Broadcast', exact: true }).getAttribute('aria-pressed')) === 'true',
      'Broadcast preset should be active initially',
    )

    const inspectorText = await inspector.innerText()
    check(inspectorText.includes('Validated'), 'inspector should validate the active pitch configuration')
    check(inspectorText.includes('IFAB Laws of the Game, Law 1'), 'inspector should cite the IFAB law reference')
    check(
      inspectorText.toLowerCase().includes('105 × 68 m · 0.12 m lines'),
      'inspector should show real pitch dimensions and line width',
    )
    check(inspectorText.includes('Studio session'), 'inspector should show the session name')
    check(inspectorText.includes('No squad linked to this side yet.'), 'inspector should honestly show the empty lineup')
    check(inspectorText.includes('0 squads · local library'), 'inspector should show the real squad count')
    check(inspectorText.includes('Tactical drawings'), 'inspector should expose drawing controls')
    const createdBadges = page.locator('[aria-label="Created format workspaces"] li')
    check((await createdBadges.count()) === 3, 'created-format list should show all three formats')
    check((await createdBadges.nth(0).innerText()).trim() === '11-a-side', '11-a-side workspace should be created')
    check((await createdBadges.nth(1).innerText()).includes('new'), '7-a-side should be marked as not created yet')
    check((await createdBadges.nth(2).innerText()).includes('new'), 'Futsal should be marked as not created yet')

    // Live renderer diagnostics should populate within a couple of seconds.
    await page.waitForFunction(
      () => {
        const text = document.querySelector('aside[aria-label="Studio inspector"]')?.textContent ?? ''
        return /DRAW CALLS\s*\d+/i.test(text) && /FPS\s*\d+/i.test(text)
      },
      null,
      { timeout: 6000 },
    )
    const diagnostics = await inspector.innerText()
    const drawCalls = Number((diagnostics.match(/DRAW CALLS\s*(\d+)/i) ?? [])[1])
    const triangles = Number(((diagnostics.match(/TRIANGLES\s*([\d,]+)/i) ?? [])[1] ?? '').replace(/,/g, ''))
    check(drawCalls >= 4 && drawCalls <= 40, `merged pitch should use few draw calls (got ${drawCalls})`)
    check(triangles > 400, `pitch should render real triangle geometry (got ${triangles})`)

    screenshots.push(await snapshot(page, `studio-11-a-side-${viewport.name}`))
  })

  await step('camera presets and orbit controls', async () => {
    const state = await studioState(page)
    check(state !== null && state.cameraState === 'preset', 'camera should start in preset state')
    if (!state) return
    const broadcastPosition = parsePosition(state.cameraPosition)
    const positions = { broadcast: state.cameraPosition }

    for (const [preset, label] of [
      ['tactical', 'Tactical'],
      ['touchline', 'Low touchline'],
      ['end-to-end', 'End-to-end'],
    ]) {
      await clickPreset(page, label)
      const next = await studioState(page)
      check(next !== null && next.cameraPreset === preset, `preset "${preset}" should update viewport state`)
      check(next !== null && next.cameraState === 'preset', `preset "${preset}" should keep preset camera state`)
      check(
        (await presetGroup.getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed')) ===
          'true',
        `preset button "${label}" should be pressed`,
      )
      const nextPosition = next ? parsePosition(next.cameraPosition) : null
      check(nextPosition !== null, `preset "${preset}" telemetry position missing`)
      check(
        positionDistance(broadcastPosition, nextPosition) > 5,
        `preset "${preset}" should move the camera to a distinct pose`,
      )
      if (next) positions[preset] = next.cameraPosition
      if (preset === 'tactical' && viewport.name === 'desktop') {
        screenshots.push(await snapshot(page, `studio-preset-tactical-${viewport.name}`))
      }
    }

    await clickPreset(page, 'Broadcast')
    const backToBroadcast = await studioState(page)
    check(
      backToBroadcast !== null &&
        positionDistance(broadcastPosition, parsePosition(backToBroadcast.cameraPosition)) < 0.5,
      'returning to Broadcast should restore the exact preset pose',
    )

    // Orbit, zoom and pan on the actual canvas.
    const canvas = page.locator('[data-studio-viewport] canvas')
    await canvas.scrollIntoViewIfNeeded()
    await settle(page, 300)
    const box = await canvas.boundingBox()
    if (!box) throw new Error('canvas has no bounding box')
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }

    await dragOnCanvas(page, center, { x: center.x + 120, y: center.y - 35 })
    const orbited = await studioState(page)
    check(orbited !== null && orbited.cameraState === 'custom', 'orbit drag should mark the camera as custom')
    check(orbited !== null && orbited.cameraPreset === 'broadcast', 'orbit drag should keep the selected preset label')
    const orbitedPosition = orbited ? parsePosition(orbited.cameraPosition) : null
    check(
      positionDistance(parsePosition(backToBroadcast?.cameraPosition), orbitedPosition) > 2,
      'orbit drag should move the camera',
    )

    await page.mouse.move(center.x, center.y)
    await page.mouse.wheel(0, -600)
    await settle(page, 550)
    const zoomed = await studioState(page)
    const zoomedPosition = zoomed ? parsePosition(zoomed.cameraPosition) : null
    check(
      positionDistance(orbitedPosition, zoomedPosition) > 0.5,
      'wheel should zoom the camera',
    )

    await dragOnCanvas(page, center, { x: center.x + 70, y: center.y + 28 }, 'right')
    const panned = await studioState(page)
    const pannedPosition = panned ? parsePosition(panned.cameraPosition) : null
    check(
      positionDistance(zoomedPosition, pannedPosition) > 0.3,
      'right-drag should pan the camera',
    )
    check(panned !== null && panned.cameraState === 'custom', 'panning should keep custom camera state')

    // Reset view animates back to the selected preset and restores preset state.
    await page.getByRole('button', { name: 'Reset view' }).click()
    await settle(page, 950)
    const reset = await studioState(page)
    check(reset !== null && reset.cameraState === 'preset', 'Reset view should restore preset camera state')
    check(reset !== null && reset.cameraPreset === 'broadcast', 'Reset view should keep the selected preset')
    check(
      reset !== null && positionDistance(broadcastPosition, parsePosition(reset.cameraPosition)) < 0.75,
      `Reset view should refit the Broadcast pose (got ${reset?.cameraPosition})`,
    )
    await canvas.scrollIntoViewIfNeeded()
    if (viewport.name === 'desktop') {
      screenshots.push(await snapshot(page, `studio-after-reset-${viewport.name}`))
    }
  })

  await step('format switching and workspace preservation', async () => {
    await page.evaluate(() => {
      const canvas = document.querySelector('[data-studio-viewport] canvas')
      if (canvas) canvas.dataset.smokeMarker = 'kept'
    })

    // Give 11-a-side a non-default preset so memory can be verified after round-trips.
    await clickPreset(page, 'Tactical')

    // 11-a-side -> Training (validated) and inspect real state changes.
    await inspector.getByRole('button', { name: 'Training', exact: true }).click()
    await settle(page, 600)
    const header = page.locator('main header').first()
    const trainingHeader = await header.innerText()
    check(trainingHeader.includes('Training'), 'header badge should switch to Training')
    const trainingViewport = await viewportCard.innerText()
    check(trainingViewport.includes('Training spec'), 'viewport badge should switch to Training spec')
    check(trainingViewport.includes('105 × 68 m'), 'training pitch should keep reference dimensions')
    const trainingInspector = await inspector.innerText()
    check(
      trainingInspector.includes('Validated training configuration'),
      'inspector should describe the training configuration',
    )
    check(
      (await inspector.getByRole('button', { name: 'Training', exact: true }).getAttribute('aria-pressed')) ===
        'true',
      'Training standard button should be pressed',
    )
    check(
      !(await inspector.innerText()).includes('3D viewport unavailable'),
      'inspector should remain healthy after switching to Training',
    )

    // 11-a-side -> 7-a-side (lazy workspace creation, official by default).
    await clickFormat(page, '7-a-side')
    const seven = await studioState(page)
    check(seven !== null && seven.format === '7-a-side', 'format should switch to 7-a-side')
    check(seven !== null && seven.cameraPreset === 'broadcast', 'new 7-a-side workspace should start on Broadcast')
    check(seven !== null && seven.cameraState === 'preset', 'format switch should report preset camera state')
    check(seven !== null && seven.canvas !== null && seven.canvas.marked, 'format switch must reuse the same canvas')
    const sevenHeader = await header.innerText()
    check(sevenHeader.includes('Official'), '7-a-side header should show Official (new workspace default)')
    check(sevenHeader.includes('Outdoor grass'), '7-a-side header should show outdoor venue')
    const sevenViewport = (await viewportCard.innerText()).toLowerCase()
    check(sevenViewport.includes('live pitch · 7-a-side'), 'viewport heading should name 7-a-side')
    check(sevenViewport.includes('54.86 × 36.58 m'), '7-a-side viewport should show its official dimensions')
    check(sevenViewport.includes('official spec'), '7-a-side viewport should show Official spec')
    const sevenInspector = (await inspector.innerText()).toLowerCase()
    check(sevenInspector.includes('fa mini soccer'), '7-a-side inspector should cite the FA Mini Soccer reference')
    check(
      sevenInspector.includes('54.86 × 36.58 m · 0.1 m lines'),
      '7-a-side inspector should show its line width',
    )
    const createdAfter7 = page.locator('[aria-label="Created format workspaces"] li')
    check((await createdAfter7.nth(1).innerText()).trim() === '7-a-side', '7-a-side workspace should now be marked created')
    check((await createdAfter7.nth(2).innerText()).includes('new'), 'Futsal should still be uncreated after visiting 7-a-side')
    check(
      (await page.locator('[data-format-selector] button[data-format="7-a-side"]').getAttribute('aria-pressed')) ===
        'true',
      '7-a-side format button should be pressed',
    )

    await clickPreset(page, 'End-to-end')

    // 7-a-side -> Futsal (indoor court environment, no flags, still generic config-driven state).
    await clickFormat(page, '5-a-side')
    const futsal = await studioState(page)
    check(futsal !== null && futsal.format === '5-a-side', 'format should switch to 5-a-side')
    check(futsal !== null && futsal.cameraPreset === 'broadcast', 'new futsal workspace should start on Broadcast')
    check(futsal !== null && futsal.canvas !== null && futsal.canvas.marked, 'futsal switch must reuse the same canvas')
    const futsalHeader = await header.innerText()
    check(futsalHeader.includes('Official'), 'futsal header should show Official')
    check(futsalHeader.includes('Indoor court'), 'futsal header should show the indoor venue')
    const futsalViewport = (await viewportCard.innerText()).toLowerCase()
    check(futsalViewport.includes('live pitch · futsal (5-a-side)'), 'viewport heading should name Futsal')
    check(futsalViewport.includes('40 × 20 m'), 'futsal viewport should show 40 × 20 m')
    check(futsalViewport.includes('official spec'), 'futsal viewport should show Official spec')
    const futsalInspector = (await inspector.innerText()).toLowerCase()
    check(
      futsalInspector.includes('fifa futsal laws of the game, law 1'),
      'futsal inspector should cite the FIFA futsal laws',
    )
    check(futsalInspector.includes('40 × 20 m · 0.08 m lines'), 'futsal inspector should show its line width')
    const createdAfterFutsal = page.locator('[aria-label="Created format workspaces"] li')
    let anyNew = false
    for (let index = 0; index < 3; index += 1) {
      if ((await createdAfterFutsal.nth(index).innerText()).includes('new')) anyNew = true
    }
    check(!anyNew, 'all three format workspaces should be created after visiting Futsal')
    screenshots.push(await snapshot(page, `studio-5-a-side-${viewport.name}`))

    // Futsal -> 11-a-side: Training standard and Tactical preset must be remembered.
    await clickFormat(page, '11-a-side')
    const back11 = await studioState(page)
    check(back11 !== null && back11.cameraPreset === 'tactical', '11-a-side should remember its Tactical preset')
    check(back11 !== null && back11.cameraState === 'preset', 'remembered preset should report preset state')
    check(back11 !== null && back11.canvas !== null && back11.canvas.marked, 'switching back must reuse the same canvas')
    const back11Header = await header.innerText()
    check(back11Header.includes('Training'), '11-a-side workspace should remember its Training standard')
    const back11Viewport = await viewportCard.innerText()
    check(back11Viewport.includes('Training spec'), '11-a-side viewport should remember Training spec')
    check(
      (await presetGroup.getByRole('button', { name: 'Tactical', exact: true }).getAttribute('aria-pressed')) ===
        'true',
      'Tactical preset button should be pressed after returning to 11-a-side',
    )

    // 11-a-side -> 7-a-side: End-to-end preset remembered, Official default kept.
    await clickFormat(page, '7-a-side')
    const back7 = await studioState(page)
    check(back7 !== null && back7.cameraPreset === 'end-to-end', '7-a-side should remember its End-to-end preset')
    const back7Header = await header.innerText()
    check(back7Header.includes('Official'), '7-a-side workspace should still be Official')
    await clickPreset(page, 'Broadcast')
    screenshots.push(await snapshot(page, `studio-7-a-side-${viewport.name}`))

    // Back to 11-a-side, restore Official and Broadcast for subsequent checks.
    await clickFormat(page, '11-a-side')
    await inspector.getByRole('button', { name: 'Official', exact: true }).click()
    await settle(page, 500)
    const restoredHeader = await header.innerText()
    check(restoredHeader.includes('Official'), '11-a-side standard should switch back to Official')
    check(
      (await viewportCard.innerText()).includes('Official spec'),
      'viewport badge should return to Official spec',
    )
    await clickPreset(page, 'Broadcast')
    const finalState = await studioState(page)
    check(
      finalState !== null && finalState.cameraPreset === 'broadcast' && finalState.cameraState === 'preset',
      'studio should settle back on Broadcast preset',
    )
    check(
      (await inspector.innerText()).includes('Studio session'),
      'squads/session state should survive format round-trips',
    )
  })

  await step('render quality toggle', async () => {
    await inspector.getByRole('button', { name: 'Performance', exact: true }).click()
    await settle(page, 700)
    const performance = await studioState(page)
    check(performance !== null && performance.quality === 'performance', 'quality should switch to performance')
    check(
      performance !== null &&
        performance.canvas !== null &&
        Math.abs(performance.canvas.width - performance.canvas.clientWidth) <= 1 &&
        Math.abs(performance.canvas.height - performance.canvas.clientHeight) <= 1,
      'performance mode should cap the drawing buffer at 1x',
    )
    check(
      (await inspector.innerText()).includes('Shadows off and pixel ratio capped at 1×'),
      'inspector should describe performance quality',
    )
    check(
      (await inspector.getByRole('button', { name: 'Performance', exact: true }).getAttribute('aria-pressed')) ===
        'true',
      'Performance quality button should be pressed',
    )
    check(
      (await page.evaluate(() => window.localStorage.getItem('tg:ui:studio-quality'))) === 'performance',
      'quality preference should be stored locally',
    )

    await inspector.getByRole('button', { name: 'High fidelity', exact: true }).click()
    await settle(page, 700)
    const high = await studioState(page)
    check(high !== null && high.quality === 'high', 'quality should switch back to high fidelity')
    check(
      (await inspector.innerText()).includes('device pixel ratio up to 2×'),
      'inspector should describe high-fidelity quality',
    )
    check(
      (await page.evaluate(() => window.localStorage.getItem('tg:ui:studio-quality'))) === 'high',
      'quality preference should persist the new value',
    )
  })

  await step('viewport resize', async () => {
    const canvas = page.locator('[data-studio-viewport] canvas')
    await canvas.scrollIntoViewIfNeeded()
    const before = await studioState(page)
    check(before !== null && before.canvas !== null, 'canvas state missing before resize')
    if (!before || !before.canvas) return
    const targetWidth = Math.max(360, viewport.width - 160)
    const targetHeight = Math.max(640, viewport.height - 120)
    await page.setViewportSize({ width: targetWidth, height: targetHeight })
    await settle(page, 900)
    const after = await studioState(page)
    check(after !== null && after.canvas !== null, 'canvas state missing after resize')
    if (!after || !after.canvas) return
    check(
      Math.abs(after.rect.width - before.rect.width) > 15,
      `viewport container should resize (${before.rect.width} → ${after.rect.width})`,
    )
    check(
      Math.abs(after.canvas.width - after.canvas.clientWidth) <= 1 &&
        Math.abs(after.canvas.height - after.canvas.clientHeight) <= 1,
      `drawing buffer should match the resized canvas (${after.canvas.width}x${after.canvas.height} vs ${after.canvas.clientWidth}x${after.canvas.clientHeight})`,
    )
    check(after.overflow <= 1, `resized studio overflowed horizontally by ${after.overflow}px`)
    check(after.cameraState === 'preset', 'resize should keep an untouched camera on its preset')
    check(
      positionDistance(parsePosition(before.cameraPosition), parsePosition(after.cameraPosition)) > 0.5,
      'camera should refit to the resized viewport aspect',
    )

    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await settle(page, 900)
    const restored = await studioState(page)
    check(restored !== null && restored.canvas !== null, 'canvas state missing after restoring viewport')
    if (!restored || !restored.canvas) return
    check(
      Math.abs(restored.canvas.clientWidth - before.canvas.clientWidth) <= 1 &&
        Math.abs(restored.canvas.clientHeight - before.canvas.clientHeight) <= 1,
      'canvas should restore to its original CSS size',
    )
    check(
      positionDistance(parsePosition(before.cameraPosition), parsePosition(restored.cameraPosition)) < 0.75,
      'camera should refit back to the original aspect pose',
    )
  })

  await step('studio format reference and deep link', async () => {
    // Leave /studio first so /studio#formats is a genuine fresh document load
    // (navigating from /studio to /studio#formats alone would only scroll).
    await page.goto(urlFor('/'), { waitUntil: 'networkidle' })
    await settle(page, 250)
    await page.goto(urlFor('/studio#formats'), { waitUntil: 'networkidle' })
    await page.getByRole('heading', { level: 1, name: 'Tactical Studio' }).waitFor()
    await waitForStudio(page)
    await settle(page, 900)
    const top = await page.locator('#formats').evaluate((element) => element.getBoundingClientRect().top)
    check(
      top >= 0 && top < viewport.height,
      `#formats deep link should scroll the reference section into view (top=${Math.round(top)})`,
    )
    check(
      await page.getByRole('heading', { name: 'Official dimensions behind every environment' }).isVisible(),
      'studio format reference heading missing',
    )
    const formatsSection = page.locator('#formats')
    const tabs = formatsSection.getByRole('tablist', { name: 'Choose a match format' })
    check((await tabs.getByRole('tab').count()) === 3, 'studio reference explorer should have three tabs')
    await tabs.getByRole('tab', { name: 'Futsal' }).click()
    const panelText = await page.locator('#studio-format-tabs-panel-5-a-side').innerText()
    check(panelText.includes('40 × 20 m'), 'studio reference panel should show futsal dimensions')
    check(panelText.includes('FIFA Futsal Laws of the Game'), 'studio reference panel should cite futsal laws')
    check(
      (await studioState(page))?.format === '11-a-side',
      'reference tabs should not change the active studio format',
    )
    const fresh = await studioState(page)
    check(fresh !== null && fresh.format === '11-a-side', 'fresh studio load should start on 11-a-side')
    check(fresh !== null && fresh.cameraPreset === 'broadcast', 'fresh studio load should default to Broadcast')
    check(fresh !== null && fresh.quality === 'high', 'fresh studio load should keep the stored quality preference')
    check(fresh !== null && fresh.webgl === 'supported', 'fresh studio load should detect WebGL')
    const freshCreated = page.locator('[aria-label="Created format workspaces"] li')
    check(
      (await freshCreated.nth(0).innerText()).trim() === '11-a-side' &&
        (await freshCreated.nth(1).innerText()).trim() === '7-a-side' &&
        (await freshCreated.nth(2).innerText()).trim() === 'Futsal',
      'reloading should preserve all previously created format workspaces',
    )
    const freshInspector = (await inspector.innerText()).toLowerCase()
    check(freshInspector.includes('105 × 68 m · 0.12 m lines'), 'fresh studio load should reset to the official pitch')
    check(!freshInspector.includes('validated training configuration'), 'fresh studio load should not keep training standard')
  })

  await step('context loss recovery', async () => {
    const overlayBefore = await page.locator('[data-context-lost]').count()
    check(overlayBefore === 0, 'context-loss overlay should not show before a loss event')
    await page.evaluate(() => window.scrollTo(0, 0))
    await settle(page, 200)
    await page.evaluate(() => {
      const canvas = document.querySelector('[data-studio-viewport] canvas')
      canvas?.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    })
    const overlay = page.locator('[data-context-lost]')
    await overlay.waitFor({ state: 'visible' })
    const overlayText = await overlay.innerText()
    check(overlayText.includes('Graphics context lost'), 'context-loss overlay should explain the loss')
    check(overlayText.includes('workspace is untouched'), 'context-loss overlay should reassure about workspace state')
    check(
      (await page.locator('[data-studio-viewport] canvas').count()) === 0,
      'context-loss overlay should replace the canvas',
    )
    if (viewport.name === 'desktop') {
      screenshots.push(await snapshot(page, `studio-context-lost-${viewport.name}`))
    }
    await page.getByRole('button', { name: 'Reload 3D view' }).click()
    await page.waitForFunction(
      () => {
        const viewport = document.querySelector('[data-studio-viewport]')
        return Boolean(
          viewport &&
            !document.querySelector('[data-context-lost]') &&
            viewport.querySelector('canvas'),
        )
      },
      null,
      { timeout: 12000 },
    )
    await waitForStudio(page)
    await settle(page, 700)
    const recovered = await studioState(page)
    check(recovered !== null && recovered.format === '11-a-side', 'recovered studio should keep its active format')
    check(recovered !== null && recovered.cameraState === 'preset', 'recovered studio should refit the camera')
    check(recovered !== null && recovered.canvas !== null, 'recovered studio should mount a fresh canvas')
    check(
      (await page.locator('main header').first().innerText()).includes('Official'),
      'recovered studio should keep the pitch-standard state',
    )
  })

  await step('planned module sibling navigation', async () => {
    await page.goto(urlFor('/simulator'), { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await settle(page, 350)
    check(
      (await page.title()) === 'Match Simulator (Planned) — Tactical Genius',
      `simulator title mismatch "${await page.title()}"`,
    )
    await page.getByRole('link', { name: /Next planned module/ }).click()
    await page.getByRole('heading', { level: 1, name: 'AI Tactical Analyst' }).waitFor()
    check(new URL(page.url()).pathname === '/analyst', 'next planned module link should open /analyst')
    check(
      (await page.locator('main').innerText()).includes('Planned · Phase 7'),
      'analyst page should be labelled Planned · Phase 7',
    )
    await page.goBack()
    await page.getByRole('heading', { level: 1, name: 'Match Simulator' }).waitFor()
    check(new URL(page.url()).pathname === '/simulator', 'browser back should return to /simulator')
    await page.goForward()
    await page.getByRole('heading', { level: 1, name: 'AI Tactical Analyst' }).waitFor()
    check(new URL(page.url()).pathname === '/analyst', 'browser forward should return to /analyst')
  })

  await step('navigation chrome', async () => {
    await page.goto(urlFor('/studio'), { waitUntil: 'networkidle' })
    await waitForStudio(page)
    const sidebar = page.locator('[data-sidebar]')
    if (isDesktopNav) {
      check(await sidebar.isVisible(), 'desktop sidebar should be visible at >= 1024px')
      check(
        !(await page.getByRole('button', { name: 'Open navigation' }).isVisible()),
        'mobile menu trigger should be hidden on desktop',
      )
      check(
        (await sidebar.locator('a[href="/studio"]').getAttribute('aria-current')) === 'page',
        'active sidebar link should expose aria-current',
      )

      await page.getByRole('button', { name: 'Collapse sidebar' }).click()
      await settle(page, 400)
      check((await sidebar.getAttribute('data-collapsed')) === 'true', 'sidebar did not collapse')
      const railWidth = await sidebar.evaluate((element) => element.getBoundingClientRect().width)
      check(railWidth <= 80, `collapsed sidebar should be a narrow rail (width=${Math.round(railWidth)})`)
      const stored = await page.evaluate(() => window.localStorage.getItem('tg:ui:sidebar-collapsed'))
      check(stored === '1', 'collapse preference should be persisted')

      await sidebar.locator('a[href="/studio"]').hover()
      await settle(page, 250)
      // Visual tooltips are aria-hidden (the link already exposes its full name),
      // so query the portal by role attribute rather than the accessibility tree.
      const tooltip = page.locator('[role="tooltip"]')
      const tooltipText = (await tooltip.count()) === 1 ? await tooltip.first().textContent() : ''
      check(
        (await tooltip.count()) === 1 && tooltipText === 'Tactical Studio',
        `live studio tooltip should read "Tactical Studio" (got "${tooltipText}")`,
      )
      await page.mouse.move(600, 400)

      await page.reload({ waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      await settle(page, 400)
      check((await sidebar.getAttribute('data-collapsed')) === 'true', 'collapsed state should survive a reload')
      await page.getByRole('button', { name: 'Expand sidebar' }).click()
      await settle(page, 400)
      check((await sidebar.getAttribute('data-collapsed')) === 'false', 'sidebar did not expand again')

      await sidebar.locator('a[href="/formations"]').click()
      await page.getByRole('heading', { level: 1, name: 'Formations' }).waitFor()
      check(new URL(page.url()).pathname === '/formations', 'sidebar link should navigate to /formations')
      check(
        (await sidebar.locator('a[href="/formations"]').getAttribute('aria-current')) === 'page',
        'formations link should become active',
      )
      const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
      check(
        (await breadcrumb.innerText()).includes('Workspace') && (await breadcrumb.innerText()).includes('Formations'),
        'breadcrumb should show group and page',
      )
    } else {
      check(!(await sidebar.isVisible()), 'desktop sidebar should be hidden below 1024px')
      const trigger = page.getByRole('button', { name: 'Open navigation' })
      check(await trigger.isVisible(), 'mobile menu trigger should be visible below 1024px')

      await trigger.click()
      const drawer = page.locator('#mobile-navigation')
      await drawer.waitFor({ state: 'visible' })
      check((await drawer.getAttribute('role')) === 'dialog', 'drawer should be a modal dialog')
      check((await drawer.getAttribute('aria-modal')) === 'true', 'drawer should be marked aria-modal')
      const openedFocus = await getActive(page)
      check(openedFocus.label === 'Close navigation', `focus should move into the drawer (got "${openedFocus.label}")`)
      check(
        (await page.evaluate(() => getComputedStyle(document.body).overflow)) === 'hidden',
        'drawer should lock body scroll',
      )
      check(
        (await drawer.locator('a[href="/studio"]').count()) === 1,
        'mobile drawer should include the Studio link',
      )
      screenshots.push(await snapshot(page, `drawer-${viewport.name}`))

      await page.keyboard.press('Escape')
      await page.locator('#mobile-navigation').waitFor({ state: 'detached' })
      const restored = await getActive(page)
      check(
        restored.label === 'Open navigation',
        `Escape should restore focus to the trigger (got "${restored.label}")`,
      )
      check(
        (await page.evaluate(() => getComputedStyle(document.body).overflow)) !== 'hidden',
        'drawer close should release body scroll',
      )

      await trigger.click()
      await page.locator('#mobile-navigation').waitFor({ state: 'visible' })
      await page.locator('#mobile-navigation a[href="/formations"]').click()
      await page.getByRole('heading', { level: 1, name: 'Formations' }).waitFor()
      check(new URL(page.url()).pathname === '/formations', 'drawer link should navigate to /formations')
      check((await page.locator('#mobile-navigation').count()) === 0, 'drawer should close after navigation')

      await trigger.click()
      await page.locator('#mobile-navigation').waitFor({ state: 'visible' })
      await page.mouse.click(viewport.width - 16, Math.min(140, viewport.height - 40))
      await page.locator('#mobile-navigation').waitFor({ state: 'detached' })
      check(
        new URL(page.url()).pathname === '/formations',
        'backdrop click should close the drawer without navigating',
      )
    }
  })

  await step('build menu and about dialog', async () => {
    const trigger = page.getByRole('button', { name: 'Build menu' })
    await trigger.click()
    const menu = page.getByRole('menu', { name: 'Build menu' })
    await menu.waitFor({ state: 'visible' })
    check((await menu.getByRole('menuitem').count()) === 3, 'build menu should have three items')
    await settle(page, 120)
    let focusText = (await getActive(page)).text
    check(
      focusText.includes('About this build'),
      `opening the menu should focus the first item (got "${focusText}")`,
    )
    await page.keyboard.press('ArrowDown')
    focusText = (await getActive(page)).text
    check(
      focusText.includes('Format specifications'),
      `ArrowDown should move to the second item (got "${focusText}")`,
    )
    await page.keyboard.press('ArrowDown')
    focusText = (await getActive(page)).text
    check(focusText.includes('Delivery roadmap'), 'ArrowDown should move to the third item')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    focusText = (await getActive(page)).text
    check(focusText.includes('About this build'), 'ArrowUp should move back to the first item')
    await page.keyboard.press('Enter')

    const dialog = page.getByRole('dialog', { name: 'About this build' })
    await dialog.waitFor({ state: 'visible' })
    await settle(page, 300)
    const dialogText = await dialog.innerText()
    check(dialogText.includes('v0.6.0 · Phase 5'), 'About dialog should show version and phase')
    check(dialogText.includes('Live 3D Tactical Studio'), 'About dialog should list the live 3D studio')
    check(dialogText.includes('Phase 0–5 live'), 'About dialog should report Phases 0–5 live')
    check(dialogText.includes('Next: Phase 6'), 'About dialog should name the next phase')
    check(
      !dialogText.includes('3D rendering, player or squad editing'),
      'About dialog should no longer list 3D rendering as not included',
    )
    check((await getActive(page)).label === 'Close dialog', 'focus should move into the About dialog')
    check(
      (await page.evaluate(() => getComputedStyle(document.body).overflow)) === 'hidden',
      'dialog should lock body scroll',
    )
    screenshots.push(await snapshot(page, `about-${viewport.name}`))

    await dialog.getByRole('button', { name: 'Copy build summary' }).click()
    const toast = page.locator('[data-toast]')
    await toast.waitFor({ state: 'visible' })
    const toastText = await toast.innerText()
    check(/clipboard/i.test(toastText), `copy should report clipboard status (got "${toastText}")`)
    if (/copied/i.test(toastText)) {
      const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
      check(
        clipboardText.includes('Tactical Genius v0.6.0 — Phase 5'),
        'clipboard should contain the Phase 5 build summary',
      )
      check(
        clipboardText.includes('Live modules: Dashboard, Tactical Studio, Sessions, Squads, Formations, Tactical Library.'),
        'clipboard build summary should list all six live modules',
      )
    }
    await toast.getByRole('button', { name: 'Dismiss notification' }).click()
    await toast.waitFor({ state: 'detached' })

    // Focus trap: tabbing past the last control wraps back to the first one.
    await dialog.getByRole('button', { name: 'Close', exact: true }).focus()
    await page.keyboard.press('Tab')
    check(
      (await getActive(page)).label === 'Close dialog',
      'Tab from the last dialog control should wrap to the first',
    )

    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await settle(page, 150)
    const afterDialog = await getActive(page)
    check(
      afterDialog.label === 'Build menu',
      `Escape should restore focus to the Build trigger (got "${afterDialog.label}")`,
    )

    await trigger.click()
    await menu.waitFor({ state: 'visible' })
    await menu.getByRole('menuitem', { name: /Format specifications/ }).click()
    await page.getByRole('heading', { level: 1, name: 'Tactical Studio' }).waitFor()
    await waitForStudio(page)
    check(
      new URL(page.url()).pathname === '/studio' && new URL(page.url()).hash === '#formats',
      `build menu link should open /studio#formats, got ${page.url()}`,
    )
    check((await page.getByRole('menu').count()) === 0, 'build menu should close after navigating')
    await settle(page, 800)
    const formatsTop = await page.locator('#formats').evaluate((element) => element.getBoundingClientRect().top)
    check(formatsTop >= 0 && formatsTop < viewport.height, 'hash link should scroll the studio formats section into view')
  })

  await step('direct planned route loads', async () => {
    for (const route of PLANNED_ROUTES) {
      const errorsBefore = consoleErrors.length
      await page.goto(urlFor(route.path), { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      await settle(page, 250)
      const info = await page.evaluate(() => ({
        title: document.title,
        h1s: Array.from(document.querySelectorAll('h1')).map((element) => element.textContent?.trim() ?? ''),
        text: document.querySelector('main')?.innerText ?? '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      check(
        info.h1s.length === 1 && info.h1s[0] === route.label,
        `${route.path} h1 should be "${route.label}", got ${JSON.stringify(info.h1s)}`,
      )
      check(info.title === `${route.label} (Planned) — Tactical Genius`, `${route.path} title mismatch: "${info.title}"`)
      check(info.text.includes(`Planned · ${route.phase}`), `${route.path} should show badge "Planned · ${route.phase}"`)
      check(
        info.text.includes(`Not built yet — arriving in ${route.phase}`),
        `${route.path} should explain it is not built yet`,
      )
      check(info.text.includes('What this module will deliver'), `${route.path} should list planned scope`)
      check(info.text.includes('Already in place'), `${route.path} should list existing foundation`)
      check(
        info.overflow <= 1,
        `${route.path} horizontal overflow ${info.overflow}px (${info.scrollWidth} > ${info.clientWidth}) at ${viewport.width}px`,
      )
      check(
        consoleErrors.length === errorsBefore,
        `${route.path} logged console errors: ${consoleErrors.slice(errorsBefore).join(' | ')}`,
      )
      check(info.text.includes('View full roadmap'), `${route.path} should link back to the roadmap`)
    }
  })

  await step('404 page', async () => {
    const errorsBefore = consoleErrors.length
    const missingPath = '/off-the-pitch-route'
    const response = await page.goto(urlFor(missingPath), { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await settle(page, 400)
    check(Boolean(response && response.ok()), `404 fallback HTTP status ${response?.status() ?? 'none'}`)
    const info = await page.evaluate(() => ({
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
      text: document.querySelector('main')?.innerText ?? '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      breadcrumb: document.querySelector('nav[aria-label="Breadcrumb"]')?.textContent ?? '',
    }))
    check(info.title === 'Page not found — Tactical Genius', `404 title mismatch: "${info.title}"`)
    check(info.h1 === 'This page is off the pitch.', `404 h1 mismatch: "${info.h1}"`)
    check(/error 404/i.test(info.text), '404 page should show the error code')
    check(info.text.includes(missingPath), '404 page should echo the attempted path')
    check(info.text.includes('Existing routes'), '404 page should list existing routes')
    check(info.breadcrumb.includes('Page not found'), '404 breadcrumb should read Page not found')
    check(info.overflow <= 1, `404 horizontal overflow ${info.overflow}px at ${viewport.width}px`)
    check(
      consoleErrors.length === errorsBefore,
      `404 logged console errors: ${consoleErrors.slice(errorsBefore).join(' | ')}`,
    )
    screenshots.push(await snapshot(page, `404-${viewport.name}`))

    await page.getByRole('link', { name: /Back to dashboard/ }).first().click()
    await page.getByRole('heading', { level: 1, name: /Build the plan/ }).waitFor()
    check(new URL(page.url()).pathname === '/', '404 dashboard action should return to /')
    check(
      (await page.locator('h1').innerText()).includes('Build the plan.'),
      'dashboard should render after 404 recovery',
    )
  })

  await step('Phase 3 squad, formation and lineup workflows', async () => {
    await runPhase3Flows({ page, viewport, check, snapshot, screenshots, urlFor, waitForStudio, clickFormat, clickPreset, studioState, dragOnCanvas, settle })
  })

  await step('final console check', async () => {
    await settle(page, 400)
    check(consoleErrors.length === 0, `console errors: ${consoleErrors.join(' | ')}`)
  })

  await context.close()
  await runWebGLFallbackCheck(viewport)

  if (problems.length > 0) {
    failed = true
    console.error(`✗ ${viewport.name} (${viewport.width}×${viewport.height}) — ${problems.length} problem(s):`)
    for (const problem of problems) console.error(`   - ${problem}`)
  } else {
    console.log(
      `✓ ${viewport.name} (${viewport.width}×${viewport.height}): dashboard, studio 3D, camera, formats, routing, a11y and layout checks passed`,
    )
    for (const shot of screenshots) console.log(`  screenshot: ${shot}`)
  }
}

try {
  for (const viewport of ACTIVE_VIEWPORTS) {
    await runViewport(viewport)
  }
} finally {
  await browser.close()
}

console.log(`\n${totalChecks} checks executed across ${ACTIVE_VIEWPORTS.length} viewports.`)
if (failed) process.exit(1)
