import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Branch } from '../lib/git'
import type { PullRequest } from '../lib/hosting'
import { findCardKeys } from '../lib/cards'
import { Icon } from '../ui/Icon'
import { Loading, PRStatePill } from '../ui/misc'
import { ago } from '../ui/format'
import { useMenu, type MenuItem } from '../ui/Menu'
import { NewBranchModal } from './NewBranchModal'

export function Branches() {
  const s = useStore()
  const nav = useNavigate()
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
  const head = s.repoState?.head

  const menu = (b: Branch): MenuItem[] => {
    const name = b.name
    const local = !b.remote
    return [
      { label: 'Checkout', disabled: b.current, onClick: () => s.run('Checkout…', () => s.engine.checkout(repo, name), `Ahora en ${name}`) },
      { label: `Merge en ${head}`, disabled: b.current || !head, onClick: () => s.run('Merge…', () => s.engine.merge(repo, name), (r) => r || 'Merge hecho') },
      { label: `Merge en ${head} (--no-ff)`, disabled: b.current || !head, onClick: () => s.run('Merge…', () => s.engine.merge(repo, name, { noFf: true }), 'Merge hecho') },
      { label: `Rebase ${head} sobre ${name}`, disabled: b.current || s.caps.engine === 'iso', onClick: () => s.run('Rebase…', () => s.engine.rebase(repo, name), 'Rebase hecho') },
      { separator: true },
      ...(local
        ? [
            { label: b.upstream ? 'Push' : 'Publicar (push -u)', onClick: () => s.run('Push…', () => s.engine.push(repo, { branch: name, setUpstream: !b.upstream, auth: s.authFor() }), 'Push listo') },
            { label: 'Push --force-with-lease', onClick: () => confirm(`¿Forzar push de ${name}?`) && s.run('Push forzado…', () => s.engine.push(repo, { branch: name, force: true, auth: s.authFor() }), 'Push forzado listo') },
            { label: 'Crear pull request', onClick: () => nav(`/prs/new?head=${encodeURIComponent(name)}`) },
            {
              label: 'Renombrar…',
              onClick: () => {
                const to = prompt('Nuevo nombre', name)
                if (to && to !== name) s.run('Renombrando…', () => s.engine.renameBranch(repo, name, to.trim()), 'Rama renombrada')
              },
            },
            { separator: true },
            { label: 'Borrar rama local', danger: true, disabled: b.current, onClick: () => confirm(`¿Borrar ${name}?`) && s.run('Borrando…', () => s.engine.deleteBranch(repo, name, true), 'Rama borrada') },
          ]
        : [
            {
              label: 'Borrar en el remoto',
              danger: true,
              onClick: () => {
                const [remote, ...rest] = name.split('/')
                if (confirm(`¿Borrar ${rest.join('/')} en ${remote}? Afecta a todo el equipo.`))
                  s.run('Borrando en el remoto…', () => s.engine.deleteRemoteBranch(repo, remote, rest.join('/'), s.authFor()), 'Rama remota borrada')
              },
            },
          ]),
    ]
  }

  const row = (b: Branch) => {
    const key = findCardKeys(b.name)[0]
    const pr = prFor(b.name)
    return (
      <div
        key={b.name}
        className={`list-row ${b.current ? 'sel' : ''}`}
        onDoubleClick={() => !b.current && s.run('Checkout…', () => s.engine.checkout(repo, b.name), `Ahora en ${b.name}`)}
        onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu(b)))}
      >
        <Icon name="branch" />
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
          <span className="row" style={{ gap: 6 }}>
            <b className="ellipsis" style={{ color: 'var(--heading)' }}>
              {b.name}
            </b>
            {b.current && <span className="pill navy">actual</span>}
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
            <span className="pill yellow">sin publicar</span>
          ) : b.ahead || b.behind ? (
            <span>
              {b.ahead > 0 && <b style={{ color: 'var(--blue)' }}>↑{b.ahead} </b>}
              {b.behind > 0 && <b style={{ color: 'var(--orange-4)' }}>↓{b.behind}</b>}
              <span className="muted"> vs {b.upstream}</span>
            </span>
          ) : (
            <span className="muted">al día</span>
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
        <h1>Ramas</h1>
        <input className="input" style={{ width: 240, height: 32 }} placeholder="Filtrar ramas" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button className="btn secondary sm" onClick={() => s.run('Fetch…', () => s.engine.fetch(repo, { auth: s.authFor() }), 'Fetch listo')}>
          <Icon name="fetch" /> Fetch
        </button>
        <button className="btn primary sm" onClick={() => setNewBranch(true)}>
          <Icon name="plus" /> Nueva rama
        </button>
      </div>
      {!list ? (
        <Loading />
      ) : (
        <>
          <div className="card">
            <div className="table-head">
              <span style={{ flex: 1, paddingLeft: 28 }}>Locales · {local.length}</span>
              <span style={{ width: 100 }} className="hide-mobile">Tarea</span>
              <span style={{ width: 130 }} className="hide-mobile">Estado</span>
              <span style={{ width: 110 }} className="hide-mobile">PR</span>
              <span style={{ width: 32 }} />
            </div>
            {local.map(row)}
          </div>
          <div className="card">
            <div className="table-head" style={{ cursor: 'pointer' }} onClick={() => setShowRemote((v) => !v)}>
              <Icon name={showRemote ? 'chevron' : 'right'} />
              <span style={{ flex: 1 }}>Remotas · {remote.length}</span>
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
    const name = prompt('Nombre del remoto (p. ej. upstream)')
    if (!name) return
    const url = prompt('URL')
    if (!url) return
    s.run('Agregando remoto…', () => s.engine.addRemote(repo, name.trim(), url.trim()), 'Remoto agregado')
  }
  return (
    <div className="card">
      <div className="table-head">
        <span style={{ flex: 1 }}>Remotos · {remotes.length}</span>
        <button className="btn ghost sm" onClick={add}>
          <Icon name="plus" /> Agregar
        </button>
      </div>
      {remotes.map((r) => (
        <div key={r.name} className="list-row" style={{ cursor: 'default' }}>
          <Icon name="cloud" />
          <b style={{ width: 100 }}>{r.name}</b>
          <span className="ellipsis muted" style={{ flex: 1 }}>
            {r.url}
          </span>
          <button className="icon-btn" title="Quitar remoto" onClick={() => confirm(`¿Quitar el remoto ${r.name}?`) && s.run('Quitando…', () => s.engine.removeRemote(repo, r.name), 'Remoto quitado')}>
            <Icon name="trash" />
          </button>
        </div>
      ))}
    </div>
  )
}
