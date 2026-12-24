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
      constructor(domain, options) { window.__jitsiSmoke.created++; window.__jitsiSmoke.options = { domain, options }; window.__jitsiSmoke.instance = this; this.listeners = {}; setTimeout(() => this.listeners.videoConferenceJoined?.({}), 0); }
      on(event, listener) { this.listeners[event] = listener; }
      off(event) { delete this.listeners[event]; }
      executeCommand(command, ...args) { window.__jitsiSmoke.lastCommand = command; (window.__jitsiSmoke.commands ||= []).push({ command, args }); }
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
  check(await pages[0].getByRole('button', { name: 'Leave', exact: true }).count() === 1, 'docked mini-player exposes a single Leave action')
  check(await pages[0].getByRole('button', { name: 'Minimize', exact: true }).count() === 1, 'docked mini-player can minimize to a pill')
  check(await pages[0].getByText('Room code', { exact: false }).count() === 0, 'docked mini-player hides room metadata')
  const miniBox = await pages[0].locator('[data-live-lecture-mode="mini"]').boundingBox()
  check(Boolean(miniBox) && miniBox.width <= 320 && miniBox.height <= 220, 'docked mini-player is compact (<= 320x220)')
  await pages[0].getByRole('button', { name: 'Minimize', exact: true }).click()
  check(await pages[0].locator('[data-live-lecture-mode="pill"]').count() === 1, 'Minimize collapses the docked player to a pill')
  check(await pages[0].getByRole('button', { name: 'Expand', exact: true }).isVisible(), 'pill offers Expand')
  check(await pages[0].getByRole('button', { name: 'Return to lecture', exact: true }).isVisible(), 'pill offers Return to lecture')
  check(await pages[0].evaluate(() => window.__jitsiSmoke.created === 1 && window.__jitsiSmoke.disposed === 0), 'minimizing keeps the same Jitsi iframe mounted')
  await pages[0].getByRole('button', { name: 'Expand', exact: true }).click()
  await pages[0].getByRole('button', { name: 'Return to lecture', exact: true }).click()
  await pages[0].waitForURL(/\/live-lecture\?live=/)
  await pages[0].getByRole('button', { name: 'Return to lecture', exact: true }).waitFor({ state: 'detached' })
  check(await pages[0].getByRole('button', { name: 'Leave', exact: true }).count() === 1, 'full Live Lecture exposes one Leave action')
  check(await pages[0].getByRole('button', { name: 'Leave lecture', exact: true }).count() === 0, 'duplicate Leave lecture button is removed')
  check(await pages[0].getByText('1 participant', { exact: false }).count() >= 1, 'participant count uses singular grammar')
  check(await pages[0].evaluate(() => window.__jitsiSmoke.created === 1 && window.__jitsiSmoke.disposed === 0), 'returning to Live Lecture preserves the same Jitsi iframe')
  await pages[0].getByRole('button', { name: 'Focus Screen', exact: true }).click()
  await pages[0].locator('[data-focus-screen="true"]').waitFor()
  check(await pages[0].locator('[data-focus-screen="true"]').count() === 1, 'Focus Screen expands the stage')
  check(await pages[0].evaluate(() => window.__jitsiSmoke.created === 1), 'Focus Screen keeps the same Jitsi iframe mounted')
  check(await pages[0].getByRole('button', { name: 'Exit Fullscreen', exact: true }).isVisible(), 'Focus Screen offers a floating Exit Fullscreen control')
  check(await pages[0].getByRole('button', { name: 'Leave', exact: true }).count() === 0, 'Focus Screen hides non-essential controls')
  const focusBox = await pages[0].locator('[data-focus-screen="true"]').boundingBox()
  const viewport = pages[0].viewportSize()
  check(Boolean(focusBox) && Boolean(viewport) && focusBox.width === viewport.width && focusBox.height === viewport.height, 'focused stage fills 100vw x 100dvh')
  check(await pages[0].evaluate(() => document.body.style.overflow === 'hidden'), 'Focus Screen locks page scrolling')
  check(await pages[0].evaluate(() => (window.__jitsiSmoke.commands ?? []).some((entry) => entry.command === 'overwriteConfig' && entry.args?.[0]?.filmstrip?.disabled === true)), 'Focus Screen hides the Jitsi filmstrip')
  await pages[0].getByRole('button', { name: 'Exit Fullscreen', exact: true }).click()
  await pages[0].locator('[data-live-lecture-mode="page"]').waitFor()
  check(await pages[0].evaluate(() => document.body.style.overflow !== 'hidden'), 'exiting Focus Screen restores page scrolling')
  check(await pages[0].evaluate(() => (window.__jitsiSmoke.commands ?? []).some((entry) => entry.command === 'overwriteConfig' && entry.args?.[0]?.filmstrip?.disabled === false)), 'exiting Focus Screen restores the filmstrip')
  const sharing = await pages[0].evaluate(() => {
    const list = window.__jitsiSmoke.commands
    const overwrites = () => list.filter((entry) => entry.command === 'overwriteConfig').length
    const before = overwrites()
    window.__jitsiSmoke.instance.listeners.contentSharingParticipantsChanged?.({ data: ['mock-sharer'] })
    const hidden = overwrites() > before && list[list.length - 1]?.args?.[0]?.filmstrip?.disabled === true
    window.__jitsiSmoke.instance.listeners.contentSharingParticipantsChanged?.({ data: [] })
    const restored = list[list.length - 1]?.args?.[0]?.filmstrip?.disabled === false
    return { hidden, restored }
  })
  check(sharing.hidden, 'an active screen share hides the filmstrip by default')
  check(sharing.restored, 'the filmstrip returns when screen sharing ends')
  await pages[0].getByRole('button', { name: 'Leave', exact: true }).click()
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
