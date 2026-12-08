import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Commit, CommitFile, RebaseStep } from '../lib/git'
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
import { Changes } from './Changes'
import { t, tn } from '../lib/i18n'

const ROW = 36
const LANE = 16

type Filter = 'all' | 'current' | 'task' | 'mine'

// Commits por carga: la primera sale rápido y «Cargar más» suma otra página.
const PAGE = 100
// Commits de historia que baja «Cargar más historia» en un clon superficial (celular).
const DEEPEN = 200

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
  // ⌘/Ctrl+clic suma o quita commits; ⇧+clic marca un rango. Con 2 o más se puede hacer squash.
  const [picked, setPicked] = useState<string[]>([])
  const [squashOpen, setSquashOpen] = useState(false)
  const [shallow, setShallow] = useState(false)
  // ?sha=… (clic en una rama de la barra lateral): selecciona ese commit y lo trae a la vista.
  const [params, setParams] = useSearchParams()
  const wanted = params.get('sha')
  // ?wip=1: cambios sin commit (lo que antes era la pestaña Changes) a la derecha del historial.
  const wipOpen = params.get('wip') === '1'
  const setWipOpen = (v: boolean) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (v) n.set('wip', '1')
    else n.delete('wip')
    n.delete('sha')
    return n
  }, { replace: true })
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
    setPicked([])
    s.engine.isShallow?.(repo).then(setShallow).catch(() => setShallow(false))
  }, [repo, s.engine, s.version])

  useEffect(() => {
    let cancel = false
    setError(null)
    const timer = setTimeout(() => {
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
      clearTimeout(timer)
    }
  }, [repo, s.engine, s.version, max, filter, grep, me])

  const visible = useMemo(() => {
    if (!commits) return []
    if (filter === 'task') return commits.filter((c) => findCardKeys(c.subject + ' ' + c.refs.join(' ')).length)
    return commits
  }, [commits, filter])
  const layout = useMemo(() => layoutGraph(visible), [visible])
  const sel = visible.find((c) => c.sha === selected) ?? null
  const pickedCommits = visible.filter((c) => picked.includes(c.sha))
  const onRowClick = (e: React.MouseEvent, c: Commit) => {
    if (wipOpen) setWipOpen(false)
    if (e.metaKey || e.ctrlKey) {
      // primer ⌘+clic: el commit que estaba abierto entra también en la selección
      const base = picked.length ? picked : selected && selected !== c.sha ? [selected] : []
      const next = base.includes(c.sha) ? base.filter((x) => x !== c.sha) : [...base, c.sha]
      setPicked(next)
      setSelected(next.length === 1 ? next[0] : null)
      return
    }
    if (e.shiftKey && (selected || picked.length)) {
      const anchor = picked[picked.length - 1] ?? selected!
      const a = visible.findIndex((x) => x.sha === anchor)
      const b = visible.findIndex((x) => x.sha === c.sha)
      if (a >= 0 && b >= 0) {
        const range = visible.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.sha)
        setPicked([...new Set([...picked, ...range])])
        setSelected(null)
        return
      }
    }
    setPicked([])
    setSelected(c.sha)
  }
  const st = s.repoState
  const wip = st?.files.length ?? 0

  const commitMenu = (c: Commit): MenuItem[] => [
    { label: t('Check out this commit'), onClick: () => s.run(t('Checkout…'), () => s.engine.checkout(repo, c.sha), t('HEAD at {sha}', { sha: short(c.sha) })) },
    { label: t('Create branch here…'), onClick: () => setBranchFrom(c.sha) },
    { label: t('Create tag here…'), onClick: () => tagAt(c.sha) },
    { separator: true },
    { label: t('Cherry-pick onto current branch'), disabled: !s.caps.cherryPick, onClick: () => s.run(t('Cherry-pick…'), () => s.engine.cherryPick!(repo, c.sha), t('Cherry-pick done')) },
    { label: t('Revert commit'), disabled: !s.caps.revert, onClick: () => s.run(t('Reverting…'), () => s.engine.revert!(repo, c.sha), t('Commit reverted')) },
    { separator: true },
    { label: t('Soft reset here'), onClick: () => reset(c, 'soft') },
    { label: t('Mixed reset here'), onClick: () => reset(c, 'mixed') },
    { label: t('Hard reset here (discards changes)'), danger: true, onClick: () => reset(c, 'hard') },
    { separator: true },
    { label: t('Copy sha'), onClick: () => navigator.clipboard?.writeText(c.sha) },
  ]
  const refMenu = (ref: string): MenuItem[] => {
    const name = ref.replace(/^HEAD -> /, '').replace(/^tag: /, '')
    const isTag = ref.startsWith('tag: ')
    const isCurrent = ref.startsWith('HEAD -> ')
    return [
      { label: t('Checkout {name}', { name }), disabled: isCurrent, onClick: () => s.run(t('Checkout…'), () => s.engine.checkout(repo, name), t('Now on {branch}', { branch: name })) },
      { label: t('Merge {name} into {head}', { name, head: st?.head ?? 'HEAD' }), disabled: isCurrent, onClick: () => s.run(t('Merge…'), () => s.engine.merge(repo, name), (r) => r || t('Merge done')) },
      { label: t('Rebase {head} onto {name}', { head: st?.head ?? 'HEAD', name }), disabled: isCurrent || s.caps.engine === 'iso', onClick: () => s.run(t('Rebase…'), () => s.engine.rebase(repo, name), t('Rebase done')) },
      ...(!isTag && !name.includes('/') ? [{ label: t('Create PR from {name}', { name }), onClick: () => nav(`/prs/new?head=${encodeURIComponent(name)}`) }] : []),
      { separator: true },
      isTag
        ? { label: t('Delete tag {name}', { name }), danger: true, onClick: () => s.run(t('Deleting tag…'), () => s.engine.deleteTag(repo, name), t('Tag deleted')) }
        : { label: t('Delete branch {name}', { name }), danger: true, disabled: isCurrent || name.includes('/'), onClick: () => confirm(t('Delete branch {name}?', { name })) && s.run(t('Deleting…'), () => s.engine.deleteBranch(repo, name, true), t('Branch deleted')) },
    ]
  }
  const reset = (c: Commit, mode: 'soft' | 'mixed' | 'hard') => {
    if (mode === 'hard' && !confirm(t('Hard reset to {sha}: uncommitted changes will be lost. Continue?', { sha: short(c.sha) }))) return
    s.run(t('Reset {mode}…', { mode }), () => s.engine.reset(repo, c.sha, mode), t('{head} now points to {sha}', { head: st?.head ?? 'HEAD', sha: short(c.sha) }))
  }
  const tagAt = (sha: string) => {
    const name = prompt(t('Tag name (e.g. v1.2.0)'))
    if (!name) return
    const msg = prompt(t('Message (empty = lightweight tag)')) ?? ''
    s.run(t('Creating tag…'), () => s.engine.createTag(repo, name.trim(), sha, msg || undefined), t('Tag {name} created', { name }))
  }

  const graphWidth = Math.min(layout.maxLanes, 14) * LANE + 16

  const content = (
    <>
        <div className="toolbar">
          <h1>{t('History')}</h1>
          {(['all', 'current', 'task', 'mine'] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
              {{ all: t('All branches'), current: t('Current branch only'), task: t('With task'), mine: t('My commits') }[f]}
            </button>
          ))}
          <input className="input" style={{ width: 200, height: 32 }} placeholder={t('Search messages')} value={grep} onChange={(e) => setGrep(e.target.value)} />
          <span className="spacer" />
          <span className="small muted">{tn(visible.length, '{n} commit', '{n} commits')}</span>
        </div>

        {st?.operation && <OperationBanner />}

        <div className="card" style={{ overflowX: 'auto', flexShrink: 0 }}>
          {error && <div className="callout err" style={{ margin: 12 }}>{error}</div>}
          {!commits && !error && <Loading />}
          {commits && !visible.length && !wip && <Empty icon="commit" title={t('No commits yet')} />}
          {commits && (
            <div style={{ minWidth: 640 }}>
              <div className="table-head" style={{ paddingLeft: graphWidth + 8 }}>
                <span style={{ width: 170 }} className="hide-mobile">
                  {t('Branch / version')}
                </span>
                <span style={{ flex: 1 }}>{t('Change')}</span>
                <span style={{ width: 96 }} className="hide-mobile">
                  {t('Task')}
                </span>
                <span style={{ width: 28 }} />
                <span style={{ width: 80, textAlign: 'right' }}>{t('When')}</span>
              </div>
              {wip > 0 && (
                <div className={`graph-row wip ${wipOpen ? 'sel' : ''}`} style={{ paddingLeft: graphWidth + 8, cursor: 'pointer' }} onClick={() => (setSelected(null), setWipOpen(true))}>
                  <span style={{ width: 170 }} className="hide-mobile">
                    <span className="pill orange">{t('uncommitted')}</span>
                  </span>
                  <span style={{ flex: 1 }}>
                    {tn(wip, '{n} changed file on {branch} — view and commit', '{n} changed files on {branch} — view and commit', { branch: st?.head ?? 'HEAD' })}
                  </span>
                </div>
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
                      className={`graph-row ${selected === c.sha || picked.includes(c.sha) ? 'sel' : ''}`}
                      style={{ paddingLeft: graphWidth + 8 }}
                      onMouseDown={(e) => (e.shiftKey || e.metaKey || e.ctrlKey) && e.preventDefault()}
                      onClick={(e) => onRowClick(e, c)}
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
                              if (!ref.startsWith('HEAD') && !ref.startsWith('tag: ')) s.run(t('Checkout…'), () => s.engine.checkout(repo, name), t('Now on {branch}', { branch: name }))
                            }}
                            title={t('Double-click: checkout · right-click: merge, rebase, delete')}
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
              {commits.length >= max ? (
                <div style={{ padding: 12, textAlign: 'center' }}>
                  <button className="btn secondary sm" onClick={() => setMax((m) => m + PAGE)}>
                    {t('Load more')}
                  </button>
                </div>
              ) : (
                shallow &&
                s.engine.deepen && (
                  <div style={{ padding: 12, textAlign: 'center' }}>
                    <p className="small muted" style={{ margin: '0 0 8px' }}>
                      {t('This copy only has the latest history, to keep large repositories light.')}
                    </p>
                    <button
                      className="btn secondary sm"
                      onClick={() => s.run(t('Downloading older history…'), () => s.engine.deepen!(repo, DEEPEN, s.authFor()), t('Older history downloaded'))}
                    >
                      {tn(DEEPEN, 'Load {n} older commit', 'Load {n} older commits')}
                    </button>
                  </div>
                )
              )}
            </div>
          )}
        </div>
    </>
  )

  return (
    <>
      {wipOpen ? (
        <Changes embedded onExit={() => setWipOpen(false)}>
          {content}
        </Changes>
      ) : (
        <main className="main">{content}</main>
      )}
      {picked.length > 1 && !wipOpen ? (
        <MultiDetail commits={pickedCommits} onSquash={() => setSquashOpen(true)} onClear={() => setPicked([])} />
      ) : (
        sel && !wipOpen && <CommitDetail commit={sel} menu={commitMenu(sel)} onClose={() => setSelected(null)} />
      )}
      {squashOpen && (
        <SquashModal
          picked={picked}
          onClose={() => setSquashOpen(false)}
          onDone={() => {
            setSquashOpen(false)
            setPicked([])
          }}
        />
      )}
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
    <aside className="detail" aria-label={t('Commit details')}>
      <div className="row small muted">
        <span className="mono" style={{ padding: '2px 6px', borderRadius: 4, background: 'var(--muted-bg)', color: 'var(--text)' }}>
          {short(commit.sha)}
        </span>
        {dateTime(commit.date)}
        <span className="spacer" />
        <button className="icon-btn" title={t('Copy sha')} onClick={() => navigator.clipboard?.writeText(commit.sha)}>
          <Icon name="copy" />
        </button>
        <button className="icon-btn" title={t('Close')} onClick={onClose}>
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
            {t('Linked task')}
          </span>
          {keys.map((k) => (
            <Link key={k} to={`/card/${k}`} style={{ fontWeight: 700 }}>
              {k}
            </Link>
          ))}
        </div>
      ) : null}
      <div className="col" style={{ gap: 10 }}>
        <h3>{t('People')}</h3>
        <div className="row">
          <Avatar name={commit.author} size="md" solid />
          <span className="col" style={{ gap: 0 }}>
            <b>{commit.author}</b>
            <span className="small muted">
              {t('author')}{coauthors.length ? ` · ${t('with {names} as co-author', { names: coauthors.join(', ') })}` : ''} · {commit.email}
            </span>
          </span>
        </div>
      </div>
      <div className="col" style={{ gap: 6 }}>
        <div className="row">
          <h3>{files ? tn(files.length, '{n} changed file', '{n} changed files') : t('Files…')}</h3>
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
            <span className="small muted">{t('View diff')}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 'auto', flexWrap: 'wrap' }}>
        {s.caps.cherryPick && (
          <button className="btn secondary sm" onClick={() => s.run(t('Cherry-pick…'), () => s.engine.cherryPick!(repo, commit.sha), t('Cherry-pick done'))}>
            {t('Cherry-pick')}
          </button>
        )}
        {s.caps.revert && (
          <button className="btn secondary sm" onClick={() => s.run(t('Reverting…'), () => s.engine.revert!(repo, commit.sha), t('Commit reverted'))}>
            {t('Revert')}
          </button>
        )}
        <button className="btn ghost sm" onClick={(e) => openMenu(e, menu)}>
          {t('More…')}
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
  const label = { merge: t("You're in the middle of a merge"), rebase: t("You're in the middle of a rebase"), 'cherry-pick': t("You're in the middle of a cherry-pick"), revert: t("You're in the middle of a revert") }[st.operation!]
  return (
    <div className="callout">
      <b>{label}</b>
      <span className="small">
        {conflicts.length ? tn(conflicts.length, '{n} file with conflicts. Resolve them and continue.', '{n} files with conflicts. Resolve them and continue.') : t('No pending conflicts: you can continue.')}
      </span>
      <div className="row">
        {conflicts.length > 0 && (
          <button className="btn primary sm" onClick={() => nav('/conflicts')}>
            {t('Resolve conflicts')}
          </button>
        )}
        <button className="btn secondary sm" disabled={conflicts.length > 0} onClick={() => s.run(t('Continuing…'), () => s.engine.continueOperation(s.current!.path), t('Done'))}>
          {t('Continue')}
        </button>
        <button className="btn danger sm" onClick={() => s.run(t('Aborting…'), () => s.engine.abortOperation(s.current!.path), t('Operation aborted'))}>
          {t('Abort')}
        </button>
      </div>
    </div>
  )
}

