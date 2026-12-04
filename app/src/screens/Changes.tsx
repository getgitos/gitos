import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { BlameLine, Commit, FileChange } from '../lib/git'
import { findCardKeys } from '../lib/cards'
import { scanDiff, type SecretHit } from '../lib/secrets-scan'
import { Icon } from '../ui/Icon'
import { CodeView, DiffView, type DiffLayout, type HunkAction } from '../ui/DiffView'
import { highlight, langFor } from '../ui/highlight'
import { Empty, FileStat } from '../ui/misc'
import { load, save } from '../lib/prefs'
import { ago } from '../ui/format'
import { OperationBanner } from './History'

interface Sel {
  path: string
  staged: boolean
}
type Mode = 'diff' | 'file' | 'blame' | 'history'
type DiffMode = 'hunks' | 'inline' | 'split'

function splitPath(p: string) {
  const i = p.lastIndexOf('/')
  return { dir: i === -1 ? '' : p.slice(0, i + 1), name: p.slice(i + 1) }
}

export function Changes() {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current!.path
  const st = s.repoState
  const files = st?.files ?? []
  const unstaged = files.filter((f) => f.worktree !== ' ' || f.conflicted)
  const staged = files.filter((f) => f.index !== ' ' && !f.conflicted)
  const [sel, setSel] = useState<Sel | null>(null)
  const [summary, setSummary] = useState(() => load(`draft.${repo}.summary`, ''))
  const [desc, setDesc] = useState(() => load(`draft.${repo}.desc`, ''))
  const [amend, setAmend] = useState(false)
  const [hits, setHits] = useState<SecretHit[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const [view, setView] = useState<'path' | 'tree'>(() => load('wip.view', 'path'))
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const branchKey = findCardKeys(st?.head)[0]

  useEffect(() => save(`draft.${repo}.summary`, summary), [summary, repo])
  useEffect(() => save(`draft.${repo}.desc`, desc), [desc, repo])
  useEffect(() => save('wip.view', view), [view])

  const inList = (p: Sel | null) => !!p && files.some((f) => f.path === p.path && (p.staged ? f.index !== ' ' && !f.conflicted : f.worktree !== ' ' || f.conflicted))

  // si el archivo elegido se movió de lista (lo agregaste entero), seguirlo; si no, el primero
  useEffect(() => {
    if (inList(sel)) return
    if (sel && inList({ path: sel.path, staged: !sel.staged })) return setSel({ path: sel.path, staged: !sel.staged })
    const first = unstaged[0] ? { path: unstaged[0].path, staged: false } : staged[0] ? { path: staged[0].path, staged: true } : null
    if (!sel || window.innerWidth > 860) setSel(first)
    else setSel(null)
  }, [st]) // eslint-disable-line

  useEffect(() => setHits(null), [staged.length, s.version])

  const stage = (paths: string[]) => s.run('Agregando…', () => s.engine.stage(repo, paths))
  const unstage = (paths: string[]) => s.run('Quitando…', () => s.engine.unstage(repo, paths))
  const discard = (paths: string[]) => {
    if (!paths.length) return
    if (!confirm(`¿Descartar los cambios de ${paths.length === 1 ? paths[0] : paths.length + ' archivos'}? No se puede deshacer.`)) return
    s.run('Descartando…', () => s.engine.discard(repo, paths), 'Cambios descartados')
  }

  const scan = async (): Promise<SecretHit[]> => {
    setScanning(true)
    const out: SecretHit[] = []
    for (const f of staged) {
      if (f.index === 'D') continue
      const d = await s.engine.diffFile(repo, { path: f.path, staged: true }).catch(() => '')
      out.push(...scanDiff(f.path, d))
    }
    setScanning(false)
    setHits(out)
    return out
  }

  const message = (summary.trim() + (desc.trim() ? `\n\n${desc.trim()}` : '')).trim()
  const canCommit = (staged.length > 0 || amend) && summary.trim().length > 0

  const doCommit = async (andPush: boolean, ignoreSecrets = false) => {
    if (!canCommit) return
    const found = hits ?? (await scan())
    if (found.length && !ignoreSecrets) return
    const sha = await s.run(amend ? 'Corrigiendo commit…' : 'Commit…', () => s.engine.commit(repo, message, { amend }), amend ? 'Commit corregido' : 'Commit creado')
    if (!sha) return
    setSummary('')
    setDesc('')
    setAmend(false)
    setHits(null)
    if (andPush) {
      const ok = await s.run('Push…', () => s.engine.push(repo, { auth: s.authFor(), force: amend && (st?.ahead ?? 0) === 0 }), 'Push listo')
      if (ok !== undefined && st?.head) s.reportGitEvent({ type: 'commit_pushed', branch: st.head, sha, provider: s.current?.provider })
    }
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        doCommit(e.shiftKey)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const onAmend = async (v: boolean) => {
    setAmend(v)
    if (v && !summary) {
      const [last] = await s.engine.log(repo, { maxCount: 1, all: false })
      if (last) {
        setSummary(last.subject)
        setDesc(last.body)
      }
    }
  }

  const row = (f: FileChange, isStaged: boolean, depth = 0) => {
    const code = isStaged ? f.index : f.conflicted ? 'U' : f.worktree
    const { dir, name } = splitPath(f.path)
    const on = sel?.path === f.path && sel.staged === isStaged
    return (
      <div
        key={(isStaged ? 's:' : 'u:') + f.path}
        className={`file-row ${on ? 'sel' : ''}`}
        style={depth ? { paddingLeft: 10 + depth * 14 } : undefined}
        onClick={() => setSel({ path: f.path, staged: isStaged })}
        onDoubleClick={() => (f.conflicted ? nav('/conflicts') : isStaged ? unstage([f.path]) : stage([f.path]))}
      >
        <FileStat code={code} />
        <span className="ellipsis" style={{ flex: 1 }} title={f.path}>
          {view === 'path' && <span className="muted">{dir}</span>}
          {name}
        </span>
        {f.conflicted ? (
          <button className="wip-btn del" onClick={(e) => (e.stopPropagation(), nav('/conflicts'))}>
            Resolver
          </button>
        ) : (
          <span className="row-acts">
            {!isStaged && (
              <button className="icon-btn" title="Descartar cambios" onClick={(e) => (e.stopPropagation(), discard([f.path]))}>
                <Icon name="trash" />
              </button>
            )}
            <button className={`wip-btn ${isStaged ? 'del' : 'add solid'}`} onClick={(e) => (e.stopPropagation(), isStaged ? unstage([f.path]) : stage([f.path]))}>
              {isStaged ? 'Quitar' : 'Agregar'}
            </button>
          </span>
        )}
      </div>
    )
  }

  const tree = (list: FileChange[], isStaged: boolean) => {
    type Node = { dirs: Map<string, Node>; files: FileChange[] }
    const root: Node = { dirs: new Map(), files: [] }
    for (const f of list) {
      const parts = f.path.split('/')
      let n = root
      for (const p of parts.slice(0, -1)) {
        if (!n.dirs.has(p)) n.dirs.set(p, { dirs: new Map(), files: [] })
        n = n.dirs.get(p)!
      }
      n.files.push(f)
    }
    const out: ReactElement[] = []
    const walk = (n: Node, prefix: string, depth: number) => {
      for (const [name, child] of [...n.dirs].sort(([a], [b]) => a.localeCompare(b))) {
        // carpetas con un solo hijo se juntan: src/app/(tabs)
        let label = name
        let c = child
        while (c.files.length === 0 && c.dirs.size === 1) {
          const [k, v] = [...c.dirs][0]
          label += '/' + k
          c = v
        }
        const key = `${isStaged ? 's' : 'u'}:${prefix}${label}`
        out.push(
          <div key={key} className="folder-row" style={{ paddingLeft: 10 + depth * 14 }} onClick={() => setClosed((x) => ({ ...x, [key]: !x[key] }))}>
            <Icon name="chevron" size={12} style={{ transform: closed[key] ? 'rotate(-90deg)' : undefined }} />
            <Icon name="folder" size={14} />
            <span className="ellipsis">{label}</span>
          </div>,
        )
        if (!closed[key]) walk(c, `${prefix}${label}/`, depth + 1)
      }
      for (const f of n.files) out.push(row(f, isStaged, depth))
    }
    walk(root, '', 0)
    return out
  }

  const section = (id: string, title: string, list: FileChange[], isStaged: boolean, action: ReactElement | null, empty?: string) => (
    <div>
      <div className={`wip-sec-head ${closed[id] ? 'closed' : ''}`} onClick={() => setClosed((x) => ({ ...x, [id]: !x[id] }))}>
        <Icon name="chevron" size={12} className="chev" />
        <span>
          {title} ({list.length})
        </span>
        <span className="spacer" />
        <span onClick={(e) => e.stopPropagation()}>{action}</span>
      </div>
      {!closed[id] && (list.length ? (view === 'tree' ? tree(list, isStaged) : list.map((f) => row(f, isStaged))) : empty && <div className="small muted" style={{ padding: '4px 12px 8px' }}>{empty}</div>)}
    </div>
  )

  if (!files.length && !amend)
    return (
      <main className="main">
        {st?.operation && <OperationBanner />}
        <div className="card">
          <Empty icon="check" title="Todo commiteado">
            <p>
              No hay cambios en {st?.head ?? 'el repo'}. {st && st.ahead > 0 ? `Tienes ${st.ahead} commit(s) sin subir.` : ''}
            </p>
            <div className="row">
              {st && st.ahead > 0 && (
                <button className="btn primary" onClick={() => s.run('Push…', () => s.engine.push(repo, { auth: s.authFor() }), 'Push listo')}>
                  Push
                </button>
              )}
              <button className="btn secondary" onClick={() => onAmend(true)}>
                Corregir último commit
              </button>
            </div>
          </Empty>
        </div>
      </main>
    )

  const discardable = unstaged.filter((f) => !f.conflicted).map((f) => f.path)

  return (
    <main className="main flush" style={{ flexDirection: 'row', gap: 0 }}>
      <div className="wip">
        <section className="wip-file">
          {sel ? (
            <FilePane
              key={sel.path}
              sel={sel}
              setSel={setSel}
              hasOther={inList({ path: sel.path, staged: !sel.staged })}
              conflicted={!!files.find((f) => f.path === sel.path)?.conflicted}
              onStageToggle={() => (sel.staged ? unstage([sel.path]) : stage([sel.path]))}
            />
          ) : (
            <Empty icon="file" title="Elige un archivo">
              <p className="muted small">Doble clic en un archivo lo agrega o lo quita del commit.</p>
            </Empty>
          )}
        </section>

        <section className="wip-side">
          <div className="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)', gap: 8 }}>
            <button className="icon-btn" title="Descartar todos los cambios sin agregar" disabled={!discardable.length} onClick={() => discard(discardable)}>
              <Icon name="trash" />
            </button>
            <span className="spacer" />
            <span>
              {files.length} {files.length === 1 ? 'cambio' : 'cambios'} en <span className="pill">{st?.head ?? 'HEAD'}</span>
            </span>
            <span className="spacer" />
            <div className="seg">
              <button className={view === 'path' ? 'on' : ''} onClick={() => setView('path')}>
                <Icon name="list" size={13} /> Ruta
              </button>
              <button className={view === 'tree' ? 'on' : ''} onClick={() => setView('tree')}>
                <Icon name="folder" size={13} /> Árbol
              </button>
            </div>
          </div>
          {st?.operation && (
            <div style={{ padding: 10 }}>
              <OperationBanner />
            </div>
          )}
          <div className="wip-lists">
            {section(
              'u',
              'Sin agregar',
              unstaged,
              false,
              discardable.length ? (
                <button className="wip-btn add" onClick={() => stage(discardable)}>
                  Agregar todo
                </button>
              ) : null,
            )}
            <div style={{ height: 12 }} />
            {section(
              's',
              'En el commit',
              staged,
              true,
              staged.length ? (
                <button className="wip-btn del" onClick={() => unstage(staged.map((f) => f.path))}>
                  Quitar todo
                </button>
              ) : null,
              'Agrega archivos, hunks o líneas sueltas.',
            )}
          </div>

          <div className="wip-commit">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="commit" />
              <b>Commit</b>
              <span className="spacer" />
              <label className="check small">
                <input type="checkbox" checked={amend} onChange={(e) => onAmend(e.target.checked)} /> Corregir el último commit
              </label>
            </div>
            {branchKey && !summary.includes(branchKey) && (
              <button className="btn sm secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setSummary((v) => `${branchKey}: ${v}`.trim())}>
                Agregar {branchKey} al mensaje
              </button>
            )}
            <div className="wip-msg">
              <div className="row" style={{ gap: 0 }}>
                <input value={summary} maxLength={200} onChange={(e) => setSummary(e.target.value)} placeholder="Resumen del commit" />
                <span className="count" style={{ color: summary.length > 72 ? 'var(--orange-4)' : undefined }}>
                  {72 - summary.length}
                </span>
              </div>
              <textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Descripción" style={{ borderTop: '1px solid var(--line)' }} />
            </div>

            {hits && hits.length > 0 && (
              <div className="callout err">
                <b className="row">
                  <Icon name="shield" /> {hits.length} posible(s) secreto(s) en el commit
                </b>
                {hits.slice(0, 6).map((h, i) => (
                  <div key={i} className="small">
                    <b>{h.kind}</b> · {h.file}:{h.line}
                    <div className="mono ellipsis" style={{ color: 'var(--text-2)' }}>{h.excerpt}</div>
                  </div>
                ))}
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <button className="btn sm secondary" onClick={() => setSel(hits[0] ? { path: hits[0].file, staged: true } : null)}>
                    Ver el archivo
                  </button>
                  <button className="btn sm danger" onClick={() => doCommit(false, true)}>
                    Commitear igual
                  </button>
                </div>
              </div>
            )}
            {hits && hits.length === 0 && (
              <span className="small" style={{ color: 'var(--green)' }}>
                <Icon name="shield" /> Sin secretos detectados
              </span>
            )}

            <button className="wip-commit-btn" disabled={!canCommit || scanning} onClick={() => doCommit(false)} title="⌘↵">
              <Icon name="commit" />{' '}
              {amend ? 'Corregir commit' : staged.length ? `Commit de ${staged.length} ${staged.length === 1 ? 'archivo' : 'archivos'}` : 'Agrega archivos para commitear'}
            </button>
            <button className="btn ghost sm" disabled={!canCommit || scanning} onClick={() => doCommit(true)} title="⇧⌘↵">
              {amend ? 'Corregir y push --force-with-lease' : 'Commit y push'}
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}

function FilePane({ sel, setSel, hasOther, conflicted, onStageToggle }: { sel: Sel; setSel: (s: Sel | null) => void; hasOther: boolean; conflicted: boolean; onStageToggle: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current!.path
  const [mode, setMode] = useState<Mode>('diff')
  const [diffMode, setDiffMode] = useState<DiffMode>(() => load('wip.diffMode', 'hunks'))
  const [wrap, setWrap] = useState(() => load('wip.wrap', false))
  const [diff, setDiff] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [blame, setBlame] = useState<BlameLine[] | null>(null)
  const [hist, setHist] = useState<Commit[] | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const { dir, name } = splitPath(sel.path)
  const cli = s.caps.engine === 'cli'

  useEffect(() => save('wip.diffMode', diffMode), [diffMode])
  useEffect(() => save('wip.wrap', wrap), [wrap])

  useEffect(() => {
    if (mode !== 'diff') return
    let alive = true
    s.engine
      .diffFile(repo, { path: sel.path, staged: sel.staged, context: diffMode === 'inline' ? 100000 : undefined })
      .then((d) => alive && setDiff(d))
      .catch((e) => alive && setDiff(e.message))
    return () => {
      alive = false
    }
  }, [sel, repo, s.engine, s.version, mode, diffMode])

  useEffect(() => {
    if (mode === 'file') s.engine.readFile(repo, sel.path).then(setText).catch(() => setText(''))
    if (mode === 'blame' && s.engine.blame) s.engine.blame(repo, sel.path).then(setBlame).catch(() => setBlame([]))
    if (mode === 'history') s.engine.fileLog(repo, sel.path).then(setHist).catch(() => setHist([]))
  }, [mode, sel, repo, s.engine, s.version, cli])

  const actions = useMemo<HunkAction[]>(() => {
    if (!s.caps.hunkStaging || !s.engine.stagePatch || conflicted) return []
    if (sel.staged)
      return [{ label: 'Quitar hunk', linesLabel: 'Quitar líneas', tone: 'del', rule: 'reverse', run: (p) => s.run('Quitando del commit…', () => s.engine.stagePatch!(repo, p, true)) }]
    const out: HunkAction[] = []
    if (s.engine.discardPatch)
      out.push({
        label: 'Descartar hunk',
        linesLabel: 'Descartar líneas',
        tone: 'del',
        rule: 'reverse',
        run: (p) => confirm('¿Descartar esos cambios del archivo? No se puede deshacer.') && s.run('Descartando…', () => s.engine.discardPatch!(repo, p), 'Descartado'),
      })
    out.push({ label: 'Agregar hunk', linesLabel: 'Agregar líneas', tone: 'add', rule: 'forward', run: (p) => s.run('Agregando al commit…', () => s.engine.stagePatch!(repo, p)) })
    return out
  }, [s.caps.hunkStaging, s.engine, sel, conflicted, repo]) // eslint-disable-line

  // saltar al cambio anterior o siguiente
  const jump = (dirn: 1 | -1) => {
    const el = body.current
    if (!el) return
    const marks = [...el.querySelectorAll<HTMLElement>('[data-chg]')]
    const top = el.getBoundingClientRect().top
    const cur = 24
    const pos = marks.map((m) => m.getBoundingClientRect().top - top)
    const target = dirn > 0 ? marks[pos.findIndex((p) => p > cur + 4)] : marks[pos.map((p, i) => [p, i] as const).filter(([p]) => p < cur - 4).pop()?.[1] ?? -1]
    if (target) el.scrollBy({ top: target.getBoundingClientRect().top - top - cur, behavior: 'smooth' })
  }

  const saveEdit = async () => {
    if (editing === null) return
    const ok = await s.run('Guardando…', () => s.engine.writeFile(repo, sel.path, editing), 'Archivo guardado')
    if (ok !== undefined) {
      setText(editing)
      setEditing(null)
    }
  }

  return (
    <>
      <div className="wip-file-head">
        <Icon name="edit" size={14} />
        <span className="ellipsis" style={{ flex: 1 }} title={sel.path}>
          <span className="muted">{dir}</span>
          <b>{name}</b>
        </span>
        {!conflicted && (
          <button className={`wip-btn ${sel.staged ? 'del' : 'add'}`} onClick={onStageToggle}>
            {sel.staged ? 'Quitar archivo' : 'Agregar archivo'}
          </button>
        )}
        {conflicted && (
          <button className="wip-btn del" onClick={() => nav('/conflicts')}>
            Resolver conflicto
          </button>
        )}
        <button className="icon-btn" title="Cerrar" onClick={() => setSel(null)}>
          <Icon name="x" />
        </button>
      </div>
      <div className="wip-tools">
        <button className="btn sm secondary" onClick={() => (setMode('file'), s.engine.readFile(repo, sel.path).then((t) => setEditing(t)))}>
          <Icon name="edit" size={13} /> Editar
        </button>
        <div className="seg">
          <button className={!sel.staged ? 'on' : ''} disabled={sel.staged && !hasOther} onClick={() => setSel({ path: sel.path, staged: false })}>
            Sin agregar
          </button>
          <button className={sel.staged ? 'on' : ''} disabled={!sel.staged && !hasOther} onClick={() => setSel({ path: sel.path, staged: true })}>
            En el commit
          </button>
        </div>
        <div className="seg">
          <button className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')}>
            Archivo
          </button>
          <button className={mode === 'diff' ? 'on' : ''} onClick={() => setMode('diff')}>
            Diff
          </button>
        </div>
        <div className="seg">
          {s.engine.blame && s.caps.blame && (
            <button className={mode === 'blame' ? 'on' : ''} onClick={() => setMode('blame')}>
              Blame
            </button>
          )}
          <button className={mode === 'history' ? 'on' : ''} onClick={() => setMode('history')}>
            Historial
          </button>
        </div>
        <span className="spacer" />
        {mode === 'diff' && (
          <>
            <div className="seg">
              <button title="Cambio anterior" onClick={() => jump(-1)}>
                <Icon name="chevron" size={13} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <button title="Cambio siguiente" onClick={() => jump(1)}>
                <Icon name="chevron" size={13} />
              </button>
            </div>
            <div className="seg">
              <button className={diffMode === 'hunks' ? 'on' : ''} title="Solo los hunks" onClick={() => setDiffMode('hunks')}>
                Hunks
              </button>
              <button className={diffMode === 'inline' ? 'on' : ''} title="Archivo completo con los cambios" onClick={() => setDiffMode('inline')}>
                Completo
              </button>
              <button className={diffMode === 'split' ? 'on' : ''} title="Lado a lado" onClick={() => setDiffMode('split')}>
                Lado a lado
              </button>
            </div>
          </>
        )}
        <div className="seg">
          <button className={wrap ? 'on' : ''} title="Ajustar líneas largas" onClick={() => setWrap(!wrap)}>
            ¶
          </button>
        </div>
      </div>
      <div className="wip-body" ref={body}>
        {mode === 'diff' &&
          (diff === null ? (
            <div className="empty">Cargando…</div>
          ) : (
            <DiffView diff={diff} path={sel.path} actions={actions} layout={(diffMode === 'split' ? 'split' : 'unified') as DiffLayout} wrap={wrap} />
          ))}
        {mode === 'file' &&
          (editing !== null ? (
            <div className="col" style={{ height: '100%', gap: 0 }}>
              <div className="row" style={{ padding: '6px 12px', borderBottom: '1px solid var(--line)' }}>
                <span className="small muted">Editando el archivo en tu equipo</span>
                <span className="spacer" />
                <button className="btn sm ghost" onClick={() => setEditing(null)}>
                  Cancelar
                </button>
                <button className="btn sm primary" onClick={saveEdit}>
                  Guardar
                </button>
              </div>
              <textarea
                className="code-edit"
                value={editing}
                spellCheck={false}
                onChange={(e) => setEditing(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                    e.preventDefault()
                    saveEdit()
                  }
                }}
              />
            </div>
          ) : text === null ? (
            <div className="empty">Cargando…</div>
          ) : (
            <CodeView text={text} path={sel.path} wrap={wrap} />
          ))}
        {mode === 'blame' && (blame === null ? <div className="empty">Cargando…</div> : <BlameView lines={blame} path={sel.path} onOpen={(sha) => nav(`/history?sha=${sha}`)} />)}
        {mode === 'history' &&
          (hist === null ? (
            <div className="empty">Cargando…</div>
          ) : hist.length ? (
            hist.map((c) => (
              <div key={c.sha} className="list-row" onClick={() => nav(`/history?sha=${c.sha}`)}>
                <span className="mono small muted">{c.sha.slice(0, 7)}</span>
                <span className="ellipsis" style={{ flex: 1 }}>
                  {c.subject}
                </span>
                <span className="small muted">{c.author}</span>
                <span className="small muted">{ago(c.date)}</span>
              </div>
            ))
          ) : (
            <div className="empty">Archivo nuevo: aún no tiene commits.</div>
          ))}
      </div>
    </>
  )
}

function BlameView({ lines, path, onOpen }: { lines: BlameLine[]; path: string; onOpen: (sha: string) => void }) {
  const lang = langFor(path)
  if (!lines.length) return <div className="empty">Sin blame: el archivo todavía no está en ningún commit.</div>
  return (
    <div className="diff">
      <table>
        <tbody>
          {lines.map((l, i) => {
            const first = i === 0 || lines[i - 1].sha !== l.sha
            const uncommitted = /^0+$/.test(l.sha)
            return (
              <tr key={i} className={`blame-row ${first ? 'first' : ''}`}>
                <td className="meta" title={first ? l.summary : undefined} onClick={() => !uncommitted && onOpen(l.sha)}>
                  {first ? (uncommitted ? 'Sin commitear' : `${l.sha.slice(0, 7)} · ${l.author.split(' ')[0]} · ${ago(l.date)}`) : ''}
                </td>
                <td className="ln">{l.line}</td>
                <td className="code">{(lang ? highlight(l.content, lang) : l.content) || ' '}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
