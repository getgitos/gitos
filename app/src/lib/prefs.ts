// Preferencias no secretas (repos abiertos, tema, filtros). localStorage con try/catch.
export function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem('gitos.' + key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('gitos.' + key, JSON.stringify(value))
  } catch { /* ignorar */ }
}
