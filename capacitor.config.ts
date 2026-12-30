/**
 * Capacitor configuration for the Tactial Genius Android app.
 *
 * Notes:
 * - `webDir: "dist"` points at the Vite production build.
 * - The appId / appName are used for the Android package and Play Store listing.
 * - `npx cap add android` generates the native `android/` project (not committed).
 * - Build/signing happens in GitHub Actions (.github/workflows/build-apps.yml).
 * - The `@capacitor/cli` import is intentionally omitted so this file typechecks
 *   before the Capacitor packages are installed; `npx cap` re-reads it at runtime.
 */
export default {
  appId: 'app.tacticalgenius.studio',
  appName: 'Tactical Genius',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      backgroundColor: '#070a09',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      backgroundColor: '#070a09',
      style: 'DARK',
    },
    Keyboard: {
      resize: 'body',
      style: 'DARK',
    },
  },
  android: {
    buildOptions: {
      keystorePath: '',
      keystoreAlias: '',
      releaseType: 'APK',
    },
    backgroundColor: '#070a09',
  },
}
