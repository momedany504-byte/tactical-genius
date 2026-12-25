/**
 * Generates the installable PWA icon set from the Tactical Genius brand SVGs
 * using the locally installed Chrome/Edge (playwright-core, already a dev
 * dependency). The generated PNGs are committed so normal installs and builds
 * never need a browser. Run again after changing public/icons/icon.svg or
 * public/icons/maskable.svg:
 *
 *   node scripts/generate-pwa-icons.mjs
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iconDir = join(root, 'public', 'icons')

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]
const executablePath = CHROME_CANDIDATES.find((candidate) => candidate && existsSync(candidate))
if (!executablePath) {
  console.error('No local Chrome/Edge binary found. Set CHROME_PATH to generate the PWA icons.')
  process.exit(1)
}

const targets = [
  { source: 'icon.svg', output: join(iconDir, 'icon-192.png'), size: 192 },
  { source: 'icon.svg', output: join(iconDir, 'icon-512.png'), size: 512 },
  { source: 'maskable.svg', output: join(iconDir, 'maskable-192.png'), size: 192 },
  { source: 'maskable.svg', output: join(iconDir, 'maskable-512.png'), size: 512 },
  // iOS applies its own mask, so the Apple touch icon is a full-bleed 180px square.
  { source: 'maskable.svg', output: join(root, 'public', 'apple-touch-icon.png'), size: 180 },
]

const browser = await chromium.launch({ executablePath, headless: true })
try {
  for (const target of targets) {
    const svg = await readFile(join(iconDir, target.source), 'utf8')
    const page = await browser.newPage({
      viewport: { width: target.size, height: target.size },
      deviceScaleFactor: 1,
    })
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent}svg{display:block;width:${target.size}px;height:${target.size}px}</style></head><body>${svg}</body></html>`,
    )
    await page.screenshot({
      path: target.output,
      omitBackground: true,
      clip: { x: 0, y: 0, width: target.size, height: target.size },
    })
    await page.close()
    console.log(`wrote ${target.output.replace(`${root}\\`, '').replace(`${root}/`, '')} (${target.size}x${target.size})`)
  }
} finally {
  await browser.close()
}
