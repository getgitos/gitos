// Caché local de lo que viene del servidor (API de Gitos, GitHub, Bitbucket).
// Cada vista muestra al tiro lo último que vio y se actualiza en segundo plano
// (stale-while-revalidate). Vive en memoria y en localStorage, con tope de tamaño;
// se borra al cerrar sesión. Nunca guarda tokens: solo las respuestas.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { HostUser, HostingProvider } from './hosting'

const PREFIX = 'gitos.c.'
const INDEX = PREFIX + '__index'
const MAX_ENTRIES = 120
const MAX_CHARS = 500_000 // por entrada; las más grandes quedan solo en memoria
const MAX_AGE = 7 * 24 * 3600 * 1000

type Entry = { t: number; v: unknown }
const mem = new Map<string, Entry>()

function readIndex(): string[] {
  try {
    return JSON.parse(localStorage.getItem(INDEX) || '[]')
  } catch {
    return []
  }
}
function writeIndex(keys: string[]) {
  try {
    localStorage.setItem(INDEX, JSON.stringify(keys))
  } catch { /* ignorar */ }
}

function age(key: string) {
  peek(key)
  const e = mem.get(key)
  return e ? Date.now() - e.t : Infinity
}

export function peek<T>(key: string): T | undefined {
  let e = mem.get(key)
  if (!e) {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      if (raw) {
        e = JSON.parse(raw) as Entry
        mem.set(key, e)
      }
    } catch { /* ignorar */ }
  }
  if (!e || Date.now() - e.t > MAX_AGE) return undefined
  return e.v as T
}

export function put(key: string, v: unknown) {
  const e = { t: Date.now(), v }
  mem.set(key, e)
  let raw: string
  try {
    raw = JSON.stringify(e)
  } catch {
    return
  }
  if (raw.length > MAX_CHARS) return
  const index = [key, ...readIndex().filter((k) => k !== key)]
  // Lo menos usado sale primero, y también si el almacenamiento se llena.
  while (index.length > MAX_ENTRIES) localStorage.removeItem(PREFIX + index.pop())
  for (let i = 0; i < 5; i++) {
    try {
      localStorage.setItem(PREFIX + key, raw)
      break
    } catch {
      const drop = index.splice(Math.max(1, Math.floor(index.length / 2)))
      drop.forEach((k) => localStorage.removeItem(PREFIX + k))
      if (!drop.length) return
    }
  }
  writeIndex(index)
}

export function clearCache() {
  mem.clear()
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
  } catch { /* ignorar */ }
}

export interface Cached<T> {
  /** Último valor conocido (de la caché o del servidor). */
  data: T | undefined
  /** Error de la última recarga; las vistas lo muestran solo si no hay data. */
  error: string | null
  /** true mientras se pide al servidor, aunque ya haya data en pantalla. */
  refreshing: boolean
  /** Reemplaza el valor (actualizaciones optimistas). */
  mutate: (v: T | ((prev: T | undefined) => T)) => void
  reload: () => void
}

/**
 * Lee `key` de la caché y la refresca con `fetcher` cada vez que cambian la key o `deps`.
 * Con key null no hace nada (datos que aún no se pueden pedir).
 */
export function useCached<T>(key: string | null, fetcher: () => Promise<T>, deps: unknown[] = [], opts: { fresh?: number } = {}): Cached<T> {
  const [st, setSt] = useState<{ key: string | null; data: T | undefined }>(() => ({ key, data: key ? peek<T>(key) : undefined }))
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [tick, setTick] = useState(0)
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher
  const data = st.key === key ? st.data : key ? peek<T>(key) : undefined

  useEffect(() => {
    if (!key) return
    // Datos que casi no cambian (tu usuario, miembros): no se vuelven a pedir mientras estén frescos.
    if (opts.fresh && tick === 0 && age(key) < opts.fresh) return
    let alive = true
    setError(null)
    setRefreshing(true)
    fetchRef
      .current()
      .then((v) => {
        if (!alive) return
        put(key, v)
        setSt({ key, data: v })
      })
      .catch((e) => alive && setError(e?.message || String(e)))
      .finally(() => alive && setRefreshing(false))
    return () => {
      alive = false
    }
  }, [key, tick, ...deps]) // eslint-disable-line react-hooks/exhaustive-deps

  const mutate = useCallback(
    (v: T | ((prev: T | undefined) => T)) => {
      if (!key) return
      setSt((prev) => {
        const base = prev.key === key ? prev.data : peek<T>(key)
        const next = typeof v === 'function' ? (v as (p: T | undefined) => T)(base) : v
        put(key, next)
        return { key, data: next }
      })
    },
    [key],
  )
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, refreshing, mutate, reload }
}

/** Tu usuario en GitHub/Bitbucket; se pide a lo más cada 10 minutos. */
export function useHostMe(provider: HostingProvider | undefined | null): HostUser | null {
  return useCached(provider ? `${provider.id}:me` : null, () => provider!.me(), [provider], { fresh: 600_000 }).data ?? null
}
