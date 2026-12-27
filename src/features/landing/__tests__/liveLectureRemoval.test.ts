import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

function productionSourceFiles(): string[] {
  const files: string[] = []
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory)) {
      const full = join(directory, entry)
      if (statSync(full).isDirectory()) {
        if (entry === '__tests__') continue
        walk(full)
      } else if (/\.(ts|tsx)$/.test(entry)) files.push(full)
    }
  }
  walk(join(root, 'src'))
  return files
}

describe('Live Lecture and Jitsi are permanently removed', () => {
  it('deletes all Live Lecture components, hooks, services, types, tests, API handlers and smoke scripts', () => {
    for (const removed of [
      'src/features/live-lecture', 'api/jitsi-token.ts', 'api/live-capability.ts',
      'server/jitsiTokenHandler.ts', 'server/liveCapabilityHandler.ts',
      'scripts/smoke-live-lecture.mjs', 'src/services/cloud/__tests__/liveCapability.test.ts',
      'src/services/cloud/__tests__/liveLectureSessionsMigration.test.ts',
    ]) {
      expect(existsSync(join(root, removed)), `${removed} must no longer exist`).toBe(false)
    }
  })

  it('has no production UI/hook/store/type reference to Live Lecture or Jitsi (the only allowed remnant is the clean /live-lecture redirect)', () => {
    for (const file of productionSourceFiles()) {
      const relative = file.slice(root.length + 1).replace(/\\/g, '/')
      // Historical legal wording is intentionally not rewritten in Batch 1; see summary.
      if (relative.endsWith('src/features/legal/legalContent.ts')) continue
      const source = readFileSync(file, 'utf8')
      if (relative === 'src/app/AppRoutes.tsx') {
        expect(source).toContain('<Route path="live-lecture" element={<Navigate to="/" replace />} />')
        expect(source).not.toMatch(/LiveLecture|live-lecture\/|jitsi|meet\.jit\.si/i)
        continue
      }
      expect(source, `${relative} still contains a Live Lecture/Jitsi reference`).not.toMatch(/LiveLecture|liveLecture|live-lecture|live lecture|meet\.jit\.si|8x8\.vc|jitsi/i)
    }
  })

  it('removes the landing page feature, live CTA and live deep-link routing in both languages', () => {
    const landing = readFileSync(join(root, 'src/features/landing/LandingPage.tsx'), 'utf8')
    const gate = readFileSync(join(root, 'src/features/landing/landingGate.ts'), 'utf8')
    const modules = readFileSync(join(root, 'src/config/modules.ts'), 'utf8')
    for (const source of [landing, modules]) {
      expect(source).not.toMatch(/Live Lecture|Live Lectures|Teach the game live|Go live with|live-lecture|Radio/i)
    }
    expect(gate).not.toMatch(/live-lecture|roomIdFromInput|live=|room=|code=/i)
    expect(gate).not.toContain('live-lecture')
    expect(gate).toContain('LANDING_PATH')
  })

  it('contains no Jitsi origins, permissions, env vars or package scripts in config', () => {
    for (const file of ['vercel.json', '.env.example', 'package.json', 'public/sw.js']) {
      const source = readFileSync(join(root, file), 'utf8')
      expect(source, `${file} still mentions Jitsi`).not.toMatch(/jitsi|meet\.jit\.si|8x8\.vc|smoke:live/i)
    }
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; scripts?: Record<string, string> }
    expect(Object.keys(pkg.dependencies ?? {}).some((name) => /jitsi/i.test(name))).toBe(false)
    expect(pkg.scripts?.['smoke:live']).toBeUndefined()
    // @supabase/realtime-js remains installed for the authenticated analysis
    // status channel, not for a Live Lecture room.
    expect(pkg.dependencies?.['@supabase/realtime-js']).toBeDefined()
  })

  it('keeps analysis Realtime limited to analysis-job subscriptions and removes the Live Lecture analytics event', () => {
    const realtime = readFileSync(join(root, 'src/services/analysis/realtime.ts'), 'utf8')
    const analytics = readFileSync(join(root, 'src/lib/analytics.ts'), 'utf8')
    expect(realtime).toContain('analysis-job:${jobId}')
    expect(realtime).not.toContain('live:')
    expect(realtime).not.toContain('live_lecture')
    expect(analytics).not.toContain('live_lecture_started')
  })
})
