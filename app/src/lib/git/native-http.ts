// Cliente HTTP de isomorphic-git que usa el plugin nativo GitosHttp (iOS/Android):
// el protocolo smart-HTTP de git no manda cabeceras CORS, así que no puede ir por fetch del WebView.
import { registerPlugin, Capacitor } from '@capacitor/core'
import { Buffer } from 'buffer'
import webHttp from 'isomorphic-git/http/web'

interface GitosHttpPlugin {
  request(o: { url: string; method: string; headers: Record<string, string>; bodyBase64?: string }): Promise<{
    url: string
    statusCode: number
    statusMessage: string
    headers: Record<string, string>
    bodyBase64?: string
    // respuestas grandes: quedan en un archivo temporal nativo y se leen en trozos
    bodyFile?: string
    bodySize?: number
  }>
  readChunk(o: { file: string; offset: number; length: number }): Promise<{ base64: string }>
  release(o: { file: string }): Promise<void>
  secretGet(o: { key: string }): Promise<{ value: string | null }>
  secretSet(o: { key: string; value: string | null }): Promise<void>
  // solo Android: paquete que instaló la app (com.android.vending = Google Play)
  installer(): Promise<{ package: string | null }>
}

export const GitosHttp = registerPlugin<GitosHttpPlugin>('GitosHttp')

async function collect(body: any): Promise<Uint8Array | undefined> {
  if (!body) return undefined
  if (body instanceof Uint8Array) return body
  const chunks: Uint8Array[] = []
  for await (const c of body) chunks.push(c)
  const size = chunks.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(size)
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

export const nativeHttp = {
  async request({ url, method = 'GET', headers = {}, body }: any) {
    if (!Capacitor.isNativePlatform()) return webHttp.request({ url, method, headers, body })
    const bytes = await collect(body)
    const res = await GitosHttp.request({
      url,
      method,
      headers,
      bodyBase64: bytes ? Buffer.from(bytes).toString('base64') : undefined,
    })
    return {
      url: res.url,
      method,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k.toLowerCase(), String(v)])),
      body: res.bodyFile ? chunks(res.bodyFile, res.bodySize ?? 0) : single(new Uint8Array(Buffer.from(res.bodyBase64 || '', 'base64'))),
    }
  },
}

async function* single(data: Uint8Array) {
  yield data
}

// Lee la respuesta guardada por el plugin de a 1 MB: nunca hay un string gigante en el puente nativo.
const CHUNK = 1 << 20
async function* chunks(file: string, size: number) {
  try {
    for (let offset = 0; offset < size; offset += CHUNK) {
      const { base64 } = await GitosHttp.readChunk({ file, offset, length: Math.min(CHUNK, size - offset) })
      yield new Uint8Array(Buffer.from(base64, 'base64'))
    }
  } finally {
    GitosHttp.release({ file }).catch(() => undefined)
  }
}
