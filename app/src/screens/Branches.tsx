import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Branch } from '../lib/git'
import type { PullRequest } from '../lib/hosting'
import { findCardKeys } from '../lib/cards'
import { Icon } from '../ui/Icon'
import { Loading, PRStatePill } from '../ui/misc'
import { ago } from '../ui/format'
import { useMenu } from '../ui/Menu'
import { useBranchMenu } from './branchMenu'
import { NewBranchModal } from './NewBranchModal'
import { t } from '../lib/i18n'

export function Branches() {
  const s = useStore()
  const openMenu = useMenu()
  const repo = s.current!.path
  const [list, setList] = useState<Branch[] | null>(null)
  const [prs, setPrs] = useState<PullRequest[]>([])
  const [q, setQ] = useState('')
  const [showRemote, setShowRemote] = useState(false)
  const [newBranch, setNewBranch] = useState(false)

  useEffect(() => {
    s.engine.branches(repo).then(setList).catch((e) => s.toast(e.message, 'error'))
  }, [repo, s.engine, s.version]) // eslint-disable-line
  useEffect(() => {
    s.hosting?.provider.listPRs(s.hosting.fullName, 'all').then(setPrs).catch(() => setPrs([]))
  }, [s.hosting])

  const prFor = (name: string) => prs.find((p) => p.head === name.replace(/^[^/]+\//, '') && (p.state === 'open' || p.state === 'draft')) ?? prs.find((p) => p.head === name.replace(/^[^/]+\//, ''))
  const filtered = useMemo(() => (list ?? []).filter((b) => b.name.toLowerCase().includes(q.toLowerCase())), [list, q])
  const local = filtered.filter((b) => !b.remote).sort((a, b) => Number(b.current) - Number(a.current) || b.date - a.date)
  const remote = filtered.filter((b) => b.remote).sort((a, b) => b.date - a.date)

  const menu = useBranchMenu()

  const row = (b: Branch) => {
    const key = findCardKeys(b.name)[0]
    const pr = prFor(b.name)
    return (
      <div
        key={b.name}
        className={`list-row ${b.current ? 'sel' : ''}`}
        onDoubleClick={() => !b.current && s.run(t('Checkout…'), () => s.engine.checkout(repo, b.name), t('Now on {branch}', { branch: b.name }))}
        onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu(b)))}
      >
        <Icon name="branch" />
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
          <span className="row" style={{ gap: 6 }}>
            <b className="ellipsis" style={{ color: 'var(--heading)' }}>
              {b.name}
            </b>
            {b.current && <span className="pill navy">{t('current')}</span>}
          </span>
          <span className="small muted ellipsis">
            {b.subject} · {ago(b.date)}
          </span>
        </div>
        <span style={{ width: 100 }} className="hide-mobile">
          {key ? <Link to={`/card/${key}`}>{key}</Link> : <span style={{ color: 'var(--text-4)' }}>—</span>}
        </span>
        <span style={{ width: 130 }} className="small hide-mobile">
          {b.remote ? (
            ''
          ) : !b.upstream ? (
            <span className="pill yellow">{t('unpublished')}</span>
          ) : b.ahead || b.behind ? (
            <span>
              {b.ahead > 0 && <b style={{ color: 'var(--blue)' }}>↑{b.ahead} </b>}
              {b.behind > 0 && <b style={{ color: 'var(--orange-4)' }}>↓{b.behind}</b>}
              <span className="muted"> {t('vs {upstream}', { upstream: b.upstream })}</span>
            </span>
          ) : (
            <span className="muted">{t('up to date')}</span>
          )}
        </span>
        <span style={{ width: 110 }} className="hide-mobile">
          {pr ? (
            <Link to={`/prs/${pr.number}`} className="row" style={{ gap: 4 }}>
              #{pr.number} <PRStatePill state={pr.state} />
            </Link>
          ) : null}
        </span>
        <button className="icon-btn" onClick={(e) => openMenu(e, menu(b))}>
          <Icon name="more" />
        </button>
      </div>
    )
  }

  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Branches')}</h1>
        <input className="input" style={{ width: 240, height: 32 }} placeholder={t('Filter branches')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button className="btn secondary sm" onClick={() => s.run(t('Fetch…'), () => s.engine.fetch(repo, { auth: s.authFor() }), t('Fetch done'))}>
          <Icon name="fetch" /> Fetch
        </button>
        <button className="btn primary sm" onClick={() => setNewBranch(true)}>
          <Icon name="plus" /> {t('New branch')}
        </button>
      </div>
      {!list ? (
        <Loading />
      ) : (
        <>
          <div className="card">
            <div className="table-head">
              <span style={{ flex: 1, paddingLeft: 28 }}>{t('Local · {n}', { n: local.length })}</span>
              <span style={{ width: 100 }} className="hide-mobile">{t('Task')}</span>
              <span style={{ width: 130 }} className="hide-mobile">{t('Status')}</span>
              <span style={{ width: 110 }} className="hide-mobile">PR</span>
              <span style={{ width: 32 }} />
            </div>
            {local.map(row)}
          </div>
          <div className="card">
            <div className="table-head" style={{ cursor: 'pointer' }} onClick={() => setShowRemote((v) => !v)}>
              <Icon name={showRemote ? 'chevron' : 'right'} />
              <span style={{ flex: 1 }}>{t('Remote · {n}', { n: remote.length })}</span>
            </div>
            {showRemote && remote.map(row)}
          </div>
          <Remotes />
        </>
      )}
      {newBranch && <NewBranchModal onClose={() => setNewBranch(false)} />}
    </main>
  )
}

function Remotes() {
  const s = useStore()
  const repo = s.current!.path
  const remotes = s.repoState?.remotes ?? []
  const add = () => {
    const name = prompt(t('Remote name (e.g. upstream)'))
    if (!name) return
    const url = prompt('URL')
    if (!url) return
    s.run(t('Adding remote…'), () => s.engine.addRemote(repo, name.trim(), url.trim()), t('Remote added'))
  }
  return (
    <div className="card">
      <div className="table-head">
        <span style={{ flex: 1 }}>{t('Remotes · {n}', { n: remotes.length })}</span>
        <button className="btn ghost sm" onClick={add}>
          <Icon name="plus" /> {t('Add')}
        </button>
      </div>
      {remotes.map((r) => (
        <div key={r.name} className="list-row" style={{ cursor: 'default' }}>
          <Icon name="cloud" />
          <b style={{ width: 100 }}>{r.name}</b>
          <span className="ellipsis muted" style={{ flex: 1 }}>
            {r.url}
          </span>
          <button className="icon-btn" title={t('Remove remote')} onClick={() => confirm(t('Remove remote {name}?', { name: r.name })) && s.run(t('Removing…'), () => s.engine.removeRemote(repo, r.name), t('Remote removed'))}>
            <Icon name="trash" />
          </button>
        </div>
      ))}
    </div>
  )
}
