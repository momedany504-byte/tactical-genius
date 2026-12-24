/** Local browser smoke for the Jitsi IFrame lifecycle. Uses a mocked API and token endpoint; not a provider/device test. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
let checks = 0
const check = (value, description) => { assert.ok(value, description); checks++; console.log(`✓ ${description}`) }
const roomId = `11111111-1111-4111-8111-111111111111.${'a'.repeat(32)}`
try {
  const context = await browser.newContext()
  await context.route('**/api/jitsi-token', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: JSON.stringify({
    provider: 'self-hosted', domain: 'meet.example.test', externalApiUrl: new URL('/test-jitsi.js', base).href,
    roomName: `tactical-genius-${'a'.repeat(32)}`, token: 'mock-jwt', endConferenceSupported: false,
  }) }))
  await context.route('**/test-jitsi.js', (route) => route.fulfill({ contentType: 'application/javascript', body: `
    window.__jitsiSmoke = { created: 0, disposed: 0, options: null };
    window.JitsiMeetExternalAPI = class {
      constructor(domain, options) { window.__jitsiSmoke.created++; window.__jitsiSmoke.options = { domain, options }; this.listeners = {}; setTimeout(() => this.listeners.videoConferenceJoined?.({}), 0); }
      on(event, listener) { this.listeners[event] = listener; }
      off(event) { delete this.listeners[event]; }
      executeCommand(command) { window.__jitsiSmoke.lastCommand = command; }
      dispose() { window.__jitsiSmoke.disposed++; }
    };
  ` }))
  const pages = [await context.newPage(), await context.newPage()]
  await Promise.all(pages.map((page) => page.goto(new URL('/live-lecture', base).href)))
  await pages[0].getByRole('heading', { name: 'Live Lecture', exact: true }).waitFor()
  check(await pages[0].getByRole('heading', { name: 'Live Lecture', exact: true }).count() === 1, 'standalone Live Lecture route renders')
  await pages[0].getByRole('button', { name: 'Start Lecture', exact: true }).click()
  check(await pages[0].getByRole('alert').filter({ hasText: 'Sign in to host' }).count() === 1, 'unsigned users cannot host')

  for (const page of pages) {
    await page.goto(new URL(`/live-lecture?live=${roomId}`, base).href)
    await page.getByLabel('Display name').fill('Coach assistant')
    await page.getByRole('button', { name: 'Join Lecture', exact: true }).click()
    await page.getByText('Connected', { exact: true }).waitFor()
  }
  check(await Promise.all(pages.map((page) => page.evaluate(() => window.__jitsiSmoke.created))).then((values) => values.every((value) => value === 1)), 'viewer rooms initialize one Jitsi IFrame API instance per tab')
  const options = await pages[0].evaluate(() => window.__jitsiSmoke.options.options)
  check(options.roomName === `tactical-genius-${'a'.repeat(32)}` && options.jwt === 'mock-jwt', 'IFrame receives only the random-suffix room name and short-lived token')
  check(options.configOverwrite.startWithAudioMuted && options.configOverwrite.startWithVideoMuted, 'viewer starts with microphone and camera muted')

  await pages[0].getByRole('link', { name: 'Dashboard', exact: true }).click()
  await pages[0].getByRole('button', { name: 'Return to lecture', exact: true }).waitFor()
  check(await pages[0].evaluate(() => window.__jitsiSmoke.created === 1 && window.__jitsiSmoke.disposed === 0), 'navigating away keeps the same Jitsi iframe mounted')
  await pages[0].getByRole('button', { name: 'Return to lecture', exact: true }).click()
  await pages[0].waitForURL(/\/live-lecture\?live=/)
  await pages[0].getByRole('button', { name: 'Return to lecture', exact: true }).waitFor({ state: 'detached' })
  await pages[0].getByRole('button', { name: 'Leave lecture', exact: true }).last().waitFor()
  check(await pages[0].evaluate(() => window.__jitsiSmoke.created === 1 && window.__jitsiSmoke.disposed === 0), 'returning to Live Lecture preserves the same Jitsi iframe')
  await pages[0].getByRole('button', { name: 'Leave lecture', exact: true }).click()
  await pages[0].getByRole('status').filter({ hasText: 'Lecture ended' }).waitFor()
  check(await pages[0].evaluate(() => window.__jitsiSmoke.disposed) === 1, 'explicit leave disposes the meeting once')
  await pages[1].close()
  check(await pages[1].isClosed(), 'second participant page can leave independently')
  await context.close()

  for (const width of [390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.goto(new URL('/live-lecture', base).href)
    await page.getByRole('heading', { name: 'Live Lecture', exact: true }).waitFor()
    check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `join page fits ${width}px viewport`)
    await page.close()
  }
} finally { await browser.close() }
console.log(`${checks} mocked local Jitsi checks passed; provider JWT acceptance, device media, deployed headers and capacity remain manual.`)
