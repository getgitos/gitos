import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Commit, CommitFile } from '../lib/git'
import { layoutGraph, laneColor, type GraphRow } from '../lib/git/graph'
import { findCardKeys } from '../lib/cards'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { CommitSubject, Empty, FileStat, Loading, RefPill } from '../ui/misc'
import { ago, dateTime, short } from '../ui/format'
import { useMenu, type MenuItem } from '../ui/Menu'
import { Modal } from '../ui/Modal'
import { DiffView } from '../ui/DiffView'
import { NewBranchModal } from './NewBranchModal'

const ROW = 36
const LANE = 16

type Filter = 'all' | 'current' | 'task' | 'mine'

// Commits por carga: la primera sale rápido y «Cargar más» suma otra página.
const PAGE = 100

export function History() {
  const s = useStore()
  const nav = useNavigate()
  const openMenu = useMenu()
  const repo = s.current!.path
  const [commits, setCommits] = useState<Commit[] | null>(null)
  const [max, setMax] = useState(PAGE)
  const [filter, setFilter] = useState<Filter>('all')
  const [grep, setGrep] = useState('')
  const [me, setMe] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  // ?sha=… (clic en una rama de la barra lateral): selecciona ese commit y lo trae a la vista.
  const [params] = useSearchParams()
  const wanted = params.get('sha')
  useEffect(() => {
    if (!wanted) return
    setSelected(wanted)
    requestAnimationFrame(() => document.querySelector(`[data-sha="${wanted}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }, [wanted, commits])
  const [error, setError] = useState<string | null>(null)
  const [branchFrom, setBranchFrom] = useState<string | null>(null)

  useEffect(() => {
    s.engine.config(repo, 'user.email').then(setMe).catch(() => undefined)
  }, [repo, s.engine])

  useEffect(() => {
    let cancel = false
    setError(null)
    const t = setTimeout(() => {
      s.engine
        .log(repo, {
          maxCount: max,
          all: filter !== 'current',
          grep: grep.trim() || undefined,
          author: filter === 'mine' && me ? me : undefined,
        })
        .then((c) => !cancel && setCommits(c))
        .catch((e) => !cancel && setError(e.message))
    }, grep ? 300 : 0)
    return () => {
      cancel = true
      clearTimeout(t)
    }
  }, [repo, s.engine, s.version, max, filter, grep, me])

  const visible = useMemo(() => {
    if (!commits) return []
    if (filter === 'task') return commits.filter((c) => findCardKeys(c.subject + ' ' + c.refs.join(' ')).length)
    return commits
  }, [commits, filter])
  const layout = useMemo(() => layoutGraph(visible), [visible])
  const sel = visible.find((c) => c.sha === selected) ?? null
  const st = s.repoState
  const wip = st?.files.length ?? 0

  const commitMenu = (c: Commit): MenuItem[] => [
    { label: 'Checkout de este commit', onClick: () => s.run('Checkout…', () => s.engine.checkout(repo, c.sha), `HEAD en ${short(c.sha)}`) },
    { label: 'Crear rama aquí…', onClick: () => setBranchFrom(c.sha) },
    { label: 'Crear tag aquí…', onClick: () => tagAt(c.sha) },
    { separator: true },
    { label: 'Cherry-pick en la rama actual', disabled: !s.caps.cherryPick, onClick: () => s.run('Cherry-pick…', () => s.engine.cherryPick!(repo, c.sha), 'Cherry-pick hecho') },
    { label: 'Revertir commit', disabled: !s.caps.revert, onClick: () => s.run('Revirtiendo…', () => s.engine.revert!(repo, c.sha), 'Commit revertido') },
    { separator: true },
    { label: 'Reset soft aquí', onClick: () => reset(c, 'soft') },
    { label: 'Reset mixed aquí', onClick: () => reset(c, 'mixed') },
    { label: 'Reset hard aquí (descarta cambios)', danger: true, onClick: () => reset(c, 'hard') },
    { separator: true },
    { label: 'Copiar sha', onClick: () => navigator.clipboard?.writeText(c.sha) },
  ]
  const refMenu = (ref: string): MenuItem[] => {
    const name = ref.replace(/^HEAD -> /, '').replace(/^tag: /, '')
    const isTag = ref.startsWith('tag: ')
    const isCurrent = ref.startsWith('HEAD -> ')
    return [
      { label: `Checkout ${name}`, disabled: isCurrent, onClick: () => s.run('Checkout…', () => s.engine.checkout(repo, name), `Ahora en ${name}`) },
      { label: `Merge ${name} en ${st?.head ?? 'HEAD'}`, disabled: isCurrent, onClick: () => s.run('Merge…', () => s.engine.merge(repo, name), (r) => r || 'Merge hecho') },
      { label: `Rebase ${st?.head ?? 'HEAD'} sobre ${name}`, disabled: isCurrent || s.caps.engine === 'iso', onClick: () => s.run('Rebase…', () => s.engine.rebase(repo, name), 'Rebase hecho') },
      ...(!isTag && !name.includes('/') ? [{ label: `Crear PR desde ${name}`, onClick: () => nav(`/prs/new?head=${encodeURIComponent(name)}`) }] : []),
      { separator: true },
      isTag
        ? { label: `Borrar tag ${name}`, danger: true, onClick: () => s.run('Borrando tag…', () => s.engine.deleteTag(repo, name), 'Tag borrado') }
        : { label: `Borrar rama ${name}`, danger: true, disabled: isCurrent || name.includes('/'), onClick: () => confirm(`¿Borrar la rama ${name}?`) && s.run('Borrando…', () => s.engine.deleteBranch(repo, name, true), 'Rama borrada') },
    ]
  }
  const reset = (c: Commit, mode: 'soft' | 'mixed' | 'hard') => {
    if (mode === 'hard' && !confirm(`Reset hard a ${short(c.sha)}: se pierden los cambios sin commitear. ¿Seguir?`)) return
    s.run(`Reset ${mode}…`, () => s.engine.reset(repo, c.sha, mode), `${st?.head ?? 'HEAD'} ahora apunta a ${short(c.sha)}`)
  }
  const tagAt = (sha: string) => {
    const name = prompt('Nombre del tag (p. ej. v1.2.0)')
    if (!name) return
    const msg = prompt('Mensaje (vacío = tag liviano)') ?? ''
    s.run('Creando tag…', () => s.engine.createTag(repo, name.trim(), sha, msg || undefined), `Tag ${name} creado`)
  }

  const graphWidth = Math.min(layout.maxLanes, 14) * LANE + 16

  return (
    <>
      <main className="main">
        <div className="toolbar">
          <h1>Historial</h1>
          {(['all', 'current', 'task', 'mine'] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
              {{ all: 'Todas las ramas', current: 'Solo rama actual', task: 'Con tarea', mine: 'Mis commits' }[f]}
            </button>
          ))}
          <input className="input" style={{ width: 200, height: 32 }} placeholder="Buscar en mensajes" value={grep} onChange={(e) => setGrep(e.target.value)} />
          <span className="spacer" />
          <span className="small muted">{visible.length} commits</span>
        </div>

        {st?.operation && <OperationBanner />}

        <div className="card" style={{ overflowX: 'auto', flexShrink: 0 }}>
          {error && <div className="callout err" style={{ margin: 12 }}>{error}</div>}
          {!commits && !error && <Loading />}
          {commits && !visible.length && !wip && <Empty icon="commit" title="Sin commits todavía" />}
          {commits && (
            <div style={{ minWidth: 640 }}>
              <div className="table-head" style={{ paddingLeft: graphWidth + 8 }}>
                <span style={{ width: 170 }} className="hide-mobile">
                  Rama / versión
                </span>
                <span style={{ flex: 1 }}>Cambio</span>
                <span style={{ width: 96 }} className="hide-mobile">
                  Tarea
                </span>
                <span style={{ width: 28 }} />
                <span style={{ width: 80, textAlign: 'right' }}>Cuándo</span>
              </div>
              {wip > 0 && (
                <Link to="/changes" className="graph-row wip" style={{ paddingLeft: graphWidth + 8, textDecoration: 'none' }}>
                  <span style={{ width: 170 }} className="hide-mobile">
                    <span className="pill orange">sin commitear</span>
                  </span>
                  <span style={{ flex: 1 }}>
                    {wip} {wip === 1 ? 'archivo cambiado' : 'archivos cambiados'} en {st?.head ?? 'HEAD'} — ver y commitear
                  </span>
                </Link>
              )}
              <div className="graph-wrap">
                <GraphSvg rows={layout.rows} width={graphWidth} />
                {layout.rows.map((r) => {
                  const c = r.commit
                  const keys = findCardKeys(c.subject + ' ' + c.refs.join(' '))
                  const isHead = c.refs.some((x) => x.startsWith('HEAD'))
                  return (
                    <div
                      key={c.sha}
                      data-sha={c.sha}
                      className={`graph-row ${selected === c.sha ? 'sel' : ''}`}
                      style={{ paddingLeft: graphWidth + 8 }}
                      onClick={() => setSelected(c.sha)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        openMenu(e, commitMenu(c))
                      }}
                    >
                      <span className="refs hide-mobile" style={{ width: 170 }}>
                        {c.refs.slice(0, 3).map((ref) => (
                          <span
                            key={ref}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              openMenu(e, refMenu(ref))
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation()
                              const name = ref.replace(/^HEAD -> /, '')
                              if (!ref.startsWith('HEAD') && !ref.startsWith('tag: ')) s.run('Checkout…', () => s.engine.checkout(repo, name), `Ahora en ${name}`)
                            }}
                            title="Doble clic: checkout · clic derecho: merge, rebase, borrar"
                          >
                            <RefPill name={ref} />
                          </span>
                        ))}
                        {c.refs.length > 3 && <span className="small muted">+{c.refs.length - 3}</span>}
                      </span>
                      <CommitSubject subject={c.subject} bold={isHead} />
                      <span style={{ width: 96 }} className="hide-mobile">
                        {keys[0] ? (
                          <Link to={`/card/${keys[0]}`} onClick={(e) => e.stopPropagation()}>
                            {keys[0]}
                          </Link>
                        ) : (
                          <span style={{ color: 'var(--text-4)' }}>—</span>
                        )}
                      </span>
                      <Avatar name={c.author} size="xs" />
                      <span className="small muted" style={{ width: 80, textAlign: 'right' }}>
                        {ago(c.date)}
                      </span>
                    </div>
                  )
                })}
              </div>
              {commits.length >= max && (
                <div style={{ padding: 12, textAlign: 'center' }}>
                  <button className="btn secondary sm" onClick={() => setMax((m) => m + PAGE)}>
                    Cargar más
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
      {sel && <CommitDetail commit={sel} menu={commitMenu(sel)} onClose={() => setSelected(null)} />}
      {branchFrom && <NewBranchModal from={branchFrom} onClose={() => setBranchFrom(null)} />}
    </>
  )
}

function GraphSvg({ rows, width }: { rows: GraphRow[]; width: number }) {
  const x = (lane: number) => 8 + lane * LANE
  const height = rows.length * ROW
  const paths: React.ReactElement[] = []
  const dots: React.ReactElement[] = []
  rows.forEach((r, i) => {
    const y0 = i * ROW
    const ym = y0 + ROW / 2
    const y1 = y0 + ROW
    r.top.forEach((e, j) => {
      const d = e.fromLane === e.toLane ? `M${x(e.fromLane)} ${y0}V${ym}` : `M${x(e.fromLane)} ${y0}C${x(e.fromLane)} ${ym} ${x(e.toLane)} ${y0 + 4} ${x(e.toLane)} ${ym}`
      paths.push(<path key={`t${i}-${j}`} d={d} stroke={laneColor(e.color)} />)
    })
    r.bottom.forEach((e, j) => {
      const d = e.fromLane === e.toLane ? `M${x(e.fromLane)} ${ym}V${y1}` : `M${x(e.fromLane)} ${ym}C${x(e.fromLane)} ${y1 - 4} ${x(e.toLane)} ${ym} ${x(e.toLane)} ${y1}`
      paths.push(<path key={`b${i}-${j}`} d={d} stroke={laneColor(e.color)} />)
    })
    const head = r.commit.refs.some((ref) => ref.startsWith('HEAD'))
    const col = laneColor(r.color)
    if (head) {
      dots.push(<circle key={`d${i}`} cx={x(r.lane)} cy={ym} r={8} fill="var(--surface)" stroke={col} strokeWidth={3} />)
      dots.push(<circle key={`dd${i}`} cx={x(r.lane)} cy={ym} r={3.5} fill={col} />)
    } else if (r.isMerge) dots.push(<circle key={`d${i}`} cx={x(r.lane)} cy={ym} r={5.5} fill="var(--surface)" stroke={col} strokeWidth={2.5} />)
    else dots.push(<circle key={`d${i}`} cx={x(r.lane)} cy={ym} r={6} fill={col} stroke="var(--surface)" strokeWidth={2.5} />)
  })
  return (
    <svg className="graph-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'hidden' }}>
      <g fill="none" strokeWidth={2.5} strokeLinecap="round">
        {paths}
      </g>
      <g>{dots}</g>
    </svg>
  )
}

function CommitDetail({ commit, menu, onClose }: { commit: Commit; menu: MenuItem[]; onClose: () => void }) {
  const s = useStore()
  const openMenu = useMenu()
  const repo = s.current!.path
  const [files, setFiles] = useState<CommitFile[] | null>(null)
  const [diffFor, setDiffFor] = useState<CommitFile | null>(null)
  const [diff, setDiff] = useState('')
  const keys = findCardKeys(commit.subject + ' ' + commit.body + ' ' + commit.refs.join(' '))
  const coauthors = [...commit.body.matchAll(/Co-Authored-By:\s*([^<\n]+)/gi)].map((m) => m[1].trim())

  useEffect(() => {
    setFiles(null)
    s.engine.commitFiles(repo, commit.sha).then(setFiles).catch(() => setFiles([]))
  }, [commit.sha, repo, s.engine])

  useEffect(() => {
    if (!diffFor) return
    setDiff('')
    s.engine.diffFile(repo, { path: diffFor.path, sha: commit.sha }).then(setDiff).catch((e) => setDiff(String(e.message)))
  }, [diffFor, commit.sha, repo, s.engine])

  const adds = files?.reduce((n, f) => n + f.additions, 0) ?? 0
  const dels = files?.reduce((n, f) => n + f.deletions, 0) ?? 0
  const body = commit.body.replace(/\n*Co-Authored-By:.*$/gim, '').trim()

  return (
    <aside className="detail" aria-label="Detalle del commit">
      <div className="row small muted">
        <span className="mono" style={{ padding: '2px 6px', borderRadius: 4, background: 'var(--muted-bg)', color: 'var(--text)' }}>
          {short(commit.sha)}
        </span>
        {dateTime(commit.date)}
        <span className="spacer" />
        <button className="icon-btn" title="Copiar sha" onClick={() => navigator.clipboard?.writeText(commit.sha)}>
          <Icon name="copy" />
        </button>
        <button className="icon-btn" title="Cerrar" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      {commit.refs.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
          {commit.refs.map((r) => (
            <RefPill key={r} name={r} />
          ))}
        </div>
      )}
      <div className="col">
        <h2 style={{ fontSize: 18, lineHeight: '26px' }}>
          <CommitSubject subject={commit.subject} wrap />
        </h2>
        {body && <p style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: 'var(--text-2)', whiteSpace: 'pre-wrap' }}>{body}</p>}
      </div>
      {keys.length > 0 ? (
        <div className="callout info">
          <span className="small" style={{ fontWeight: 700 }}>
            Tarea vinculada
          </span>
          {keys.map((k) => (
            <Link key={k} to={`/card/${k}`} style={{ fontWeight: 700 }}>
              {k}
            </Link>
          ))}
        </div>
      ) : null}
      <div className="col" style={{ gap: 10 }}>
        <h3>Personas</h3>
        <div className="row">
          <Avatar name={commit.author} size="md" solid />
          <span className="col" style={{ gap: 0 }}>
            <b>{commit.author}</b>
            <span className="small muted">
              autor{coauthors.length ? ` · con ${coauthors.join(', ')} como coautor` : ''} · {commit.email}
            </span>
          </span>
        </div>
      </div>
      <div className="col" style={{ gap: 6 }}>
        <div className="row">
          <h3>{files ? `${files.length} ${files.length === 1 ? 'archivo cambiado' : 'archivos cambiados'}` : 'Archivos…'}</h3>
          <span className="spacer" />
          <span className="small">
            <b style={{ color: 'var(--green)' }}>+{adds}</b> <b style={{ color: 'var(--red)' }}>−{dels}</b>
          </span>
        </div>
        {files?.map((f) => (
          <div key={f.path} className="file-row" style={{ background: 'var(--surface-2)' }} onClick={() => setDiffFor(f)}>
            <FileStat code={f.status} />
            <span className="ellipsis" style={{ flex: 1 }}>
              <span className="muted">{f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/') + 1) : ''}</span>
              {f.path.split('/').pop()}
            </span>
            <span className="small muted">Ver diff</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 'auto', flexWrap: 'wrap' }}>
        {s.caps.cherryPick && (
          <button className="btn secondary sm" onClick={() => s.run('Cherry-pick…', () => s.engine.cherryPick!(repo, commit.sha), 'Cherry-pick hecho')}>
            Cherry-pick
          </button>
        )}
        {s.caps.revert && (
          <button className="btn secondary sm" onClick={() => s.run('Revirtiendo…', () => s.engine.revert!(repo, commit.sha), 'Commit revertido')}>
            Revertir
          </button>
        )}
        <button className="btn ghost sm" onClick={(e) => openMenu(e, menu)}>
          Más…
        </button>
      </div>
      {diffFor && (
        <Modal title={diffFor.path} wide onClose={() => setDiffFor(null)}>
          <DiffView diff={diff} path={diffFor.path} />
        </Modal>
      )}
    </aside>
  )
}

export function OperationBanner() {
  const s = useStore()
  const nav = useNavigate()
  const st = s.repoState!
  const conflicts = st.files.filter((f) => f.conflicted)
  const label = { merge: 'un merge', rebase: 'un rebase', 'cherry-pick': 'un cherry-pick', revert: 'un revert' }[st.operation!]
  return (
    <div className="callout">
      <b>Estás en medio de {label}</b>
      <span className="small">
        {conflicts.length ? `${conflicts.length} archivo(s) con conflicto. Resuélvelos y continúa.` : 'Sin conflictos pendientes: puedes continuar.'}
      </span>
      <div className="row">
        {conflicts.length > 0 && (
          <button className="btn primary sm" onClick={() => nav('/conflicts')}>
            Resolver conflictos
          </button>
        )}
        <button className="btn secondary sm" disabled={conflicts.length > 0} onClick={() => s.run('Continuando…', () => s.engine.continueOperation(s.current!.path), 'Listo')}>
          Continuar
        </button>
        <button className="btn danger sm" onClick={() => s.run('Abortando…', () => s.engine.abortOperation(s.current!.path), 'Operación abortada')}>
          Abortar
        </button>
      </div>
    </div>
  )
}
