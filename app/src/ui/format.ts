export function initials(name?: string | null) {
  if (!name) return '?'
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? '')).toUpperCase() || '?'
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
export function ago(input: number | string | Date | null | undefined) {
  if (!input) return ''
  const d = typeof input === 'number' ? new Date(input * 1000) : new Date(input)
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return 'ahora'
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`
  if (s < 86400 * 2) return 'ayer'
  if (s < 86400 * 7) return rtf.format(-Math.floor(s / 86400), 'day')
  return d.toLocaleDateString('es', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
}
export function dateTime(input: number | string | Date) {
  const d = typeof input === 'number' ? new Date(input * 1000) : new Date(input)
  return d.toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
export const short = (sha?: string | null) => (sha ? sha.slice(0, 7) : '')
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
