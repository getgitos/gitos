import { t } from './i18n'
import { api, hasToken, type OauthTokens } from './api'
import { openExternal } from './platform'
import type { ProviderId } from './hosting/types'

const POLL_MS = 2000
const LIMIT_MS = 10 * 60_000

/**
 * Login OAuth "de un toque": la API de Gitos arma la URL de autorización, el usuario
 * autoriza en el navegador, y esta función consulta cada 2 s hasta que el token llega.
 * El servidor solo lo retiene cifrado hasta que lo retiramos (y lo borra al entregarlo).
 */
export async function oauthLogin(provider: ProviderId, signal?: AbortSignal): Promise<OauthTokens> {
  if (!hasToken()) throw new Error(t('Sign in to Gitos to connect in one click (or use a manual token).'))
  const { id, authorize_url } = await api.oauthStart(provider)
  openExternal(authorize_url)
  const until = Date.now() + LIMIT_MS
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, POLL_MS))
    if (signal?.aborted) throw new DOMException('cancelado', 'AbortError')
    const h = await api.oauthHandoff(id).catch((e) => (e?.status === 0 ? null : Promise.reject(e))) // sin red: reintenta
    if (!h || h.status === 'pending') continue
    if (h.status === 'error') throw new Error(t('Not authorized: {error}', { error: h.error }))
    return { access_token: h.access_token, refresh_token: h.refresh_token, expires_in: h.expires_in, scope: h.scope }
  }
  throw new Error(t('Authorization timed out. Please try again.'))
}
