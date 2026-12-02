import { GitHubProvider } from './github'
import { BitbucketProvider, type BitbucketCreds } from './bitbucket'
import type { HostingProvider, ProviderId } from './types'
export * from './types'

export function makeProvider(id: ProviderId, secret: string): HostingProvider {
  if (id === 'github') return new GitHubProvider(secret)
  return new BitbucketProvider(JSON.parse(secret) as BitbucketCreds)
}

/** Detecta proveedor y "owner/name" a partir de la URL de un remoto (https o ssh). */
export function parseRemote(url: string | undefined | null): { provider: ProviderId; fullName: string } | null {
  if (!url) return null
  const m = url.match(/(github\.com|bitbucket\.org)[:/]+([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
  if (!m) return null
  return { provider: m[1].toLowerCase().startsWith('github') ? 'github' : 'bitbucket', fullName: `${m[2]}/${m[3]}` }
}

export function hostOf(url: string) {
  return parseRemote(url)?.provider ?? null
}
