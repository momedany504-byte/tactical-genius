import { chromium } from 'playwright-core'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const output = join(process.cwd(), 'test-results')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const viewports = [{ name: 'desktop', width: 1440, height: 1000 }, { name: 'laptop', width: 1024, height: 768 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'mobile', width: 390, height: 844 }].filter((v) => !process.env.SMOKE_VIEWPORT || v.name === process.env.SMOKE_VIEWPORT)

const SESSION = {
  access_token: 'smoke-access-token',
  refresh_token: 'smoke-refresh-token',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: 'smoke-user', email: 'coach@example.test' },
}

const MOCK_RESULT = {
  executive_summary: 'Smoke executive summary: the home shape stretches the opponent between the lines while keeping a spare player in build-up.',
  principles_of_play: {
    in_possession: {
      width: 'The right winger holds the touchline to pin the opponent left-back.',
      depth: 'The striker pins the last line on the halfway line.',
      support_and_triangles: 'The goalkeeper and centre-backs form a triangle against one pressing striker.',
      penetration: 'Third-player passes through the half-space break the first midfield line.',
      gk_build_up_role: 'The goalkeeper joins as the spare player to create a 3v2 build-up.',
    },
    out_of_possession: {
      compactness: 'The midfield and defence stay within 12 metres vertically in the middle third.',
      cover_and_balance: 'The weak-side full-back tucks in while the far winger balances.',
      pressing_traps: 'The winger presses inside-out to trap the opponent full-back on the touchline.',
      rest_defense: 'Three defenders plus one midfielder stay behind the ball during attacks.',
    },
    transitions: {
      attack_to_defense: 'The nearest three players counter-press for five seconds after losing the ball.',
      defense_to_attack: 'The first pass after winning the ball looks for the striker dropping between lines.',
    },
  },
  strengths: [
    { title: 'Central overload in build-up', detail: 'The goalkeeper and centre-backs create a 3v2 against the away striker.', exploitable_zone: 'Defensive third, central corridor' },
  ],
  weaknesses_and_gaps: [
    { title: 'Exposed space behind the left-back', detail: 'The left centre-back is isolated when the left-back advances.', vulnerability_zone: 'Left channel outside the penalty area' },
  ],
  player_by_player_movements: [
    {
      player_label: '#1 Evidence Keeper (GK)',
      current_role: 'Goalkeeper',
      off_ball_movement: 'Move two metres outside the six-yard box toward the right centre-back.',
      trigger: 'The right centre-back receives the ball from a goal kick.',
      exact_adjustment: 'Start 4 metres behind the defensive line and angle the body to switch play.',
    },
  ],
  actionable_tactical_solutions: [
    {
      problem: 'The away striker can press the goalkeeper alone in build-up.',
      solution: 'Drop the right centre-back five metres wider and lower to open a passing lane.',
      expected_outcome: 'A free player receives on the touchline and progresses the ball.',
    },
  ],
}

const COMPLETED_ROW = {
  id: 'job-smoke',
  user_id: 'smoke-user',
  payload: { schemaVersion: 1, language: 'en' },
  priority: 2,
  status: 'completed',
  provider_used: 'smoke-provider',
  attempts: 1,
  error_message: null,
  result: MOCK_RESULT,
  created_at: '2026-12-23T10:00:00.000Z',
  updated_at: '2026-12-23T10:00:05.000Z',
}

