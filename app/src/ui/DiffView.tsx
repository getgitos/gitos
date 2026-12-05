import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { highlight, langFor } from './highlight'
import { t } from '../lib/i18n'

export interface Hunk {
  header: string
  lines: string[]
  patch: string // parche aplicable con git apply (cabecera del archivo + este hunk)
}

export function parseDiff(diff: string): { header: string; hunks: Hunk[]; binary: boolean } {
  const lines = diff.replace(/\n$/, '').split('\n')
  const first = lines.findIndex((l) => l.startsWith('@@'))
  const headerLines = first === -1 ? lines : lines.slice(0, first)
  const binary = headerLines.some((l) => l.startsWith('Binary files') || l.startsWith('GIT binary patch'))
  let header = headerLines.join('\n')
  if (!/^--- /m.test(header)) header = ''
  const hunks: Hunk[] = []
  if (first !== -1) {
    let cur: Hunk | null = null
    for (const l of lines.slice(first)) {
      if (l.startsWith('@@')) {
        cur = { header: l, lines: [], patch: '' }
        hunks.push(cur)
      } else if (cur) cur.lines.push(l)
    }
    for (const h of hunks) h.patch = `${header}\n${h.header}\n${h.lines.join('\n')}\n`
  }
  return { header, hunks, binary }
}

/**
 * Parche con solo algunas líneas de un hunk.
 * forward: se aplica sobre el lado viejo (agregar al commit desde el diff sin agregar).
 * reverse: se aplica con -R sobre el lado nuevo (quitar del commit, o descartar del árbol).
 */
export function partialPatch(header: string, h: Hunk, sel: Set<number>, rule: 'forward' | 'reverse'): string {
  const out: string[] = []
  let kept = false
  h.lines.forEach((l, i) => {
    const c = l[0]
    if (c === '\\') {
      if (kept) out.push(l)
      return
    }
    if (c === '+' || c === '-') {
      if (sel.has(i)) {
        out.push(l)
        kept = true
      } else if ((rule === 'forward' && c === '-') || (rule === 'reverse' && c === '+')) {
        out.push(' ' + l.slice(1))
        kept = true
      } else kept = false
      return
    }
    out.push(l)
    kept = true
  })
  return `${header}\n${h.header}\n${out.join('\n')}\n`
}

export interface HunkAction {
  /** «Agregar hunk» */
  label: string
  /** «Agregar líneas» (se usa cuando hay líneas elegidas en ese hunk) */
  linesLabel: string
  tone: 'add' | 'del'
  rule: 'forward' | 'reverse'
  run: (patch: string) => void
}

export type DiffLayout = 'unified' | 'split'

interface Row {
  kind: '' | 'add' | 'del'
  idx: number // índice dentro de hunk.lines
  a: number | ''
  b: number | ''
  text: string
  noNl?: boolean
}

function rowsOf(h: Hunk): Row[] {
  const m = h.header.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/)
  let a = m ? +m[1] : 0
  let b = m ? +m[2] : 0
  const rows: Row[] = []
  h.lines.forEach((l, idx) => {
    if (l.startsWith('\\')) {
      if (rows.length) rows[rows.length - 1].noNl = true
      return
    }
    const kind = l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : ''
    rows.push({ kind, idx, a: kind === 'add' ? '' : a++, b: kind === 'del' ? '' : b++, text: l.slice(1) })
  })
  return rows
}

/** Para el lado a lado: bloques de borrado y agregado quedan emparejados fila a fila. */
function splitRows(rows: Row[]): [Row | null, Row | null][] {
  const out: [Row | null, Row | null][] = []
  let i = 0
  while (i < rows.length) {
    const r = rows[i]
    if (r.kind === '') {
      out.push([r, r])
      i++
      continue
    }
    const dels: Row[] = []
    const adds: Row[] = []
    while (i < rows.length && rows[i].kind === 'del') dels.push(rows[i++])
    while (i < rows.length && rows[i].kind === 'add') adds.push(rows[i++])
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) out.push([dels[k] ?? null, adds[k] ?? null])
  }
  return out
}

