// Idioma de la interfaz. Inglés por defecto; español opcional desde Ajustes → Apariencia.
// Las claves son el texto en inglés; los diccionarios de src/i18n/es/*.ts lo traducen.
// El idioma se fija al arrancar: cambiarlo recarga la app, así t() funciona también fuera de
// componentes (constantes de módulo, mensajes de error).
export type Lang = 'en' | 'es'
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
]

function read(): Lang {
  try {
    return JSON.parse(localStorage.getItem('gitos.lang') || '"en"') === 'es' ? 'es' : 'en'
  } catch {
    return 'en'
  }
}

export const lang: Lang = read()
/** Para Intl / toLocaleString. */
export const locale = lang

const es: Record<string, string> = {}
const dicts = import.meta.glob<{ default: Record<string, string> }>('../i18n/es/*.ts', { eager: true })
for (const m of Object.values(dicts)) Object.assign(es, m.default)

type Vars = Record<string, string | number | null | undefined>

/** t('Push {n} commits', { n: 3 }) → texto en el idioma actual con {variables} reemplazadas. */
export function t(key: string, vars?: Vars): string {
  let s = lang === 'es' ? (es[key] ?? key) : key
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])))
  return s
}

/** Plural: tn(n, '{n} commit', '{n} commits'). Cada forma es una clave de t(). */
export function tn(n: number, one: string, many: string, vars?: Vars): string {
  return t(n === 1 ? one : many, { n, ...vars })
}

export function setLang(l: Lang) {
  try {
    localStorage.setItem('gitos.lang', JSON.stringify(l))
  } catch { /* sin almacenamiento */ }
  ;(window as any).gitosNative?.setLang?.(l)
  location.reload()
}
