// Barra lateral del repo al estilo de los clientes git de escritorio: ramas locales,
// remotos, worktrees, stashes y tags en árbol (las ramas con "/" se agrupan en carpetas).
// Clic: muestra el commit en el historial. Doble clic: checkout. Clic derecho o «…»: acciones.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Branch, Remote, Stash, Tag, Worktree } from '../lib/git'
import { load, save } from '../lib/prefs'
import { Icon } from './Icon'
import { useMenu, type MenuItem } from './Menu'
import { useBranchMenu } from '../screens/branchMenu'

type Leaf<T> = { kind: 'leaf'; label: string; item: T }
type Folder<T> = { kind: 'folder'; label: string; path: string; children: Node<T>[] }
type Node<T> = Leaf<T> | Folder<T>

function tree<T>(items: T[], nameOf: (t: T) => string, base: string): Node<T>[] {
  const root: Folder<T> = { kind: 'folder', label: '', path: base, children: [] }
  for (const it of items) {
    const parts = nameOf(it).split('/')
    let dir = root
    for (const p of parts.slice(0, -1)) {
      let next = dir.children.find((c): c is Folder<T> => c.kind === 'folder' && c.label === p)
      if (!next) {
        next = { kind: 'folder', label: p, path: `${dir.path}/${p}`, children: [] }
        dir.children.push(next)
      }
      dir = next
    }
    dir.children.push({ kind: 'leaf', label: parts[parts.length - 1], item: it })
  }
  const sort = (n: Node<T>[]): Node<T>[] =>
    n
      .map((c) => (c.kind === 'folder' ? { ...c, children: sort(c.children) } : c))
      .sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === 'folder' ? -1 : 1))
  return sort(root.children)
}