// ---------- multiselección y squash ----------

interface SquashPlan {
  base: string
  steps: RebaseStep[]
  ordered: Commit[] // seleccionados, del más viejo al más nuevo
  published: boolean
}

/** Valida la selección contra la línea de HEAD (primer padre) y arma el rebase interactivo. */
async function planSquash(s: ReturnType<typeof useStore>, repo: string, picked: string[]): Promise<SquashPlan> {
  const log = await s.engine.log(repo, { ref: 'HEAD', all: false, maxCount: 2000 })
  const bySha = new Map(log.map((c) => [c.sha, c]))
  const chain: Commit[] = []
  for (let c = log[0]; c && chain.length < 2000; c = bySha.get(c.parents[0])!) chain.push(c)
  const idx = picked.map((sha) => chain.findIndex((c) => c.sha === sha))
  if (idx.some((i) => i < 0)) throw new Error(t('Only commits of the current branch can be squashed. Check out the branch first.'))
  const lo = Math.min(...idx)
  const hi = Math.max(...idx)
  if (hi - lo + 1 !== picked.length) throw new Error(t('Select consecutive commits (no gaps between them).'))
  if (chain.slice(0, hi + 1).some((c) => c.parents.length > 1)) throw new Error(t('There is a merge commit between the selection and HEAD; squash those commits on a branch without merges.'))
  const oldest = chain[hi]
  if (!oldest.parents[0]) throw new Error(t("The repository's first commit can't be squashed."))
  const pickedSet = new Set(picked)
  let first = true
  const steps: RebaseStep[] = chain
    .slice(0, hi + 1)
    .reverse()
    .map((c) => {
      if (!pickedSet.has(c.sha)) return { action: 'pick', sha: c.sha, subject: c.subject }
      const action = first ? 'pick' : 'squash'
      first = false
      return { action, sha: c.sha, subject: c.subject }
    })
  const st = s.repoState
  return {
    base: oldest.parents[0],
    steps,
    ordered: chain.slice(lo, hi + 1).reverse(),
    published: !!st?.upstream && hi >= (st?.ahead ?? 0),
  }
}

