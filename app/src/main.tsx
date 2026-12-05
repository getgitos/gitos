import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Buffer } from 'buffer'
import './styles/app.css'
import App from './App'
import { lang } from './lib/i18n'

;(globalThis as any).Buffer ??= Buffer
try {
  document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('gitos.theme') || '"light"')
} catch { /* sin almacenamiento */ }
document.documentElement.lang = lang
;(globalThis as any).gitosNative?.setLang?.(lang)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
