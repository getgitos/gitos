// Bridge de desarrollo: expone el motor de escritorio por HTTP en 127.0.0.1 para probar la UI
// en un navegador. Exige el token de GITOS_BRIDGE_TOKEN. No se usa en producción (Electron usa IPC).
import http from 'node:http'
import { handlers } from './handlers'

const PORT = +(process.env.GITOS_BRIDGE_PORT || 5191)
const TOKEN = process.env.GITOS_BRIDGE_TOKEN || 'gitos-dev'

http.createServer(async (req, res) => {
  const origin = req.headers.origin
  if (origin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-gitos-token')
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  }
  if (req.method === 'OPTIONS') return res.end()
  if (req.method !== 'POST' || req.headers['x-gitos-token'] !== TOKEN) {
    res.statusCode = 401
    return res.end('{"error":"unauthorized"}')
  }
  const method = (req.url || '').replace(/^\/git\//, '')
  const fn = handlers[method]
  if (!fn) {
    res.statusCode = 404
    return res.end(JSON.stringify({ error: `método desconocido ${method}` }))
  }
  let body = ''
  for await (const chunk of req) body += chunk
  try {
    const args = body ? JSON.parse(body) : []
    const result = await fn(...args)
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ result: result ?? null }))
  } catch (e: any) {
    res.statusCode = 500
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ error: e?.message || String(e) }))
  }
}).listen(PORT, '127.0.0.1', () => console.log(`gitos bridge en http://127.0.0.1:${PORT}`))
