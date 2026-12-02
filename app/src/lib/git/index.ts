import type { GitEngine } from './types'
import { createRemoteEngine, native } from './remote-engine'
import { Capacitor } from '@capacitor/core'

let engine: GitEngine | null = null

/** Escritorio (Electron) y navegador de desarrollo → git del sistema; iOS/Android → isomorphic-git. */
export async function getEngine(): Promise<GitEngine> {
  if (engine) return engine
  if (native() || !Capacitor.isNativePlatform()) engine = createRemoteEngine()
  else engine = (await import('./iso-engine')).createIsoEngine()
  return engine
}
export * from './types'
