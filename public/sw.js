/*
 * Tactical Genius service worker.
 *
 * Caching policy (deliberately narrow):
 *   - HTML navigations: network-first, cached `/index.html` is only an offline fallback.
 *   - Hashed JS/CSS/fonts/icons: stale-while-revalidate in a build-scoped cache.
 *   - Never handled here: /api/*, Supabase auth/rest/realtime/storage/functions,
 *     any cross-origin request (analytics, sign-in services), any
 *     authorized request, or requests with Range headers. Those always go to
 *     the network and are never stored by this worker.
 *   - A new worker waits (no automatic skipWaiting) until the page's
 *     "Update Available" prompt asks it to activate.
 *
 * The page registers `/sw.js?v=<build id>` (see vite.config.ts + src/lib/pwa.ts),
 * so every deployment is a new worker script URL and the worker's caches are
 * scoped to that build id.
 */
const BUILD_ID = new URL(self.location.href).searchParams.get('v') || 'dev'
// Bumping this version forces every browser to drop stale cached index.html
// and JS bundles even when the build id is somehow reused.
const CACHE_VERSION = '2'
const SHELL_CACHE = `tg-shell-${CACHE_VERSION}-${BUILD_ID}`
const STATIC_CACHE = `tg-static-${CACHE_VERSION}-${BUILD_ID}`
const SHELL_URL = '/index.html'
const SHELL_ASSETS = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
]
const CACHEABLE_DESTINATIONS = new Set(['script', 'style', 'font', 'image', 'manifest'])
const CACHEABLE_EXTENSION = /\.(?:js|mjs|css|woff2?|ttf|otf|png|jpe?g|webp|avif|svg|ico|webmanifest)$/i
const LIVE_BACKEND_PATHS = /^\/(?:api|auth|rest|realtime|storage|functions|graphql)(?:\/|$)/i

function isLiveBackend(url) {
  return LIVE_BACKEND_PATHS.test(url.pathname)
}

function isCacheableStaticRequest(request, url) {
  if (request.method !== 'GET') return false
  if (request.headers.has('range') || request.headers.has('authorization')) return false
  if (url.origin !== self.location.origin) return false
  if (url.pathname === '/sw.js' || url.pathname === '/service-worker.js') return false
  if (isLiveBackend(url)) return false
  if (!CACHEABLE_EXTENSION.test(url.pathname)) return false
  return CACHEABLE_DESTINATIONS.has(request.destination)
    || url.pathname.startsWith('/assets/')
    || url.pathname.startsWith('/icons/')
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // Precache only static shell assets and the offline HTML fallback. This
    // runs in the background of an install that is already network-backed.
    try {
      const shell = await caches.open(SHELL_CACHE)
      const response = await fetch(new Request(SHELL_URL, { cache: 'no-store' }))
      if (response && response.ok) await shell.put(SHELL_URL, response)
      await Promise.allSettled(SHELL_ASSETS.map(async (asset) => {
        const assetResponse = await fetch(new Request(asset, { cache: 'no-store' }))
        if (assetResponse && assetResponse.ok) await shell.put(asset, assetResponse)
      }))
    } catch {
      // Offline or a blocked network: the worker can still install and update shells lazily.
    }
  })())
  // No skipWaiting(): the page decides when an update is applied.
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(
      keys
        .filter((key) => (key.startsWith('tg-shell-') || key.startsWith('tg-static-')) && key !== SHELL_CACHE && key !== STATIC_CACHE)
        .map((key) => caches.delete(key)),
    )
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

async function networkFirstDocument(request) {
  try {
    const response = await fetch(request)
    if (response && response.ok) {
      const shell = await caches.open(SHELL_CACHE)
      await shell.put(SHELL_URL, response.clone())
    }
    return response
  } catch {
    const shell = await caches.open(SHELL_CACHE)
    const cached = await shell.match(SHELL_URL)
    if (cached) return cached
    return new Response(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tactical Genius</title></head><body style="margin:0;background:#070a09;color:#f2f6f4;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh"><main style="max-width:26rem;padding:2rem;text-align:center"><h1 style="font-size:1.25rem">Tactical Genius</h1><p style="color:#a7b7af;line-height:1.6">You are offline. Reconnect to load the coaching workspace.</p></main></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(STATIC_CACHE)
  const cached = await cache.match(request)
  const network = fetch(request).then(async (response) => {
    if (response && response.ok && response.type === 'basic') {
      await cache.put(request, response.clone())
    }
    return response
  })
  if (cached) {
    event.waitUntil(network.catch(() => undefined))
    return cached
  }
  try {
    return await network
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' })
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }
  // Cross-origin traffic (analytics, sign-in services, font CDNs) is left completely alone.
  if (url.origin !== self.location.origin) return
  if (isLiveBackend(url)) return
  if (request.headers.has('authorization') || request.headers.has('range')) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstDocument(request))
    return
  }

  if (!isCacheableStaticRequest(request, url)) return
  event.respondWith(staleWhileRevalidate(event, request))
})
