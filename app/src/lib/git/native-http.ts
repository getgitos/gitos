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
    bodyBase64: string
  }>
  secretGet(o: { key: string }): Promise<{ value: string | null }>
  secretSet(o: { key: string; value: string | null }): Promise<void>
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
    const data = new Uint8Array(Buffer.from(res.bodyBase64 || '', 'base64'))
    return {
      url: res.url,
      method,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k.toLowerCase(), String(v)])),
      body: (async function* () {
        yield data
      })(),
    }
  },
}
