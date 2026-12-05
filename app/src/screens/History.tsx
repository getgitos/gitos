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
import { Changes } from './Changes'
import { t, tn } from '../lib/i18n'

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
                      className={`graph-row ${selected === c.sha ? 'sel' : ''}`}
                      style={{ paddingLeft: graphWidth + 8 }}
                      onClick={() => {
                        if (wipOpen) setWipOpen(false)
                        setSelected(c.sha)
                      }}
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
              {commits.length >= max && (
                <div style={{ padding: 12, textAlign: 'center' }}>
                  <button className="btn secondary sm" onClick={() => setMax((m) => m + PAGE)}>
                    {t('Load more')}
                  </button>
                </div>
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
      {sel && !wipOpen && <CommitDetail commit={sel} menu={commitMenu(sel)} onClose={() => setSelected(null)} />}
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
