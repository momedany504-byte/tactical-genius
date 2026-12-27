/// <reference types="vite/client" />

/** Unique id of the current production build (injected by vite.config.ts). */
declare const __APP_BUILD_ID__: string

interface ImportMetaEnv {
  readonly VITE_GA_MEASUREMENT_ID?: string
  readonly VITE_PADDLE_CLIENT_TOKEN?: string
  readonly VITE_PADDLE_ENV?: string
  readonly VITE_PADDLE_PRICE_ID_PACK_25?: string
  readonly VITE_PADDLE_PRICE_ID_PRO_MONTHLY?: string
}
