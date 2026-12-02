import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativa: la misma build sirve en Electron (file://) y en Capacitor
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { global: 'globalThis' },
  server: { port: 5190, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
})
