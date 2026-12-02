import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Buffer } from 'buffer'
import './styles/app.css'
import App from './App'

;(globalThis as any).Buffer ??= Buffer
try {
  document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('gitos.theme') || '"light"')
} catch { /* sin almacenamiento */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
