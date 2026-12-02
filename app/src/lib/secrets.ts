// Guarda tokens en el almacén más seguro disponible:
// Electron → safeStorage (Keychain/DPAPI); iOS → Keychain; Android → AES-GCM con llave del Keystore;
// navegador de desarrollo → localStorage.
import { native } from './git/remote-engine'
import { isNativeMobile } from './platform'
import { GitosHttp } from './git/native-http'

const PREFIX = 'gitos.secret.'

export async function getSecret(key: string): Promise<string | null> {
  const n = native()
  if (n) return n.secrets.get(key)
  if (isNativeMobile()) return (await GitosHttp.secretGet({ key: PREFIX + key })).value ?? null
  try {
    return localStorage.getItem(PREFIX + key)
  } catch {
    return null
  }
}

export async function setSecret(key: string, value: string | null): Promise<void> {
  const n = native()
  if (n) return n.secrets.set(key, value)
  if (isNativeMobile()) return GitosHttp.secretSet({ key: PREFIX + key, value })
  try {
    if (value === null) localStorage.removeItem(PREFIX + key)
    else localStorage.setItem(PREFIX + key, value)
  } catch { /* sin almacenamiento */ }
}