function MultiDetail({ commits, onSquash, onClear }: { commits: Commit[]; onSquash: () => void; onClear: () => void }) {
  const s = useStore()
  return (
    <aside className="detail" aria-label={t('Selected commits')}>
      <div className="row">
        <h2 style={{ flex: 1, margin: 0 }}>{tn(commits.length, '{n} commit selected', '{n} commits selected')}</h2>
        <button className="icon-btn" title={t('Clear selection')} onClick={onClear}>
          <Icon name="x" />
        </button>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        {commits.map((c) => (
          <div key={c.sha} className="list-row">
            <span className="mono small muted">{short(c.sha)}</span>
            <span className="ellipsis" style={{ flex: 1 }}>{c.subject}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
        <button className="btn primary sm" disabled={!s.caps.rebaseInteractive} title={s.caps.rebaseInteractive ? undefined : t('Squash is available in Gitos for desktop.')} onClick={onSquash}>
          <Icon name="merge" /> {tn(commits.length, 'Squash {n} commit', 'Squash {n} commits')}
        </button>
        <button className="btn ghost sm" onClick={onClear}>
          {t('Clear selection')}
        </button>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>{t('⌘/Ctrl+click adds or removes a commit; ⇧+click selects a range.')}</p>
    </aside>
  )
}

function SquashModal({ picked, onClose, onDone }: { picked: string[]; onClose: () => void; onDone: () => void }) {
  const s = useStore()
  const repo = s.current!.path
  const [plan, setPlan] = useState<SquashPlan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  useEffect(() => {
    planSquash(s, repo, picked)
      .then((p) => {
        setPlan(p)
        setMessage(p.ordered.map((c) => [c.subject, c.body].filter(Boolean).join('\n\n')).join('\n\n'))
      })
      .catch((e) => setError(e.message))
  }, []) // eslint-disable-line
  const dirty = (s.repoState?.files.length ?? 0) > 0
  const go = async () => {
    if (!plan || !message.trim()) return
    const steps = plan.steps.map((st) => (st.action === 'squash' && !plan.steps.slice(0, plan.steps.indexOf(st)).some((x) => x.action === 'squash') ? { ...st, message: message.trim() + '\n' } : st))
    const ok = await s.run(t('Squashing…'), () => s.engine.rebaseInteractive!(repo, plan.base, steps), tn(plan.ordered.length, '{n} commit squashed into one', '{n} commits squashed into one'))
    if (ok !== undefined) onDone()
  }
  return (
    <Modal
      title={tn(picked.length, 'Squash {n} commit', 'Squash {n} commits')}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={!plan || dirty || !message.trim()} onClick={go}>
            {t('Squash')}
          </button>
        </>
      }
    >
      {error ? (
        <div className="callout err small">{error}</div>
      ) : !plan ? (
        <Loading />
      ) : (
        <>
          {dirty && <div className="callout err small">{t('You have uncommitted changes: commit or stash them before squashing.')}</div>}
          {plan.published && (
            <div className="callout warn small">{t('Some of these commits are already pushed. After squashing you will need to force push, which rewrites the remote branch.')}</div>
          )}
          <p className="small muted">{t('These commits become one, in their place in the history. Edit the message of the new commit:')}</p>
          <textarea className="input mono" style={{ width: '100%', minHeight: 200 }} value={message} onChange={(e) => setMessage(e.target.value)} />
        </>
      )}
    </Modal>
  )
}
