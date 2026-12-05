// Motor que delega en el git del sistema: por IPC en Electron o por el bridge HTTP en desarrollo.
import { t } from '../i18n'
import type { GitEngine, ProgressEvent } from './types'

interface NativeApi {
  platform: string
  git: (method: string, args: unknown[]) => Promise<unknown>
  onProgress: (cb: (p: ProgressEvent) => void) => () => void
  pickDirectory: () => Promise<string | null>
  openExternal: (url: string) => Promise<void>
  secrets: { get: (k: string) => Promise<string | null>; set: (k: string, v: string | null) => Promise<void> }
}

declare global {
  interface Window {
    gitosNative?: NativeApi
  }
}

export const native = (): NativeApi | undefined => window.gitosNative

const BRIDGE_URL = import.meta.env.VITE_BRIDGE_URL || 'http://127.0.0.1:5191'
const BRIDGE_TOKEN = import.meta.env.VITE_BRIDGE_TOKEN || 'gitos-dev'

async function viaBridge(method: string, args: unknown[]) {
  const res = await fetch(`${BRIDGE_URL}/git/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-gitos-token': BRIDGE_TOKEN },
    body: JSON.stringify(args),
  })
  const json = await res.json().catch(() => ({ error: t('Bridge responded {status}', { status: res.status }) }))
  if (!res.ok) throw new Error(json.error || `Error ${res.status}`)
  return json.result
}

export async function bridgeAvailable(): Promise<boolean> {
  if (native()) return true
  try {
    await viaBridge('capabilities', [])
    return true
  } catch {
    return false
  }
}

export function createRemoteEngine(): GitEngine {
  const n = native()
  const call = (method: string, args: unknown[]) => (n ? n.git(method, args) : viaBridge(method, args))
  const engine = new Proxy({} as GitEngine, {
    get(_t, prop: string) {
      if (prop === 'then') return undefined
      if (prop === 'pickDirectory') return n ? () => n.pickDirectory() : undefined
      // Solo del motor móvil: el Proxy no debe fingir que existe (escritorio mostraba la lista vacía del celular).
      if (prop === 'localRepos') return undefined
      if (prop === 'clone') {
        return async (url: string, dir: string, auth: unknown, onProgress?: (e: ProgressEvent) => void) => {
          const off = n && onProgress ? n.onProgress(onProgress) : undefined
          try {
            return await call('clone', [url, dir, auth])
          } finally {
            off?.()
          }
        }
      }
      return (...args: unknown[]) => call(prop, args.filter((a) => typeof a !== 'function'))
    },
  })
  return engine
}