export function RepoTree({ onNewBranch }: { onNewBranch: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const openMenu = useMenu()
  const branchMenu = useBranchMenu()
  const repo = s.current!.path
  const cli = s.caps.engine === 'cli'
  const [branches, setBranches] = useState<Branch[]>([])
  const [remotes, setRemotes] = useState<Remote[]>([])
  const [stashes, setStashes] = useState<Stash[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [worktrees, setWorktrees] = useState<Worktree[]>([])
  const [q, setQ] = useState('')
  const [closed, setClosed] = useState<Record<string, boolean>>(() => load('side.closed', { stashes: true, tags: true }))
  const toggle = (k: string) =>
    setClosed((c) => {
      const next = { ...c, [k]: !c[k] }
      save('side.closed', next)
      return next
    })

  useEffect(() => {
    let alive = true
    const e = s.engine
    Promise.allSettled([
      e.branches(repo),
      e.remotes(repo),
      e.stashes(repo),
      e.tags(repo),
      cli && e.worktrees ? e.worktrees(repo) : Promise.resolve([] as Worktree[]),
    ]).then(([b, r, st, t, w]) => {
      if (!alive) return
      if (b.status === 'fulfilled') setBranches(b.value)
      if (r.status === 'fulfilled') setRemotes(r.value)
      if (st.status === 'fulfilled') setStashes(st.value)
      if (t.status === 'fulfilled') setTags(t.value)
      if (w.status === 'fulfilled') setWorktrees(w.value)
    })
    return () => {
      alive = false
    }
  }, [repo, s.engine, s.version, cli])

  const match = (n: string) => n.toLowerCase().includes(q.toLowerCase())
  const local = useMemo(() => branches.filter((b) => !b.remote && match(b.name)), [branches, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const remote = useMemo(() => branches.filter((b) => b.remote && !b.name.endsWith('/HEAD') && match(b.name)), [branches, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const checkout = (b: Branch) => !b.current && s.run('Checkout…', () => s.engine.checkout(repo, b.name), `Ahora en ${b.remote ? b.name.replace(/^[^/]+\//, '') : b.name}`)
  const showSha = (sha: string) => nav(`/history?sha=${sha}`)
  const more = (items: MenuItem[]) => (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    openMenu(e, items)
  }

  const renderTree = <T,>(nodes: Node<T>[], depth: number, leaf: (l: Leaf<T>, depth: number) => ReactNode): ReactNode =>
    nodes.map((n) =>
      n.kind === 'folder' ? (
        <div key={n.path}>
          <button className="tree-row" style={{ paddingLeft: 8 + depth * 14 }} onClick={() => toggle(n.path)}>
            <Icon name="chevron" className={`tree-caret ${closed[n.path] || q ? '' : 'open'}`} />
            <Icon name="folder" />
            <span className="name">{n.label}</span>
          </button>
          {(!closed[n.path] || q) && renderTree(n.children, depth + 1, leaf)}
        </div>
      ) : (
        leaf(n, depth)
      ),
    )

  const menuFor = (b: Branch): MenuItem[] =>
    cli && !b.remote && !b.current && !worktrees.some((w) => w.branch === b.name)
      ? [...branchMenu(b), { separator: true }, { label: 'Abrir en un worktree nuevo…', onClick: () => addWorktree(b.name) }]
      : branchMenu(b)
  const branchLeaf = (l: Leaf<Branch>, depth: number) => {
    const b = l.item
    const wt = worktrees.find((w) => !w.current && w.branch === b.name)
    return (
      <div
        key={b.name}
        className={`tree-row leaf ${b.current ? 'current' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 + 14 }}
        title={`${b.name}${b.subject ? ` — ${b.subject}` : ''}\nDoble clic: checkout`}
        onClick={() => showSha(b.sha)}
        onDoubleClick={() => checkout(b)}
        onContextMenu={more(menuFor(b))}
      >
        <Icon name={b.current ? 'check' : 'branch'} />
        <span className="name">{l.label}</span>
        {wt && <Icon name="folder" className="tree-hint" />}
        {!b.remote && (b.ahead > 0 || b.behind > 0) && (
          <span className="tree-meta">
            {b.ahead > 0 && `${b.ahead}↑`}
            {b.ahead > 0 && b.behind > 0 && ' '}
            {b.behind > 0 && `${b.behind}↓`}
          </span>
        )}
        <button className="tree-more" onClick={more(menuFor(b))} aria-label="Acciones">
          <Icon name="more" />
        </button>
      </div>
    )
  }

  const section = (key: string, icon: string, title: string, count: number, body: ReactNode, action?: { title: string; onClick: () => void }) => (
    <section className="tree-sec">
      <div className="tree-head">
        <button className="tree-head-btn" onClick={() => toggle(key)}>
          <Icon name="chevron" className={`tree-caret ${closed[key] ? '' : 'open'}`} />
          <Icon name={icon} />
          <span>{title}</span>
          <span className="tree-count">{count}</span>
        </button>
        {action && (
          <button className="icon-btn tree-add" title={action.title} onClick={action.onClick}>
            <Icon name="plus" />
          </button>
        )}
      </div>
      {!closed[key] && body}
    </section>
  )

  const addRemote = () => {
    const name = prompt('Nombre del remoto', remotes.length ? 'upstream' : 'origin')?.trim()
    if (!name) return
    const url = prompt(`URL de ${name}`)?.trim()
    if (url) s.run('Agregando remoto…', () => s.engine.addRemote(repo, name, url), `Remoto ${name} agregado`)
  }

  // Worktree nuevo junto al repo: ../<repo>-<rama>, con una rama existente o una nueva desde HEAD.
  const addWorktree = (branch?: string) => {
    const name = (branch ?? prompt('Rama para el worktree (existente o nueva)', '')?.trim()) || ''
    if (!name) return
    const parent = repo.replace(/[\\/][^\\/]+[\\/]?$/, '')
    const base = repo.split(/[\\/]/).filter(Boolean).pop()
    const dir = prompt('Carpeta del worktree', `${parent}/${base}-${name.replace(/[^\w.-]+/g, '-')}`)?.trim()
    if (!dir) return
    const exists = branches.some((b) => !b.remote && b.name === name)
    s.run('Creando worktree…', () => s.engine.addWorktree!(repo, dir, name, { create: !exists }), `Worktree listo en ${dir}`).then(async (r) => {
      if (r && confirm('¿Abrir el worktree ahora?')) openWorktree(dir)
    })
  }
  const openWorktree = async (dir: string) => {
    const r = await s.run('Abriendo…', () => s.addRepo(dir))
    if (r) s.openRepo(r.path)
  }
  const worktreeMenu = (w: Worktree): MenuItem[] => [
    { label: 'Abrir en Gitos', disabled: w.current, onClick: () => openWorktree(w.path) },
    {
      label: 'Quitar worktree',
      danger: true,
      disabled: w.main || w.current,
      onClick: () =>
        confirm(`¿Quitar el worktree ${w.path}? La rama ${w.branch ?? ''} se mantiene.`) &&
        s.run('Quitando…', () => s.engine.removeWorktree!(repo, w.path), 'Worktree quitado').then((r) => {
          if (r === undefined && confirm('No se pudo quitar (¿cambios sin commitear?). ¿Forzar y perder esos cambios?'))
            s.run('Quitando…', () => s.engine.removeWorktree!(repo, w.path, true), 'Worktree quitado')
        }),
    },
  ]

  const stashMenu = (st: Stash): MenuItem[] => [
    { label: 'Aplicar (pop)', onClick: () => s.run('Aplicando stash…', () => s.engine.stashApply(repo, st.index, true), 'Stash aplicado') },
    { label: 'Aplicar y conservar', onClick: () => s.run('Aplicando stash…', () => s.engine.stashApply(repo, st.index, false), 'Stash aplicado') },
    { separator: true },
    { label: 'Borrar', danger: true, onClick: () => confirm(`¿Borrar ${st.ref}?`) && s.run('Borrando…', () => s.engine.stashDrop(repo, st.index), 'Stash borrado') },
  ]

  return (
    <div className="repo-tree">
      <input className="input tree-filter" placeholder="Filtrar ramas" value={q} onChange={(e) => setQ(e.target.value)} />

      {section('local', 'laptop', 'Local', local.length, renderTree(tree(local, (b) => b.name, 'l'), 0, branchLeaf), {
        title: 'Nueva rama (⇧⌘B)',
        onClick: onNewBranch,
      })}

      {section(
        'remote',
        'cloud',
        'Remoto',
        remotes.length,
        remotes.map((r) => {
          const mine = remote.filter((b) => b.name.startsWith(r.name + '/'))
          const k = `r:${r.name}`
          return (
            <div key={r.name}>
              <button className="tree-row" style={{ paddingLeft: 8 }} onClick={() => toggle(k)} title={r.url}>
                <Icon name="chevron" className={`tree-caret ${closed[k] && !q ? '' : 'open'}`} />
                <Icon name={/github/.test(r.url) ? 'github' : /bitbucket/.test(r.url) ? 'bitbucket' : 'cloud'} />
                <span className="name">{r.name}</span>
                <span className="tree-meta">{mine.length}</span>
              </button>
              {(!closed[k] || q) && renderTree(tree(mine, (b) => b.name.slice(r.name.length + 1), k), 1, branchLeaf)}
            </div>
          )
        }),
        { title: 'Agregar remoto', onClick: addRemote },
      )}

      {cli &&
        section(
          'worktrees',
          'folder',
          'Worktrees',
          worktrees.length,
          worktrees.map((w) => (
            <div
              key={w.path}
              className={`tree-row leaf ${w.current ? 'current' : ''}`}
              style={{ paddingLeft: 22 }}
              title={`${w.path}\nDoble clic: abrir en Gitos`}
              onDoubleClick={() => !w.current && openWorktree(w.path)}
              onContextMenu={more(worktreeMenu(w))}
            >
              <Icon name={w.current ? 'check' : 'folder'} />
              <span className="name">{w.branch ?? w.sha.slice(0, 7)}</span>
              <span className="tree-meta ellipsis" style={{ maxWidth: 90 }}>
                {w.main ? 'principal' : w.path.split(/[\\/]/).pop()}
              </span>
              <button className="tree-more" onClick={more(worktreeMenu(w))} aria-label="Acciones">
                <Icon name="more" />
              </button>
            </div>
          )),
          { title: 'Nuevo worktree', onClick: () => addWorktree() },
        )}

      {section(
        'stashes',
        'stash',
        'Stashes',
        stashes.length,
        stashes.map((st) => (
          <div key={st.ref} className="tree-row leaf" style={{ paddingLeft: 22 }} title={st.message} onContextMenu={more(stashMenu(st))} onDoubleClick={() => stashMenu(st)[0].onClick!()}>
            <Icon name="stash" />
            <span className="name">{st.message.replace(/^(WIP )?on [^:]+:\s*/, '') || st.ref}</span>
            <button className="tree-more" onClick={more(stashMenu(st))} aria-label="Acciones">
              <Icon name="more" />
            </button>
          </div>
        )),
      )}

      {section(
        'tags',
        'tag',
        'Tags',
        tags.length,
        tags
          .filter((t) => match(t.name))
          .map((t) => (
            <div key={t.name} className="tree-row leaf" style={{ paddingLeft: 22 }} onClick={() => showSha(t.sha)} onContextMenu={more([{ label: 'Ver en Tags y releases', onClick: () => nav('/tags') }])}>
              <Icon name="tag" />
              <span className="name">{t.name}</span>
            </div>
          )),
      )}
    </div>
  )
}

