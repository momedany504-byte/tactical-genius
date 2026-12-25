/// <reference types="vite/client" />

/** Unique id of the current production build (injected by vite.config.ts). */
declare const __APP_BUILD_ID__: string

interface ImportMetaEnv {
  readonly VITE_GA_MEASUREMENT_ID?: string
}
