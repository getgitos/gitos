// Coloreado mínimo de código para diffs: comentarios, textos, números y palabras clave.
// No es un parser: trabaja línea a línea y basta para leer un diff con más contexto.
import type { ReactNode } from 'react'

type Lang = { kw: Set<string>; line: string[]; strs: string[] }

const words = (s: string) => new Set(s.split(' '))
const JS = words('import export from default const let var function return if else for while do switch case break continue new class extends implements interface type enum async await try catch finally throw typeof instanceof in of as public private protected readonly static void null undefined true false this super yield delete keyof satisfies declare namespace')
const PY = words('import from as def return if elif else for while in not and or is class try except finally raise with lambda yield None True False pass break continue global nonlocal async await self')
const RB = words('def end class module if elsif else unless case when while until for in do return yield begin rescue ensure raise nil true false self require require_relative include extend attr_reader attr_accessor private protected then and or not')
const GO = words('package import func return if else for range switch case default break continue go defer chan map struct interface type var const nil true false')
const SH = words('if then else elif fi for in do done while case esac function return export local echo')
const CSS = words('important media import keyframes from to')
const SQL = words('select from where and or not in join left right inner outer on group by order having limit insert into values update set delete create table index as distinct union all null is case when then else end with')

const LANGS: Record<string, Lang> = {
  js: { kw: JS, line: ['//'], strs: ['"', "'", '`'] },
  py: { kw: PY, line: ['#'], strs: ['"', "'"] },
  rb: { kw: RB, line: ['#'], strs: ['"', "'"] },
  go: { kw: GO, line: ['//'], strs: ['"', "'", '`'] },
  sh: { kw: SH, line: ['#'], strs: ['"', "'"] },
  css: { kw: CSS, line: [], strs: ['"', "'"] },
  sql: { kw: SQL, line: ['--'], strs: ["'"] },
  yaml: { kw: words('true false null yes no'), line: ['#'], strs: ['"', "'"] },
  json: { kw: words('true false null'), line: [], strs: ['"'] },
}
const EXT: Record<string, string> = {
  ts: 'js', tsx: 'js', js: 'js', jsx: 'js', mjs: 'js', cjs: 'js', java: 'js', kt: 'js', swift: 'js', c: 'js', h: 'js', cpp: 'js', cs: 'js', rs: 'js', dart: 'js', php: 'js',
  py: 'py', rb: 'rb', rake: 'rb', go: 'go', sh: 'sh', bash: 'sh', zsh: 'sh', css: 'css', scss: 'css', sql: 'sql', yml: 'yaml', yaml: 'yaml', json: 'json',
}

export function langFor(path?: string): Lang | null {
  if (!path) return null
  const name = path.split('/').pop() || ''
  if (name === 'Gemfile' || name === 'Rakefile') return LANGS.rb
  if (name === 'Dockerfile') return LANGS.sh
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  return LANGS[EXT[ext]] ?? null
}

export function highlight(text: string, lang: Lang): ReactNode[] {
  const out: ReactNode[] = []
  let buf = ''
  let i = 0
  const flush = () => {
    if (!buf) return
    // palabras clave y números dentro del texto plano
    buf.split(/(\b[A-Za-z_][\w$]*\b|\b\d[\d_.]*\b)/).forEach((p, k) => {
      if (!p) return
      if (/^\d/.test(p)) out.push(<span key={out.length + '-' + k} className="tk-n">{p}</span>)
      else if (lang.kw.has(p)) out.push(<span key={out.length + '-' + k} className="tk-k">{p}</span>)
      else out.push(p)
    })
    buf = ''
  }
  while (i < text.length) {
    const rest = text.slice(i)
    const lc = lang.line.find((m) => rest.startsWith(m))
    if (lc || rest.startsWith('/*')) {
      flush()
      let end = text.length
      if (!lc) {
        const e = text.indexOf('*/', i + 2)
        if (e !== -1) end = e + 2
      }
      out.push(<span key={out.length} className="tk-c">{text.slice(i, end)}</span>)
      i = end
      continue
    }
    const q = text[i]
    if (lang.strs.includes(q)) {
      flush()
      let j = i + 1
      while (j < text.length && text[j] !== q) j += text[j] === '\\' ? 2 : 1
      out.push(<span key={out.length} className="tk-s">{text.slice(i, j + 1)}</span>)
      i = j + 1
      continue
    }
    buf += q
    i++
  }
  flush()
  return out
}
