import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from './lib/store'
import { Icon } from './ui/Icon'
import { Spinner } from './ui/misc'
import { useMenu } from './ui/Menu'
import { Palette } from './screens/Palette'
import { NewBranchModal } from './screens/NewBranchModal'
import { api, type Card } from './lib/api'
import { isDesktop } from './lib/platform'

const TABS: { to: string; label: string; repo?: boolean }[] = [
  { to: '/', label: 'Inicio' },
  { to: '/history', label: 'Historial', repo: true },
  { to: '/changes', label: 'Cambios', repo: true },
  { to: '/branches', label: 'Ramas', repo: true },
  { to: '/board', label: 'Tablero' },
  { to: '/prs', label: 'PRs', repo: true },
  { to: '/issues', label: 'Issues', repo: true },
]

export function Shell({ children }: { children: ReactNode }) {
  const s = useStore()
  const nav = useNavigate()
  const loc = useLocation()
  const openMenu = useMenu()
  const [branchModal, setBranchModal] = useState(false)
  const [myCards, setMyCards] = useState<Card[]>([])
  const [unread, setUnread] = useState(0)
  const st = s.repoState
  const changes = st?.files.length ?? 0
  const electronMac = isDesktop() && window.gitosNative?.platform === 'darwin'

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === 'k' || e.key === 'p')) {
        e.preventDefault()
        s.setPaletteOpen(true)
      }
      if (mod && e.key === 'Enter' && loc.pathname === '/changes') return
      if (mod && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setBranchModal(true)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [s, loc.pathname])

  useEffect(() => {
    if (!s.user || !s.project) {
      setMyCards([])
      return
    }
    api.cards(s.project.id, { mine: true, per_page: 8 }).then(setMyCards).catch(() => setMyCards([]))
    api.notifications(true).then((n) => setUnread(n.length)).catch(() => undefined)
  }, [s.user, s.project, s.version])

  const repoPath = s.current?.path
  const pull = () =>
    repoPath &&
    s.run('Pull…', () => s.engine.pull(repoPath, { auth: s.authFor() }), (r) => (r ? r.split('\n').slice(-1)[0] || 'Pull listo' : 'Pull listo'))
  const fetch = () => repoPath && s.run('Fetch…', () => s.engine.fetch(repoPath, { auth: s.authFor() }), 'Fetch listo')
  const push = async () => {
    if (!repoPath || !st) return
    const r = await s.run('Push…', () => s.engine.push(repoPath, { auth: s.authFor() }), 'Push listo')
    if (r !== undefined && st.head) s.reportGitEvent({ type: 'commit_pushed', branch: st.head, sha: st.headSha, provider: s.current?.provider })
  }
  const stash = () =>
    repoPath &&
    (changes
      ? s.run('Guardando stash…', () => s.engine.stashPush(repoPath, `WIP en ${st?.head ?? 'HEAD'}`), 'Cambios guardados en stash')
      : s.run('Aplicando stash…', () => s.engine.stashApply(repoPath, 0, true), 'Stash aplicado'))

  const userMenu = (e: React.MouseEvent) =>
    openMenu(e, [
      { label: s.user ? `${s.user.name} · ${s.user.email}` : 'Sin sesión en Gitos', disabled: true },
      { separator: true },
      { label: 'Cuentas e integraciones', onClick: () => nav('/settings/accounts') },
      { label: 'Organización y permisos', onClick: () => nav('/settings/org') },
      { label: 'Perfil de git', onClick: () => nav('/settings/profile') },
      { label: s.theme === 'dark' ? 'Tema claro' : 'Tema oscuro', onClick: () => s.setTheme(s.theme === 'dark' ? 'light' : 'dark') },
      { separator: true },
      s.user ? { label: 'Cerrar sesión', danger: true, onClick: () => s.signOut() } : { label: 'Iniciar sesión', onClick: () => nav('/onboarding') },
    ])

  return (
    <div className={`shell ${electronMac ? 'electron-mac' : ''}`}>
      <header className="topbar-wrap">
        <div className="topbar">
          <div className="logo">
            <span className="logo-mark">
              <Icon name="logo" />
            </span>
            <span className="logo-text">gitos</span>
          </div>
          <button className="repo-switch" onClick={() => s.setPaletteOpen(true)} title="Cambiar repositorio (⌘P)">
            {s.current ? (
              <>
                <b>{s.current.name}</b>
                <span className="muted">/</span>
                <Icon name="branch" />
                <span className="br">{st?.head ?? (st?.headSha ? st.headSha.slice(0, 7) : '…')}</span>
              </>
            ) : (
              <span className="muted">Elegir repositorio</span>
            )}
            <Icon name="chevron" />
          </button>
          <nav className="tabs" aria-label="Vistas">
            {TABS.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
                {t.label}
                {t.to === '/changes' && changes > 0 && <span style={{ marginLeft: 4, color: 'var(--orange)', fontWeight: 700 }}>{changes}</span>}
              </NavLink>
            ))}
          </nav>
          <span className="topbar-spacer" />
          <button className="icon-btn hide-m" onClick={() => s.setPaletteOpen(true)} title="Buscar commits, ramas, PRs o tareas (⌘K)" aria-label="Buscar">
            <Icon name="search" />
          </button>
          {s.current && (
            <nav className="git-actions m-only" aria-label="Acciones de git">
              <button className="tb-btn" onClick={pull} title="Pull">
                <Icon name="pull" />
                {st && st.behind > 0 && <span className="count">{st.behind}</span>}
              </button>
              <button className="tb-btn" onClick={push} title="Push">
                <Icon name="push" />
                {st && st.ahead > 0 && <span className="count">{st.ahead}</span>}
              </button>
            </nav>
          )}
          <button className="icon-btn" onClick={() => nav('/notifications')} title="Notificaciones" style={{ position: 'relative' }}>
            <Icon name="bell" />
            {unread > 0 && <span style={{ position: 'absolute', top: 4, right: 4, width: 8, height: 8, borderRadius: 4, background: 'var(--orange)' }} />}
          </button>
          <button className="avatar" onClick={userMenu} aria-label="Cuenta">
            {s.user?.avatar_url ? <img src={s.user.avatar_url} alt="" /> : (s.user?.name ?? s.accounts[0]?.login ?? 'G').slice(0, 2).toUpperCase()}
          </button>
        </div>
        {s.current && (
          <div className="gitbar">
            <nav className="git-actions" aria-label="Acciones de git">
              <button className="tb-btn" onClick={fetch} title="Fetch">
                <Icon name="fetch" />
                <span className="lbl">Fetch</span>
              </button>
              <button className="tb-btn" onClick={pull} title="Pull">
                <Icon name="pull" />
                <span className="lbl">Pull</span>
                {st && st.behind > 0 && <span className="count">{st.behind}</span>}
              </button>
              <button className="tb-btn" onClick={push} title="Push">
                <Icon name="push" />
                <span className="lbl">Push</span>
                {st && st.ahead > 0 && <span className="count">{st.ahead}</span>}
              </button>
              <button className="tb-btn" onClick={() => setBranchModal(true)} title="Nueva rama (⇧⌘B)">
                <Icon name="branch" />
                <span className="lbl">Rama</span>
              </button>
              <button className="tb-btn" onClick={stash} title={changes ? 'Guardar cambios en stash' : 'Aplicar último stash (pop)'}>
                <Icon name="stash" />
                <span className="lbl">{changes ? 'Stash' : 'Pop'}</span>
              </button>
            </nav>
          </div>
        )}
      </header>

      <div className="body">
        <aside className="sidebar">
          <section className="side-sec">
            <h3>
              Repositorios
              <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => nav('/repos')} title="Agregar o clonar">
                <Icon name="plus" />
              </button>
            </h3>
            {s.repos.slice(0, 8).map((r) => (
              <button key={r.path} className={`side-link ${s.current?.path === r.path ? 'active' : ''}`} onClick={() => s.openRepo(r.path)} title={r.path}>
                <span className="dot" />
                <span className="name">{r.name}</span>
                {s.current?.path === r.path && changes > 0 && <span className="meta">{changes}</span>}
              </button>
            ))}
            {s.repos.length > 8 && (
              <button className="side-link muted" onClick={() => nav('/repos')}>
                + {s.repos.length - 8} más
              </button>
            )}
            {!s.repos.length && (
              <button className="side-link" onClick={() => nav('/repos')}>
                <Icon name="plus" /> Clonar o abrir repo
              </button>
            )}
          </section>

          {s.user && s.project && (
            <section className="side-sec">
              <h3>Mi trabajo · {s.project.key}</h3>
              {myCards.length === 0 && <span className="small muted" style={{ padding: '0 8px' }}>Sin tareas asignadas</span>}
              {myCards.slice(0, 5).map((c) => (
                <NavLink key={c.id} to={`/card/${c.key}`} className="side-task">
                  <span className="k" style={{ color: c.links_summary?.open_pull_requests ? 'var(--green)' : 'var(--blue)' }}>
                    {c.key}
                  </span>
                  <span className="t ellipsis">{c.title}</span>
                  <span className="s">
                    {c.links_summary?.open_pull_requests
                      ? `${c.links_summary.open_pull_requests} PR abierto`
                      : c.links_summary?.branches
                        ? `${c.links_summary.branches} rama · sin PR`
                        : 'sin rama'}
                  </span>
                </NavLink>
              ))}
            </section>
          )}

          {s.current && (
            <section className="side-sec">
              <h3>Explorar</h3>
              <NavLink to="/branches" className="side-link">
                Ramas
              </NavLink>
              <NavLink to="/prs" className="side-link">
                Pull requests
              </NavLink>
              <NavLink to="/tags" className="side-link">
                Tags y releases
              </NavLink>
              <NavLink to="/recover" className="side-link">
                Stashes y reflog
              </NavLink>
              <NavLink to="/files" className="side-link">
                Archivos y blame
              </NavLink>
              <NavLink to="/compare" className="side-link">
                Comparar
              </NavLink>
              {s.caps.terminal && (
                <NavLink to="/terminal" className="side-link">
                  Terminal
                </NavLink>
              )}
            </section>
          )}

          <section className="side-sec">
            <h3>Planificación</h3>
            <NavLink to="/board" className="side-link">
              Tablero
            </NavLink>
            <NavLink to="/list" className="side-link">
              Lista y backlog
            </NavLink>
            <NavLink to="/timeline" className="side-link">
              Timeline
            </NavLink>
            <NavLink to="/calendar" className="side-link">
              Calendario
            </NavLink>
            <NavLink to="/workspace" className="side-link">
              Workspace multi-repo
            </NavLink>
          </section>
        </aside>

        {children}
      </div>

      <nav className="bottomnav">
        {[
          { to: '/', icon: 'home', label: 'Inicio' },
          { to: '/history', icon: 'history', label: 'Historial' },
          { to: '/changes', icon: 'changes', label: changes ? `Cambios ${changes}` : 'Cambios' },
          { to: '/prs', icon: 'pr', label: 'PRs' },
          { to: '/board', icon: 'board', label: 'Tablero' },
          { to: '/more', icon: 'menu', label: 'Más' },
        ].map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon name={t.icon} className="ic-lg" />
            {t.label}
          </NavLink>
        ))}
      </nav>

      {s.busy && (
        <div className="busy">
          <Spinner dark={false} />
          {s.busy}
        </div>
      )}
      <div className="toasts">
        {s.toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
      {s.paletteOpen && <Palette onClose={() => s.setPaletteOpen(false)} onNewBranch={() => setBranchModal(true)} />}
      {branchModal && <NewBranchModal onClose={() => setBranchModal(false)} />}
    </div>
  )
}

export function NeedRepo({ children }: { children: ReactNode }) {
  const s = useStore()
  const nav = useNavigate()
  if (!s.current)
    return (
      <main className="main">
        <div className="empty card">
          <Icon name="folder" size={32} />
          <h2>Elige un repositorio</h2>
          <p>Clona uno de GitHub o Bitbucket, abre una carpeta local o crea uno nuevo.</p>
          <button className="btn primary" onClick={() => nav('/repos')}>
            Ir a repositorios
          </button>
        </div>
      </main>
    )
  if (s.repoError)
    return (
      <main className="main">
        <div className="callout err">
          <b>No se pudo leer {s.current.name}</b>
          <span className="small">{s.repoError}</span>
          <div className="row">
            <button className="btn sm secondary" onClick={() => s.refresh()}>
              Reintentar
            </button>
            <button className="btn sm danger" onClick={() => s.removeRepo(s.current!.path)}>
              Quitar de la lista
            </button>
          </div>
        </div>
      </main>
    )
  return <>{children}</>
}
