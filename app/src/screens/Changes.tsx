import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { FileChange } from '../lib/git'
import { findCardKeys } from '../lib/cards'
import { scanDiff, type SecretHit } from '../lib/secrets-scan'
import { Icon } from '../ui/Icon'
import { DiffView } from '../ui/DiffView'
import { Empty, FileStat } from '../ui/misc'
import { load, save } from '../lib/prefs'
import { OperationBanner } from './History'

interface Sel {
  path: string
  staged: boolean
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
  const [diff, setDiff] = useState('')
  const [summary, setSummary] = useState(() => load(`draft.${repo}.summary`, ''))
  const [desc, setDesc] = useState(() => load(`draft.${repo}.desc`, ''))
  const [amend, setAmend] = useState(false)
  const [hits, setHits] = useState<SecretHit[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const branchKey = findCardKeys(st?.head)[0]

  useEffect(() => save(`draft.${repo}.summary`, summary), [summary, repo])
  useEffect(() => save(`draft.${repo}.desc`, desc), [desc, repo])

  // seleccionar el primer archivo disponible
  useEffect(() => {
    if (sel && files.some((f) => f.path === sel.path && (sel.staged ? f.index !== ' ' : f.worktree !== ' ' || f.conflicted))) return
    const first = unstaged[0] ? { path: unstaged[0].path, staged: false } : staged[0] ? { path: staged[0].path, staged: true } : null
    setSel(first)
  }, [st]) // eslint-disable-line

  useEffect(() => {
    if (!sel) {
      setDiff('')
      return
    }
    s.engine.diffFile(repo, { path: sel.path, staged: sel.staged }).then(setDiff).catch((e) => setDiff(e.message))
  }, [sel, repo, s.engine, s.version])

  // al cambiar el área de stage, invalidar el escaneo
  useEffect(() => setHits(null), [staged.length, s.version])

  const stage = (paths: string[]) => s.run('Agregando…', () => s.engine.stage(repo, paths))
  const unstage = (paths: string[]) => s.run('Quitando…', () => s.engine.unstage(repo, paths))
  const discard = (paths: string[]) => {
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

  const fileList = (list: FileChange[], isStaged: boolean) =>
    list.map((f) => {
      const code = isStaged ? f.index : f.conflicted ? 'U' : f.worktree
      return (
        <div key={(isStaged ? 's:' : 'u:') + f.path} className={`file-row ${sel?.path === f.path && sel.staged === isStaged ? 'sel' : ''}`} onClick={() => setSel({ path: f.path, staged: isStaged })}>
          <FileStat code={code} />
          <span className="ellipsis" style={{ flex: 1 }} title={f.path}>
            <span className="muted">{f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/') + 1) : ''}</span>
            {f.path.split('/').pop()}
          </span>
          {f.conflicted ? (
            <button className="btn sm danger" style={{ height: 24 }} onClick={(e) => (e.stopPropagation(), nav('/conflicts'))}>
              Resolver
            </button>
          ) : isStaged ? (
            <button className="icon-btn" title="Quitar del commit" onClick={(e) => (e.stopPropagation(), unstage([f.path]))}>
              <Icon name="x" />
            </button>
          ) : (
            <>
              <button className="icon-btn" title="Descartar" onClick={(e) => (e.stopPropagation(), discard([f.path]))}>
                <Icon name="undo" />
              </button>
              <button className="icon-btn" title="Agregar al commit" onClick={(e) => (e.stopPropagation(), stage([f.path]))}>
                <Icon name="plus" />
              </button>
            </>
          )}
        </div>
      )
    })

  const hunkProps = useMemo(() => {
    if (!s.caps.hunkStaging || !sel || !s.engine.stagePatch) return {}
    return sel.staged
      ? { hunkAction: 'Quitar hunk', onHunk: (h: { patch: string }) => s.run('Quitando hunk…', () => s.engine.stagePatch!(repo, h.patch, true)) }
      : { hunkAction: 'Agregar hunk', onHunk: (h: { patch: string }) => s.run('Agregando hunk…', () => s.engine.stagePatch!(repo, h.patch)) }
  }, [s.caps.hunkStaging, sel, s.engine, repo]) // eslint-disable-line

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

  return (
    <main className="main flush" style={{ flexDirection: 'row', gap: 0 }}>
      <div className="row split-mobile-stack" style={{ flex: 1, alignItems: 'stretch', gap: 0, minWidth: 0 }}>
        <section style={{ width: 320, flexShrink: 0, borderRight: '1px solid var(--line)', background: 'var(--surface)', overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }} className="changes-list">
          {st?.operation && <OperationBanner />}
          <div className="col" style={{ gap: 4 }}>
            <div className="row">
              <h3>Sin agregar · {unstaged.length}</h3>
              <span className="spacer" />
              {unstaged.length > 0 && (
                <button className="btn ghost sm" onClick={() => stage(unstaged.filter((f) => !f.conflicted).map((f) => f.path))}>
                  Agregar todo
                </button>
              )}
            </div>
            {fileList(unstaged, false)}
          </div>
          <div className="col" style={{ gap: 4 }}>
            <div className="row">
              <h3>En el commit · {staged.length}</h3>
              <span className="spacer" />
              {staged.length > 0 && (
                <button className="btn ghost sm" onClick={() => unstage(staged.map((f) => f.path))}>
                  Quitar todo
                </button>
              )}
            </div>
            {fileList(staged, true)}
            {!staged.length && <span className="small muted" style={{ padding: 8 }}>Agrega archivos con + o «Agregar todo».</span>}
          </div>
        </section>

        <section style={{ flex: 1, minWidth: 0, overflow: 'auto', background: 'var(--surface)' }}>
          {sel ? (
            <>
              <div className="row" style={{ padding: '10px 16px', borderBottom: '1px solid var(--line)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 1 }}>
                <Icon name="file" />
                <b className="ellipsis">{sel.path}</b>
                <span className="pill">{sel.staged ? 'en el commit' : 'sin agregar'}</span>
              </div>
              <DiffView diff={diff} {...hunkProps} />
            </>
          ) : (
            <Empty icon="file" title="Elige un archivo" />
          )}
        </section>

        <section className="col" style={{ width: 340, flexShrink: 0, padding: 16, gap: 12, borderLeft: '1px solid var(--line)', background: 'var(--surface)', overflowY: 'auto' }}>
          <h2>Commit en {st?.head ?? 'HEAD'}</h2>
          {branchKey && !summary.includes(branchKey) && (
            <div className="callout info">
              <span className="small">
                La rama es de la tarea <b>{branchKey}</b>.
              </span>
              <button className="btn sm secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setSummary((v) => `${branchKey}: ${v}`.trim())}>
                Agregar {branchKey} al mensaje
              </button>
            </div>
          )}
          <div className="field">
            <label>Resumen</label>
            <input className="input" value={summary} maxLength={200} onChange={(e) => setSummary(e.target.value)} placeholder="feat: qué cambia, en una línea" />
            <span className="small muted" style={{ textAlign: 'right', color: summary.length > 72 ? 'var(--orange-4)' : undefined }}>
              {summary.length}/72
            </span>
          </div>
          <div className="field">
            <label>Descripción</label>
            <textarea className="textarea" rows={6} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Por qué, contexto, notas para quien revise" />
          </div>
          <label className="check">
            <input type="checkbox" checked={amend} onChange={(e) => onAmend(e.target.checked)} /> Corregir el último commit (amend)
          </label>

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

          <div className="col" style={{ marginTop: 'auto', gap: 8 }}>
            <button className="btn primary" disabled={!canCommit || scanning} onClick={() => doCommit(false)} title="⌘↵">
              {amend ? 'Corregir commit' : `Commit ${staged.length ? `(${staged.length})` : ''}`}
            </button>
            <button className="btn secondary" disabled={!canCommit || scanning} onClick={() => doCommit(true)} title="⇧⌘↵">
              {amend ? 'Corregir y push --force-with-lease' : 'Commit y push'}
            </button>
            {!staged.length && unstaged.length > 0 && (
              <button className="btn ghost sm" onClick={() => stage(unstaged.filter((f) => !f.conflicted).map((f) => f.path))}>
                Agregar todo ({unstaged.length})
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
