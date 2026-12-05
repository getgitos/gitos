import { t } from './i18n'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getEngine, type Capabilities, type GitEngine, type RepoState, type Auth } from './git'
import { makeProvider, parseRemote, repoKey, shareableRemote, type Account, type HostingProvider, type ProviderId } from './hosting'
import { api, loadToken, setToken, type Organization, type Project, type SavedRepository, type User } from './api'
import { getSecret, setSecret } from './secrets'
import { BitbucketProvider } from './hosting/bitbucket'
import { clearCache, peek, put } from './cache'

// Los tokens OAuth de Bitbucket se renuevan vía la API de Gitos (tiene el secreto de la app OAuth).
BitbucketProvider.refresher = (rt) => api.oauthRefresh('bitbucket', rt)
const persistSecret = (id: ProviderId) => (secret: string) => void setSecret(`hosting.${id}`, secret)
import { load, save } from './prefs'
import { findCardKeys } from './cards'

export interface RepoEntry {
  path: string
  name: string
  provider?: ProviderId
  fullName?: string
  projectId?: number // proyecto del backend al que pertenece
  cloneUrl?: string // origin sin credenciales; se sincroniza a la cuenta
  lastOpened?: number
}

export interface Toast {
  id: number
  kind: 'ok' | 'error' | 'info'
  text: string
}

interface Store {
  ready: boolean
  engine: GitEngine
  caps: Capabilities
  // repos
  repos: RepoEntry[]
  addRepo: (path: string, extra?: Partial<RepoEntry>) => Promise<RepoEntry>
  removeRepo: (path: string) => void
  deleteRepo: (path: string) => Promise<void>
  updateRepo: (path: string, patch: Partial<RepoEntry>) => void
  current: RepoEntry | null
  // repos de la cuenta (otros dispositivos) que no están clonados aquí
  cloudRepos: SavedRepository[]
  refreshCloudRepos: () => Promise<void>
  forgetCloudRepo: (id: number) => Promise<void>
  openRepo: (path: string) => void
  repoState: RepoState | null
  repoError: string | null
  refresh: () => Promise<void>
  version: number // sube cada vez que cambia el repo (para recargar vistas)
  bump: () => void
  // cuentas de hosting
  accounts: Account[]
  providers: Partial<Record<ProviderId, HostingProvider>>
  connectAccount: (id: ProviderId, secret: string, meta?: Partial<Account>) => Promise<Account>
  disconnectAccount: (id: ProviderId) => Promise<void>
  hosting: { provider: HostingProvider; fullName: string } | null
  authFor: (url?: string | null) => Auth | undefined
  // backend
  user: User | null
  orgs: Organization[]
  org: Organization | null
  setOrg: (o: Organization | null) => void
  permissions: string[]
  role: string | null
  can: (perm: string) => boolean
  projects: Project[]
  project: Project | null
  setProject: (p: Project | null) => void
  reloadSession: () => Promise<void>
  signIn: (token: string, user: User) => Promise<void>
  signOut: () => Promise<void>
  deleteAccount: () => Promise<true>
  reportGitEvent: (e: Record<string, unknown>) => void
  // UI
  toasts: Toast[]
  toast: (text: string, kind?: Toast['kind']) => void
  busy: string | null
  run: <T>(label: string, fn: () => Promise<T>, okText?: string | ((r: T) => string)) => Promise<T | undefined>
  theme: 'light' | 'dark'
  setTheme: (t: 'light' | 'dark') => void
  paletteOpen: boolean
  setPaletteOpen: (v: boolean) => void
}

const Ctx = createContext<Store | null>(null)

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore used outside StoreProvider')
  return s
}

const DEFAULT_CAPS: Capabilities = { engine: 'cli', rebaseInteractive: false, cherryPick: false, revert: false, blame: false, reflog: false, terminal: false, hunkStaging: false, openFolder: false }

