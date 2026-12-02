import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'dev.gitos.app',
  appName: 'Gitos',
  webDir: 'dist',
  ios: { contentInset: 'never' },
  android: { allowMixedContent: false },
  plugins: {
    // El WebView se achica al abrir el teclado: la barra superior nunca queda bajo el notch.
    Keyboard: { resize: 'native', resizeOnFullScreen: true },
  },
}

export default config