export function DiffView({
  diff,
  hunkAction,
  onHunk,
  actions,
  layout = 'unified',
  wrap: wrapProp,
  path,
  emptyText = t('No differences'),
  showHeaders = true,
}: {
  diff: string
  /** forma simple (vistas de solo lectura con un botón por hunk) */
  hunkAction?: string
  onHunk?: (h: Hunk) => void
  actions?: HunkAction[]
  layout?: DiffLayout
  wrap?: boolean
  path?: string
  emptyText?: string
  showHeaders?: boolean
}) {
  const [wrapLocal, setWrap] = useState(false)
  const wrap = wrapProp ?? wrapLocal
  const parsed = useMemo(() => parseDiff(diff || ''), [diff])
  const lang = langFor(path)
  const total = useMemo(() => parsed.hunks.reduce((n, h) => n + h.lines.length, 0), [parsed])
  const hl = (txt: string): ReactNode => (lang && total < 6000 ? highlight(txt, lang) : txt)
  // líneas elegidas: "hunk:idx"
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [anchor, setAnchor] = useState<string | null>(null)
  useEffect(() => setSel(new Set()), [diff])
  const selectable = !!actions?.length

  if (parsed.binary) return <div className="empty">{t('Binary file')}</div>
  if (!parsed.hunks.length) return <div className="empty">{emptyText}</div>

  const toggle = (hi: number, idx: number, shift: boolean, rows: Row[]) => {
    if (!selectable) return
    const key = `${hi}:${idx}`
    const next = new Set(sel)
    if (shift && anchor && anchor.startsWith(`${hi}:`)) {
      const from = +anchor.split(':')[1]
      const [lo, hiIdx] = from < idx ? [from, idx] : [idx, from]
      rows.filter((r) => r.kind && r.idx >= lo && r.idx <= hiIdx).forEach((r) => next.add(`${hi}:${r.idx}`))
    } else if (next.has(key)) next.delete(key)
    else next.add(key)
    setAnchor(key)
    setSel(next)
  }
  const selIn = (hi: number) => new Set([...sel].filter((k) => k.startsWith(`${hi}:`)).map((k) => +k.split(':')[1]))

  const hunkButtons = (h: Hunk, hi: number) => {
    const chosen = selIn(hi)
    return (
      <span className="hunk-actions">
        {chosen.size > 0 && (
          <button className="btn sm ghost hunk-btn" onClick={() => setSel(new Set([...sel].filter((k) => !k.startsWith(`${hi}:`))))}>
            {t('Clear')}
          </button>
        )}
        {actions?.map((a) => (
          <button
            key={a.label}
            className={`hunk-btn ${a.tone}`}
            onClick={() => {
              a.run(chosen.size ? partialPatch(parsed.header, h, chosen, a.rule) : h.patch)
              setSel(new Set())
            }}
          >
            {chosen.size ? `${a.linesLabel} (${chosen.size})` : a.label}
          </button>
        ))}
        {onHunk && hunkAction && (
          <button className="hunk-btn add" onClick={() => onHunk(h)}>
            {hunkAction}
          </button>
        )}
      </span>
    )
  }

  const lnCell = (r: Row | null, side: 'a' | 'b', hi: number, rows: Row[]) => {
    const n = r ? r[side] : ''
    const on = r && r.kind && sel.has(`${hi}:${r.idx}`)
    return (
      <td
        className={`ln ${selectable && r?.kind ? 'pick' : ''} ${on ? 'on' : ''}`}
        onClick={(e) => r?.kind && toggle(hi, r.idx, e.shiftKey, rows)}
        title={selectable && r?.kind ? t('Select line (⇧ for a range)') : undefined}
      >
        {n}
      </td>
    )
  }

  return (
    <div className={`diff ${wrap ? 'wrap' : ''} ${layout}`}>
      {wrapProp === undefined && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 8px' }}>
          <label className="check small muted">
            <input type="checkbox" checked={wrapLocal} onChange={(e) => setWrap(e.target.checked)} /> {t('Wrap lines')}
          </label>
        </div>
      )}
      {parsed.hunks.map((h, hi) => {
        const rows = rowsOf(h)
        let prev = ''
        return (
          <div className="hunk-block" key={hi}>
            {showHeaders && (
              <div className="hunk-head">
                <span className="mono">{h.header.replace(/^(@@[^@]*@@).*/, '$1')}</span>
                {hunkButtons(h, hi)}
              </div>
            )}
            <table>
              <tbody>
                {layout === 'split'
                  ? splitRows(rows).map(([l, r], k) => {
                      const changed = (l && l.kind) || (r && r.kind)
                      const first = changed && prev !== 'chg'
                      prev = changed ? 'chg' : ''
                      return (
                        <tr key={k} data-chg={first ? '' : undefined}>
                          {lnCell(l && l.kind !== 'add' ? l : null, 'a', hi, rows)}
                          <td className={`code half ${l?.kind === 'del' ? 'del' : ''} ${!l ? 'gap' : ''}`}>{l ? hl(l.text) || ' ' : ''}</td>
                          {lnCell(r && r.kind !== 'del' ? r : null, 'b', hi, rows)}
                          <td className={`code half ${r?.kind === 'add' ? 'add' : ''} ${!r ? 'gap' : ''}`}>{r ? hl(r.text) || ' ' : ''}</td>
                        </tr>
                      )
                    })
                  : rows.map((r) => {
                      const first = r.kind && prev === ''
                      prev = r.kind
                      return (
                        <tr className={`${r.kind} ${r.kind && sel.has(`${hi}:${r.idx}`) ? 'picked' : ''}`} key={r.idx} data-chg={first ? '' : undefined}>
                          {lnCell(r, 'a', hi, rows)}
                          {lnCell(r, 'b', hi, rows)}
                          <td className="sign">{r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : ''}</td>
                          <td className="code">
                            {hl(r.text) || ' '}
                            {r.noNl && <span className="muted small"> ⏎̸ {t('no newline at end of file')}</span>}
                          </td>
                        </tr>
                      )
                    })}
              </tbody>
            </table>
          </div>
        )
      })}
    </div>
  )
}

/** Archivo completo con números de línea y colores. */
export function CodeView({ text, path, wrap }: { text: string; path?: string; wrap?: boolean }) {
  const lang = langFor(path)
  const lines = useMemo(() => text.replace(/\n$/, '').split('\n'), [text])
  return (
    <div className={`diff ${wrap ? 'wrap' : ''}`}>
      <table>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="ln">{i + 1}</td>
              <td className="code">{(lang && lines.length < 8000 ? highlight(l, lang) : l) || ' '}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