export function StoreProvider({ children }: { children: ReactNode }) {
  const [engine, setEngine] = useState<GitEngine | null>(null)
  const [caps, setCaps] = useState<Capabilities>(DEFAULT_CAPS)
  const [repos, setRepos] = useState<RepoEntry[]>(() => load('repos', []))
  const [currentPath, setCurrentPath] = useState<string | null>(() => load('currentRepo', null))
  const [repoState, setRepoState] = useState<RepoState | null>(null)
  const [repoError, setRepoError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [accounts, setAccounts] = useState<Account[]>(() => load('accounts', []))
  const [providers, setProviders] = useState<Partial<Record<ProviderId, HostingProvider>>>({})
  const [user, setUser] = useState<User | null>(null)
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [org, setOrgState] = useState<Organization | null>(null)
  const [permissions, setPermissions] = useState<string[]>([])
  const [role, setRole] = useState<string | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProjectState] = useState<Project | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => load('theme', 'light'))
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const toastId = useRef(0)

  const toast = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 4000)
  }, [])

  // arranque: motor, cuentas, sesión del backend
  useEffect(() => {
    ;(async () => {
      const e = await getEngine()
      setEngine(e)
      setCaps(await e.capabilities().catch(() => DEFAULT_CAPS))
      const prov: Partial<Record<ProviderId, HostingProvider>> = {}
      for (const a of load<Account[]>('accounts', [])) {
        const secret = await getSecret(`hosting.${a.provider}`)
        if (secret) prov[a.provider] = makeProvider(a.provider, secret, persistSecret(a.provider))
      }
      setProviders(prov)
      await loadToken()
      setReady(true)
    })()
  }, [])

  // tokens OAuth que vencen (Bitbucket, 2 h): renovarlos antes de que un push o fetch falle
  useEffect(() => {
    const tick = () => Object.values(providers).forEach((p) => p?.ensureFresh?.().catch(() => undefined))
    tick()
    const t = setInterval(tick, 5 * 60_000)
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => (clearInterval(t), document.removeEventListener('visibilitychange', onVisible))
  }, [providers])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    save('theme', theme)
  }, [theme])

  const current = useMemo(() => repos.find((r) => r.path === currentPath) ?? null, [repos, currentPath])

  const refresh = useCallback(async () => {
    if (!engine || !currentPath) {
      setRepoState(null)
      return
    }
    try {
      const st = await engine.state(currentPath)
      setRepoState(st)
      setRepoError(null)
      // detectar proveedor desde el remoto origin
      const origin = st.remotes.find((r) => r.name === 'origin') ?? st.remotes[0]
      const parsed = parseRemote(origin?.url)
      const cloneUrl = shareableRemote(origin?.url) ?? undefined
      if (parsed || cloneUrl) {
        setRepos((list) => {
          const cur = list.find((r) => r.path === currentPath)
          if (!cur || ((!parsed || (cur.provider === parsed.provider && cur.fullName === parsed.fullName)) && cur.cloneUrl === cloneUrl)) return list
          const next = list.map((r) => (r.path === currentPath ? { ...r, ...(parsed ?? {}), cloneUrl } : r))
          save('repos', next)
          return next
        })
      }
    } catch (e: any) {
      setRepoState(null)
      setRepoError(e.message)
    }
  }, [engine, currentPath])

  useEffect(() => {
    refresh()
  }, [refresh, version])

  // refresco al volver a la ventana
  useEffect(() => {
    const h = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', h)
    window.addEventListener('focus', h)
    return () => {
      document.removeEventListener('visibilitychange', h)
      window.removeEventListener('focus', h)
    }
  }, [refresh])

  const bump = useCallback(() => setVersion((v) => v + 1), [])

  // --- Repos en la cuenta: cada repo con remoto se guarda en la API (solo la URL),
  // y los que faltan en este dispositivo se ofrecen para clonar.
  const [savedRepos, setSavedRepos] = useState<SavedRepository[]>([])
  const synced = useRef(new Set<string>())
  const refreshCloudRepos = useCallback(async () => {
    if (!user) return setSavedRepos([])
    const key = `api:${user.id}:savedRepos`
    const cached = peek<SavedRepository[]>(key)
    if (cached) setSavedRepos((cur) => (cur.length ? cur : cached))
    try {
      const fresh = await api.savedRepos()
      put(key, fresh)
      setSavedRepos(fresh)
    } catch {
      /* sin conexión: se reintenta al volver */
    }
  }, [user])
  useEffect(() => {
    synced.current.clear()
    refreshCloudRepos()
  }, [refreshCloudRepos])
  useEffect(() => {
    if (!user) return
    const known = new Set(savedRepos.map((r) => repoKey(r.clone_url)))
    const pending = repos.filter((r) => r.cloneUrl && !synced.current.has(r.cloneUrl) && !known.has(repoKey(r.cloneUrl)))
    if (!pending.length) return
    pending.forEach((r) => synced.current.add(r.cloneUrl!))
    Promise.all(
      pending.map((r) =>
        api.saveRepo({ clone_url: r.cloneUrl, name: r.name, provider: r.provider ?? null, full_name: r.fullName ?? null }).catch(() => synced.current.delete(r.cloneUrl!)),
      ),
    ).then(refreshCloudRepos)
  }, [repos, savedRepos, user, refreshCloudRepos])
  // Repos agregados antes de esta función: leer su origin una vez para poder sincronizarlos.
  const probed = useRef(new Set<string>())
  useEffect(() => {
    if (!engine || !user) return
    const missing = repos.filter((r) => !r.cloneUrl && !probed.current.has(r.path))
    if (!missing.length) return
    missing.forEach((r) => probed.current.add(r.path))
    Promise.all(
      missing.map(async (r) => {
        const rem = await engine.remotes(r.path).catch(() => [])
        const origin = rem.find((x) => x.name === 'origin') ?? rem[0]
        return [r.path, shareableRemote(origin?.url)] as const
      }),
    ).then((found) => {
      const urls = new Map(found.filter(([, u]) => u) as [string, string][])
      if (!urls.size) return
      setRepos((list) => {
        const next = list.map((r) => (urls.has(r.path) ? { ...r, cloneUrl: urls.get(r.path), ...(parseRemote(urls.get(r.path)) ?? {}) } : r))
        save('repos', next)
        return next
      })
    })
  }, [engine, repos, user])
  const cloudRepos = useMemo(() => {
    const local = new Set(repos.map((r) => repoKey(r.cloneUrl)).filter(Boolean))
    return savedRepos.filter((r) => !local.has(repoKey(r.clone_url)))
  }, [repos, savedRepos])
  const forgetCloudRepo = useCallback(
    async (id: number) => {
      await api.forgetSavedRepo(id)
      setSavedRepos((l) => l.filter((r) => r.id !== id))
    },
    [],
  )

  const persistRepos = (next: RepoEntry[]) => {
    setRepos(next)
    save('repos', next)
  }

  const addRepo = useCallback(
    async (path: string, extra: Partial<RepoEntry> = {}) => {
      if (!engine) throw new Error(t('Git engine not ready'))
      if (!(await engine.isRepo(path))) throw new Error(t('{path} is not a git repository', { path }))
      const name = path.split(/[\\/]/).filter(Boolean).pop() || path
      const entry: RepoEntry = { path, name, lastOpened: Date.now(), ...extra }
      setRepos((list) => {
        const next = [entry, ...list.filter((r) => r.path !== path)]
        save('repos', next)
        return next
      })
      return entry
    },
    [engine],
  )

  const removeRepo = (path: string) => {
    persistRepos(repos.filter((r) => r.path !== path))
    if (currentPath === path) {
      setCurrentPath(null)
      save('currentRepo', null)
    }
  }
  const deleteRepo = async (path: string) => {
    if (!engine) throw new Error(t('Git engine not ready'))
    await engine.deleteRepo(path)
    removeRepo(path)
  }
  const updateRepo = (path: string, patch: Partial<RepoEntry>) => persistRepos(repos.map((r) => (r.path === path ? { ...r, ...patch } : r)))
  const openRepo = (path: string) => {
    setCurrentPath(path)
    save('currentRepo', path)
    setRepos((list) => {
      const next = list.map((r) => (r.path === path ? { ...r, lastOpened: Date.now() } : r))
      save('repos', next)
      return next
    })
    setVersion((v) => v + 1)
  }

  // ----- cuentas -----
  const connectAccount = async (id: ProviderId, secret: string, meta: Partial<Account> = {}) => {
    const p = makeProvider(id, secret, persistSecret(id))
    const me = await p.me()
    await setSecret(`hosting.${id}`, secret)
    const acc: Account = { provider: id, login: me.login, name: me.name, avatarUrl: me.avatarUrl, ...meta }
    const next = [...accounts.filter((a) => a.provider !== id), acc]
    setAccounts(next)
    save('accounts', next)
    setProviders((ps) => ({ ...ps, [id]: p }))
    return acc
  }
  const disconnectAccount = async (id: ProviderId) => {
    await setSecret(`hosting.${id}`, null)
    const next = accounts.filter((a) => a.provider !== id)
    setAccounts(next)
    save('accounts', next)
    setProviders((ps) => {
      const n = { ...ps }
      delete n[id]
      return n
    })
  }

  const hosting = useMemo(() => {
    if (!current?.provider || !current.fullName) return null
    const provider = providers[current.provider]
    return provider ? { provider, fullName: current.fullName } : null
  }, [current, providers])

  const authFor = useCallback(
    (url?: string | null) => {
      const parsed = parseRemote(url ?? repoState?.remotes.find((r) => r.name === 'origin')?.url)
      if (!parsed) return undefined
      if (url && !/^https?:/.test(url)) return undefined // ssh: usa las llaves del sistema
      return providers[parsed.provider]?.gitAuth()
    },
    [providers, repoState],
  )

  // ----- backend -----
  const setOrg = (o: Organization | null) => {
    setOrgState(o)
    save('orgId', o?.id ?? null)
  }
  const setProject = (p: Project | null) => {
    setProjectState(p)
    save('projectId', p?.id ?? null)
  }

  const reloadSession = useCallback(async () => {
    if (!(await loadToken())) {
      setUser(null)
      setOrgs([])
      setOrgState(null)
      setProjects([])
      setProjectState(null)
      return
    }
    // Arranque inmediato con la última sesión conocida; luego se confirma con el servidor.
    const pickOrg = (os: Organization[]) => {
      const savedOrg = load<number | null>('orgId', null)
      return os.find((x) => x.id === savedOrg) ?? os[0] ?? null
    }
    const cached = peek<{ me: User; os: Organization[] }>('api:session')
    if (cached) {
      setUser((u) => u ?? cached.me)
      setOrgs((cur) => (cur.length ? cur : cached.os))
      setOrgState((cur) => cur ?? pickOrg(cached.os))
    }
    try {
      const me = await api.me()
      setUser(me)
      const os = await api.organizations()
      put('api:session', { me, os })
      setOrgs(os)
      const o = pickOrg(os)
      setOrgState((cur) => (cur && o && cur.id === o.id ? cur : o))
    } catch (e: any) {
      if (e.status === 401) {
        clearCache()
        await setToken(null)
        setUser(null)
        setOrgs([])
        setOrgState(null)
        setProjects([])
        setProjectState(null)
      } else toast(e.message, 'error')
    }
  }, [toast])

  useEffect(() => {
    if (ready) reloadSession()
  }, [ready, reloadSession])

  useEffect(() => {
    if (!org) {
      setProjects([])
      setPermissions([])
      return
    }
    const key = `api:org${org.id}:projects`
    const apply = ([ps, perms]: [Project[], { permissions: string[]; role: string | null }]) => {
      setProjects(ps)
      setPermissions(perms.permissions)
      setRole(perms.role)
      const saved = load<number | null>('projectId', null)
      const p = ps.find((x) => x.id === saved) ?? ps[0] ?? null
      setProjectState((cur) => (cur && p && cur.id === p.id ? cur : p))
    }
    const cached = peek<[Project[], { permissions: string[]; role: string | null }]>(key)
    if (cached) apply(cached)
    ;(async () => {
      try {
        const [ps, perms] = await Promise.all([api.projects(org.id), api.permissions(org.id)])
        put(key, [ps, perms])
        apply([ps, perms])
      } catch (e: any) {
        toast(e.message, 'error')
      }
    })()
  }, [org, toast])

  const signIn = async (t: string, u: User) => {
    // Nada de la sesión anterior (otra cuenta) debe sobrevivir al cambio de usuario.
    clearCache()
    setOrgs([])
    setOrgState(null)
    setProjects([])
    setProjectState(null)
    await setToken(t)
    setUser(u)
    await reloadSession()
  }
  const clearSession = async () => {
    await setToken(null)
    clearCache()
    setUser(null)
    setOrgs([])
    setOrgState(null)
    setProjects([])
    setProjectState(null)
  }
  const signOut = async () => {
    await api.logout().catch(() => undefined)
    await clearSession()
  }
  const deleteAccount = async () => {
    await api.deleteMe()
    await clearSession()
    return true as const
  }
  const can = useCallback((perm: string) => permissions.includes(perm), [permissions])

  const reportGitEvent = useCallback(
    (e: Record<string, unknown>) => {
      const pid = current?.projectId ?? project?.id
      if (!user || !pid) return
      const text = `${e.branch ?? ''} ${e.pr_title ?? ''}`
      const keys = findCardKeys(text)
      if (!keys.length) return
      api
        .event(pid, { repository: current?.fullName ?? current?.name, ...e })
        .then(() => setVersion((v) => v + 1))
        .catch(() => undefined)
    },
    [current, project, user],
  )

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>, okText?: string | ((r: T) => string)) => {
      setBusy(label)
      try {
        const r = await fn()
        if (okText) toast(typeof okText === 'function' ? okText(r) : okText)
        return r
      } catch (e: any) {
        toast(e?.message || String(e), 'error')
        return undefined
      } finally {
        setBusy(null)
        setVersion((v) => v + 1)
      }
    },
    [toast],
  )

  if (!engine) return <div className="boot">gitos</div>

  const value: Store = {
    ready,
    engine,
    caps,
    repos,
    addRepo,
    removeRepo,
    deleteRepo,
    updateRepo,
    current,
    cloudRepos,
    refreshCloudRepos,
    forgetCloudRepo,
    openRepo,
    repoState,
    repoError,
    refresh,
    version,
    bump,
    accounts,
    providers,
    connectAccount,
    disconnectAccount,
    hosting,
    authFor,
    user,
    orgs,
    org,
    setOrg,
    permissions,
    role,
    can,
    projects,
    project,
    setProject,
    reloadSession,
    signIn,
    signOut,
    deleteAccount,
    reportGitEvent,
    toasts,
    toast,
    busy,
    run,
    theme,
    setTheme: setThemeState,
    paletteOpen,
    setPaletteOpen,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
