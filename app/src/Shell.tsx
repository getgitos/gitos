import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from './lib/store'
import { Icon } from './ui/Icon'
import { RepoTree } from './ui/RepoTree'
import { RepoBranchPicker } from './ui/RepoBranchPicker'
import { Spinner } from './ui/misc'
import { useMenu } from './ui/Menu'
import { Palette } from './screens/Palette'
import { NewBranchModal } from './screens/NewBranchModal'
import { api, type Card } from './lib/api'
import { isDesktop } from './lib/platform'
import { t, tn } from './lib/i18n'

const TABS: { to: string; label: string; repo?: boolean }[] = [
  { to: '/', label: t('Home') },
  { to: '/history', label: t('History'), repo: true },
  { to: '/changes', label: t('Changes'), repo: true },
  { to: '/board', label: t('Board') },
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
    s.run('Pull…', () => s.engine.pull(repoPath, { auth: s.authFor() }), (r) => (r ? r.split('\n').slice(-1)[0] || t('Pull complete') : t('Pull complete')))
  const fetch = () => repoPath && s.run('Fetch…', () => s.engine.fetch(repoPath, { auth: s.authFor() }), t('Fetch complete'))
  const push = async () => {
    if (!repoPath || !st) return
    const r = await s.run('Push…', () => s.engine.push(repoPath, { auth: s.authFor() }), t('Push complete'))
    if (r !== undefined && st.head) s.reportGitEvent({ type: 'commit_pushed', branch: st.head, sha: st.headSha, provider: s.current?.provider })
  }
  const stash = () =>
    repoPath &&
    (changes
      ? s.run(t('Stashing…'), () => s.engine.stashPush(repoPath, t('WIP on {branch}', { branch: st?.head ?? 'HEAD' })), t('Changes stashed'))
      : s.run(t('Applying stash…'), () => s.engine.stashApply(repoPath, 0, true), t('Stash applied')))

  const userMenu = (e: React.MouseEvent) =>
    openMenu(e, [
      { label: s.user ? `${s.user.name} · ${s.user.email}` : t('Not signed in to Gitos'), disabled: true },
      { separator: true },
      { label: t('Accounts & integrations'), onClick: () => nav('/settings/accounts') },
      { label: t('Organization & permissions'), onClick: () => nav('/settings/org') },
      { label: t('Git profile'), onClick: () => nav('/settings/profile') },
      { label: s.theme === 'dark' ? t('Light theme') : t('Dark theme'), onClick: () => s.setTheme(s.theme === 'dark' ? 'light' : 'dark') },
      { separator: true },
      s.user ? { label: t('Sign out'), danger: true, onClick: () => s.signOut() } : { label: t('Sign in'), onClick: () => nav('/onboarding') },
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
          <RepoBranchPicker onNewBranch={() => setBranchModal(true)} />
          <nav className="tabs" aria-label={t('Views')}>
            {TABS.map((tab) => (
              <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
                {tab.label}
                {tab.to === '/changes' && changes > 0 && <span style={{ marginLeft: 4, color: 'var(--orange)', fontWeight: 700 }}>{changes}</span>}
              </NavLink>
            ))}
          </nav>
          <span className="topbar-spacer" />
          <button className="icon-btn hide-m" onClick={() => s.setPaletteOpen(true)} title={t('Search commits, branches, PRs or cards (⌘K)')} aria-label={t('Search')}>
            <Icon name="search" />
          </button>
          {s.current && (
            <nav className="git-actions m-only" aria-label={t('Git actions')}>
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
          <button className="icon-btn" onClick={() => nav('/notifications')} title={t('Notifications')} style={{ position: 'relative' }}>
            <Icon name="bell" />
            {unread > 0 && <span style={{ position: 'absolute', top: 4, right: 4, width: 8, height: 8, borderRadius: 4, background: 'var(--orange)' }} />}
          </button>
          <button className="avatar" onClick={userMenu} aria-label={t('Account')}>
            {s.user?.avatar_url ? <img src={s.user.avatar_url} alt="" /> : (s.user?.name ?? s.accounts[0]?.login ?? 'G').slice(0, 2).toUpperCase()}
          </button>
        </div>
        {s.current && (
          <div className="gitbar">
            <nav className="git-actions" aria-label={t('Git actions')}>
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
              <button className="tb-btn" onClick={() => setBranchModal(true)} title={t('New branch (⇧⌘B)')}>
                <Icon name="branch" />
                <span className="lbl">{t('Branch')}</span>
              </button>
              <button className="tb-btn" onClick={stash} title={changes ? t('Stash changes') : t('Apply latest stash (pop)')}>
                <Icon name="stash" />
                <span className="lbl">{changes ? 'Stash' : 'Pop'}</span>
              </button>
            </nav>
          </div>
        )}
      </header>

      <div className="body">
        <aside className="sidebar">
          {s.current && <RepoTree key={s.current.path} onNewBranch={() => setBranchModal(true)} />}

          {s.user && s.project && (
            <section className="side-sec">
              <h3>{t('My work · {key}', { key: s.project.key })}</h3>
              {myCards.length === 0 && <span className="small muted" style={{ padding: '0 8px' }}>{t('No cards assigned')}</span>}
              {myCards.slice(0, 5).map((c) => (
                <NavLink key={c.id} to={`/card/${c.key}`} className="side-task">
                  <span className="k" style={{ color: c.links_summary?.open_pull_requests ? 'var(--green)' : 'var(--blue)' }}>
                    {c.key}
                  </span>
                  <span className="t ellipsis">{c.title}</span>
                  <span className="s">
                    {c.links_summary?.open_pull_requests
                      ? tn(c.links_summary.open_pull_requests, '{n} open PR', '{n} open PRs')
                      : c.links_summary?.branches
                        ? tn(c.links_summary.branches, '{n} branch · no PR', '{n} branches · no PR')
                        : t('no branch')}
                  </span>
                </NavLink>
              ))}
            </section>
          )}

          {s.current && (
            <section className="side-sec">
              <h3>{t('Tools')}</h3>
              <NavLink to="/files" className="side-link">
                {t('Files & blame')}
              </NavLink>
              <NavLink to="/compare" className="side-link">
                {t('Compare')}
              </NavLink>
              <NavLink to="/recover" className="side-link">
                {t('Reflog & recover')}
              </NavLink>
              <NavLink to="/tags" className="side-link">
                Releases
              </NavLink>
              {s.caps.terminal && (
                <NavLink to="/terminal" className="side-link">
                  Terminal
                </NavLink>
              )}
            </section>
          )}

          <section className="side-sec">
            <h3>{t('Planning')}</h3>
            <NavLink to="/list" className="side-link">
              {t('List & backlog')}
            </NavLink>
            <NavLink to="/timeline" className="side-link">
              Timeline
            </NavLink>
            <NavLink to="/calendar" className="side-link">
              {t('Calendar')}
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
          { to: '/', icon: 'home', label: t('Home') },
          { to: '/history', icon: 'history', label: t('History') },
          { to: '/changes', icon: 'changes', label: changes ? t('Changes {n}', { n: changes }) : t('Changes') },
          { to: '/prs', icon: 'pr', label: 'PRs' },
          { to: '/board', icon: 'board', label: t('Board') },
          { to: '/more', icon: 'menu', label: t('More') },
        ].map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon name={tab.icon} className="ic-lg" />
            {tab.label}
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
        {s.toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.kind === 'error' ? 'error' : ''}`}>
            {toast.text}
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
          <h2>{t('Choose a repository')}</h2>
          <p>{t('Clone one from GitHub or Bitbucket, open a local folder, or create a new one.')}</p>
          <button className="btn primary" onClick={() => nav('/repos')}>
            {t('Go to repositories')}
          </button>
        </div>
      </main>
    )
  if (s.repoError)
    return (
      <main className="main">
        <div className="callout err">
          <b>{t('Could not read {name}', { name: s.current.name })}</b>
          <span className="small">{s.repoError}</span>
          <div className="row">
            <button className="btn sm secondary" onClick={() => s.refresh()}>
              {t('Retry')}
            </button>
            <button className="btn sm danger" onClick={() => s.removeRepo(s.current!.path)}>
              {t('Remove from list')}
            </button>
          </div>
        </div>
      </main>
    )
  return <>{children}</>
}
