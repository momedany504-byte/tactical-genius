import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Every build gets a unique id. It is exposed as `__APP_BUILD_ID__` so the
// service worker is registered as `/sw.js?v=<id>`: a deployment is then
// detected as a new worker even if sw.js itself did not change, and the worker
// derives its build-scoped cache names from the same query parameter.
const buildId = Date.now().toString(36)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
