/** Local, real two-tab WebRTC test. Requires Vite dev server (not preview).
 * Signaling is relayed in-memory by Playwright: this does NOT test deployed Supabase/RLS/TURN.
 */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
let checks = 0
const check = (value, description) => { assert.ok(value, description); checks++; console.log(`✓ ${description}`) }
try {
  const context = await browser.newContext()
  // No production cloud calls or credentials are needed for this local transport check.
  await context.route('**/*', (route) => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort())
  const pages = [await context.newPage(), await context.newPage()]
  await Promise.all(pages.map((page) => page.goto(new URL('/live-lecture', base).href)))
  check(await pages[0].getByRole('heading', { name: 'Live Lecture', exact: true }).count() === 1, 'standalone Live Lecture route renders')
  await pages[0].getByRole('button', { name: 'Create room', exact: true }).click()
  check(await pages[0].getByRole('status').filter({ hasText: 'Sign in to host' }).count() === 1, 'unsigned users cannot host')
  for (const [index, page] of pages.entries()) {
    await page.exposeFunction('relaySignal', async (signal) => { await pages[1 - index].evaluate((incoming) => window.liveTest.peer.receive(incoming), signal) })
    await page.evaluate(async (host) => {
      const { PeerSession } = await import('/src/features/live-lecture/PeerSession.ts')
      const hostId = '11111111-1111-4111-8111-111111111111', viewerId = '22222222-2222-4222-8222-222222222222'
      const test = { received: [], errors: [], statuses: [], opens: 0, peer: null }
      window.liveTest = test
      test.peer = new PeerSession({ host, room: `${hostId}.${'a'.repeat(32)}`, epoch: hostId, localId: host ? hostId : viewerId, remoteId: host ? viewerId : hostId,
        connectionId: '33333333-3333-4333-8333-333333333333', iceServers: [], stream: null,
        // Do not await remote receive here: offers/answers would otherwise deadlock.
        signal: (signal) => { void window.relaySignal(signal); return Promise.resolve() },
        onOpen: () => test.opens++, onMessage: (message) => test.received.push(message), onStream: () => undefined,
        onStatus: (status) => test.statuses.push(status), onError: (error) => test.errors.push(error) })
    }, index === 0)
  }
  const [host, viewer] = pages
  await host.evaluate(() => window.liveTest.peer.offer())
  await Promise.all(pages.map((page) => page.waitForFunction(() => window.liveTest.peer.open, { timeout: 20_000 })))
  check(true, 'native ordered reliable DataChannel opens between two tabs')
  const snapshot = await host.evaluate(async () => {
    const { createInitialStudioState } = await import('/src/store/studioState.ts')
    const { getActiveWorkspace } = await import('/src/domain/index.ts')
    const state = createInitialStudioState()
    return { format: state.session.activeFormat, workspace: getActiveWorkspace(state.session), paused: true, revision: 1 }
  })
  const envelope = { v: 1, epoch: '11111111-1111-4111-8111-111111111111', sessionId: '11111111-1111-4111-8111-111111111111' }
  const board = { ...envelope, type: 'board', sequence: 1, snapshot }
  await host.evaluate((message) => window.liveTest.peer.send(message), board)
  await viewer.waitForFunction(() => window.liveTest.received.some((message) => message.type === 'board'))
  check(await viewer.evaluate(() => window.liveTest.received[0].snapshot.paused), 'canonical board snapshot arrives intact')
  await viewer.evaluate((message) => window.liveTest.peer.send({ ...message, sessionId: '22222222-2222-4222-8222-222222222222' }), board)
  await host.waitForFunction(() => window.liveTest.errors.some((error) => error.startsWith('Invalid live message')))
  check(await host.evaluate(() => window.liveTest.received.length === 0), 'viewer board mutations are rejected by the host')
  await viewer.evaluate((message) => window.liveTest.peer.send({ ...message, sessionId: '22222222-2222-4222-8222-222222222222', type: 'snapshot-request' }), envelope)
  await host.waitForFunction(() => window.liveTest.received.some((message) => message.type === 'snapshot-request'))
  check(true, 'viewer snapshot requests arrive over DataChannel')
  await host.evaluate(() => window.liveTest.peer.offer(true))
  await host.evaluate((message) => window.liveTest.peer.send(message), { ...board, sequence: 2, snapshot: { ...snapshot, paused: false } })
  await viewer.waitForFunction(() => window.liveTest.received.some((message) => message.type === 'board' && message.sequence === 2))
  check(true, 'board updates continue during a host-driven ICE restart')
  await host.evaluate((message) => window.liveTest.peer.send({ ...message, type: 'control', action: 'mute' }), envelope)
  await viewer.waitForFunction(() => window.liveTest.received.some((message) => message.type === 'control' && message.action === 'mute'))
  check(true, 'moderation controls arrive over DataChannel')
  await Promise.all(pages.map((page) => page.evaluate(() => { window.liveTest.peer.dispose(); window.liveTest.peer.dispose() })))
  check((await Promise.all(pages.map((page) => page.evaluate(() => window.liveTest.peer.pc.connectionState)))).every((state) => state === 'closed'), 'both peer connections close cleanly')
  await context.close()
  for (const width of [390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.goto(new URL('/live-lecture', base).href)
    await page.getByRole('heading', { name: 'Live Lecture', exact: true }).waitFor()
    check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `join page fits ${width}px viewport`)
    await page.close()
  }
} finally { await browser.close() }
console.log(`${checks} local Live Lecture checks passed; deployed authorization, TURN and real device media remain manual.`)