let checks = 0
let failed = false
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    const check = (value, message) => { checks += 1; if (!value) throw new Error(message) }
    const goto = async (path) => page.goto(new URL(path, base).href, { waitUntil: 'networkidle' })
    try {
      await goto('/analyst')
      check(await page.getByRole('heading', { name: 'Tactical Operations Room' }).count() === 1, 'Tactical Operations Room route is live')
      check(await page.getByRole('button', { name: 'Analyse my setup' }).isDisabled(), 'analysis is disabled without real assigned players')
      check((await page.locator('[data-analysis-result]').count()) === 0, 'no canned findings are rendered')
      check(await page.locator('[data-local-metrics]').isVisible(), 'instant local geometric metrics are visible without any request')
      check((await page.locator('[data-team-metrics="home"]').innerText()).includes('No assigned players yet.'), 'empty home metrics explain that no players are assigned')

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

      // Compact Training Equipment toolbar: one button opens a categorized popover; tapping an item places it on the pitch.
      check(await page.locator('[data-training-equipment-toggle]').count() === 1, 'one compact Training Equipment toolbar button exists')
      await page.locator('[data-training-equipment-toggle]').click()
      await page.locator('[data-equipment-palette]').waitFor()
      check(await page.locator('[data-equipment-category]').count() === 4, 'palette shows the four equipment categories')
      check(await page.locator('[data-equipment-type]').count() === 11, 'palette lists all eleven equipment items')
      const markings = await page.locator('[data-equipment-category="markings"]').innerText()
      check(markings.includes('Cones') && markings.includes('Agility Rings'), 'markings category lists its localized items')
      await page.locator('[data-equipment-type="cone"]').click()
      await page.locator('[data-equipment-count="1"]').waitFor()
      check((await page.locator('[data-equipment-palette]').count()) === 0, 'placing equipment closes the compact popover')
      check(await page.locator('[data-equipment-inspector]').count() === 1 && await page.locator('[data-equipment-controls]').count() === 1, 'selected equipment opens its inspector controls')
      await page.locator('[data-project-status="saved"]').waitFor()

      await goto('/analyst')
      await page.locator('[data-analysis-result]').waitFor({ state: 'detached' })
      const analyseButton = page.getByRole('button', { name: 'Analyse my setup' })
      check(await analyseButton.isEnabled(), 'assigned workspace enables analysis')
      const homeMetrics = await page.locator('[data-team-metrics="home"]').innerText()
      check(homeMetrics.includes('Goalkeeper') && homeMetrics.includes('1'), 'local metrics instantly describe the assigned goalkeeper')
      const localMetricsText = (await page.locator('[data-local-metrics]').innerText()).replace(/\s+/g, ' ')
      check(/Equipment:? 1\b/.test(localMetricsText), 'local metrics count the placed training equipment')

      let requestPayload
      let requestAuth
      let pollCalls = 0
      await page.route('**/api/analyze', async (route) => {
        requestPayload = route.request().postDataJSON()
        requestAuth = route.request().headers().authorization
        await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ job_id: 'job-smoke', remaining_today: 9 }) })
      })
      await page.route('**/rest/v1/analysis_queue**', async (route) => {
        const cors = {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'authorization, apikey, content-type',
          'access-control-allow-methods': 'GET, OPTIONS',
        }
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: cors })
          return
        }
        pollCalls += 1
        await route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([COMPLETED_ROW]) })
      })
      // Simulate a signed-in account for the queue request and the polling fallback without opening a real socket.
      await page.evaluate((session) => {
        localStorage.setItem('tg:cloud-session:v1', JSON.stringify(session))
        class StubWebSocket {
          static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3
          constructor(url) {
            this.url = String(url); this.readyState = 0; this.binaryType = 'blob'
            this.onopen = null; this.onclose = null; this.onerror = null; this.onmessage = null
          }
          send() {}
          close() { this.readyState = 3 }
          addEventListener() {}
          removeEventListener() {}
        }
        window.WebSocket = StubWebSocket
      }, SESSION)

      await analyseButton.click()
      await page.locator('[data-operations-progress]').waitFor()
      const progressText = await page.locator('[data-operations-progress]').innerText()
      check(progressText.includes('Reading positioning and spacing between lines'), 'stage 1 describes reading positioning and spacing')
      check(progressText.includes('Analyzing Principles of Play: in possession, pressing and transitions'), 'stage 2 describes analyzing Principles of Play')
      check(!progressText.includes('job-smoke'), 'progress never exposes the queue identifier')

      await page.locator('[data-analysis-result]').waitFor()
      const resultText = await page.locator('[data-analysis-result]').innerText()
      check(requestPayload?.schemaVersion === 1 && requestPayload?.language === 'en', 'request contains a version-1 payload with the response language')
      check(requestPayload?.matchFormat === '11v11' && requestPayload?.format === '11-a-side', 'request contains the exact 11v11 match format')
      const homePlayers = requestPayload?.teams?.home?.players ?? []
      const awayPlayers = requestPayload?.teams?.away?.players ?? []
      check(homePlayers.length === 1 && homePlayers[0].name === 'Evidence Keeper' && homePlayers[0].number === 1, 'request includes player names and numbers')
      check(homePlayers[0].role === 'Goalkeeper' && homePlayers[0].position === 'GK', 'request includes player roles and positions')
      check(typeof homePlayers[0].x === 'number' && typeof homePlayers[0].y === 'number', 'request includes exact player coordinates')
      check(Array.isArray(awayPlayers), 'request includes the opponent setup array')
      check(Array.isArray(requestPayload?.equipment) && requestPayload.equipment.length === 1 && requestPayload.equipment[0].type === 'cone', 'request includes placed training equipment')
      check(requestAuth === 'Bearer smoke-access-token', 'queue request carries the signed-in Supabase token')
      check(pollCalls >= 1, 'completed job row is read through the polling fallback')
      check(!(await page.locator('body').innerText()).includes('job-smoke'), 'neither progress nor result exposes the queue identifier')
      check((await page.locator('[data-operations-progress]').count()) === 0, 'progress closes when the analyst completes')
      check((await page.locator('[data-analysis-result]').getAttribute('dir')) === 'ltr', 'result honours the request language direction')
      for (const section of ['Executive Summary', 'Principles of Play', 'In Possession', 'Out of Possession', 'Transitions', 'Strengths and Gaps', 'Player-by-Player Movements', 'Actionable Tactical Solutions']) {
        check(resultText.includes(section), `result renders the ${section} section`)
      }
      check(resultText.includes(MOCK_RESULT.executive_summary), 'executive summary renders')
      check(resultText.includes('Central overload in build-up') && resultText.includes('Exposed space behind the left-back'), 'strengths and gaps render')
      check(resultText.includes('#1 Evidence Keeper (GK)') && resultText.includes('Start 4 metres behind the defensive line'), 'player-by-player exact adjustment renders')
      check(resultText.includes('Drop the right centre-back five metres wider'), 'tactical solution renders')
      check(resultText.includes('smoke-provider'), 'provider attribution renders')
      const savedHistory = await page.evaluate(() => JSON.stringify(localStorage))
      check(savedHistory.includes('job-smoke') && savedHistory.includes('tg:analysis-history:v2'), 'completed analysis is saved to scoped browser history')
      await page.screenshot({ path: join(output, `phase7-analyst-${viewport.name}.png`), fullPage: true })
      const overflow = await page.evaluate(() => {
        const viewportWidth = document.documentElement.clientWidth
        const offenders = []
        for (const element of document.querySelectorAll('*')) {
          const rect = element.getBoundingClientRect()
          if (rect.width > 0 && rect.right > viewportWidth + 1) {
            offenders.push({
              tag: element.tagName,
              cls: typeof element.className === 'string' ? element.className.slice(0, 100) : '',
              right: Math.round(rect.right),
              width: Math.round(rect.width),
              text: (element.textContent ?? '').trim().slice(0, 50),
            })
          }
        }
        return { viewportWidth, scrollWidth: document.documentElement.scrollWidth, offenders: offenders.slice(0, 10) }
      })
      check(overflow.scrollWidth <= overflow.viewportWidth + 1, `no horizontal overflow ${JSON.stringify(overflow)}`)
      check(errors.length === 0, `console errors: ${errors.join(' | ')}`)
      console.log(`✓ ${viewport.name}: instant local metrics, equipment payload, queued job, Principles of Play result and saved history`)
    } catch (error) {
      failed = true
      console.error(`✗ ${viewport.name}: ${error.stack ?? error}`)
      await page.screenshot({ path: join(output, `phase7-failure-${viewport.name}.png`), fullPage: true }).catch(() => {})
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log(`${checks} Phase 7 browser checks across ${viewports.length} viewports`)
if (failed) process.exitCode = 1
