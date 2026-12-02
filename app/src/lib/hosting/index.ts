import { GitHubProvider } from './github'
import { BitbucketProvider, type BitbucketCreds } from './bitbucket'
import type { HostingProvider, ProviderId } from './types'
export * from './types'

/** `onSecretChange` guarda el secreto cuando el proveedor lo renueva (OAuth de Bitbucket). */
export function makeProvider(id: ProviderId, secret: string, onSecretChange?: (secret: string) => void): HostingProvider {
  if (id === 'github') return new GitHubProvider(secret)
  return new BitbucketProvider(JSON.parse(secret) as BitbucketCreds, onSecretChange && ((c) => onSecretChange(JSON.stringify(c))))
}

/** Detecta proveedor y "owner/name" a partir de la URL de un remoto (https o ssh). */
export function parseRemote(url: string | undefined | null): { provider: ProviderId; fullName: string } | null {
  if (!url) return null
  const m = url.match(/(github\.com|bitbucket\.org)[:/]+([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
  if (!m) return null
  return { provider: m[1].toLowerCase().startsWith('github') ? 'github' : 'bitbucket', fullName: `${m[2]}/${m[3]}` }
}

// URL que se puede compartir entre dispositivos: sin usuario/token embebido; null si es una ruta local.
export function shareableRemote(url: string | undefined | null): string | null {
  if (!url) return null
  const u = url.trim()
  if (/^https:\/\//i.test(u)) return u.replace(/^(https:\/\/)[^/@]+@/i, '$1').replace(/\/$/, '')
  if (/^(ssh:\/\/|git@[\w.-]+:)/i.test(u)) return u.replace(/\/$/, '')
  return null
}

// Clave para reconocer el mismo repo con URLs distintas (https vs ssh, con o sin .git).
export function repoKey(url: string | undefined | null): string | null {
  const p = parseRemote(url)
  if (p) return `${p.provider}:${p.fullName}`.toLowerCase()
  const s = shareableRemote(url)
  return s ? s.toLowerCase().replace(/\.git$/, '') : null
}

export function hostOf(url: string) {
  return parseRemote(url)?.provider ?? null
}
