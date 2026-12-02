import { useMemo, useState } from 'react'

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

export function DiffView({
  diff,
  hunkAction,
  onHunk,
  emptyText = 'Sin diferencias',
}: {
  diff: string
  hunkAction?: string
  onHunk?: (h: Hunk) => void
  emptyText?: string
}) {
  const [wrap, setWrap] = useState(false)
  const parsed = useMemo(() => parseDiff(diff || ''), [diff])
  if (parsed.binary) return <div className="empty">Archivo binario</div>
  if (!parsed.hunks.length) return <div className="empty">{emptyText}</div>
  return (
    <div className={`diff ${wrap ? 'wrap' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 8px' }}>
        <label className="check small muted">
          <input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} /> Ajustar líneas
        </label>
      </div>
      <table>
        <tbody>
          {parsed.hunks.map((h, hi) => {
            const m = h.header.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/)
            let a = m ? +m[1] : 0
            let b = m ? +m[2] : 0
            return [
              <tr className="hunk" key={`h${hi}`}>
                <td className="ln"></td>
                <td className="ln"></td>
                <td className="code">
                  {h.header}
                  {onHunk && hunkAction && (
                    <span className="hunk-actions">
                      <button className="btn sm secondary" style={{ height: 22, padding: '0 8px', fontSize: 11 }} onClick={() => onHunk(h)}>
                        {hunkAction}
                      </button>
                    </span>
                  )}
                </td>
              </tr>,
              ...h.lines.map((l, li) => {
                if (l.startsWith('\\')) return null
                const kind = l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : ''
                const la = kind === 'add' ? '' : a++
                const lb = kind === 'del' ? '' : b++
                return (
                  <tr className={kind} key={`${hi}-${li}`}>
                    <td className="ln">{la}</td>
                    <td className="ln">{lb}</td>
                    <td className="code">{l || ' '}</td>
                  </tr>
                )
              }),
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}
