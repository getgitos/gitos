import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore, type RepoEntry } from '../lib/store'
import { api, type Activity, type Card, type Notification } from '../lib/api'
import type { RepoState } from '../lib/git'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Empty, ProviderIcon, Spinner } from '../ui/misc'
import { ago } from '../ui/format'
import { describeActivity } from './CardDetail'
import { useCached } from '../lib/cache'
import { Accounts } from './Settings'

type Status = { entry: RepoEntry; state?: RepoState; error?: string }

export function useRepoStatuses() {
  const s = useStore()
  const [list, setList] = useState<Status[]>([])
  const [loading, setLoading] = useState(false)
  const load = async () => {
    setLoading(true)
    const out = await Promise.all(
      s.repos.map(async (entry) => {
        try {
          return { entry, state: await s.engine.state(entry.path) }
        } catch (e: any) {
          return { entry, error: e.message }
        }
      }),
    )
    setList(out)
    setLoading(false)
  }
  useEffect(() => {
    load()
  }, [s.repos.length, s.version]) // eslint-disable-line
  return { list, loading, load }
}

export function Home() {
  const s = useStore()
  const nav = useNavigate()
  const { list, loading } = useRepoStatuses()
  const pk = s.user && s.project ? `api:${s.user.id}:p${s.project.id}` : null
  const cards = useCached<Card[]>(pk && `${pk}:home:cards`, () => api.cards(s.project!.id, { mine: true, per_page: 20 }), [s.version]).data ?? []
  const notifs = useCached<Notification[]>(s.user ? `api:${s.user.id}:notifs:unread` : null, () => api.notifications(true), [s.version]).data ?? []
  const activity = useCached<Activity[]>(pk && `${pk}:home:activity`, async () => (await api.activities(s.project!.id)).slice(0, 12), [s.version]).data ?? []

  if (!s.repos.length && !s.accounts.length && !s.user) return <Welcome />

  const unpushed = list.reduce((n, r) => n + (r.state?.ahead ?? 0), 0)
  const unpushedRepos = list.filter((r) => (r.state?.ahead ?? 0) > 0).length
  const dirty = list.filter((r) => (r.state?.files.length ?? 0) > 0)
  const behind = list.filter((r) => (r.state?.behind ?? 0) > 0)
  const first = s.user?.name?.split(' ')[0] ?? s.accounts[0]?.name?.split(' ')[0] ?? ''

  return (
    <main className="main">
      <div className="card pad col" style={{ gap: 14 }}>
        <h1 style={{ fontSize: 24 }}>
          Hola{first ? `, ${first}` : ''}. {unpushed ? `Tienes ${unpushed} commit${unpushed > 1 ? 's' : ''} sin subir en ${unpushedRepos} repo${unpushedRepos > 1 ? 's' : ''}.` : 'Todo está subido.'}
        </h1>
        <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <Stat n={unpushed} label="commits sin subir" bg="var(--orange-10)" />
          <Stat n={dirty.length} label="repos con cambios sin commitear" bg="var(--green-10)" />
          <Stat n={behind.length} label="repos atrasados vs remoto" bg="var(--yellow-10)" />
          <Stat n={s.repos.length} label="repos en este equipo" bg="var(--blue-10)" />
        </div>
      </div>

      <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="col" style={{ flex: 2, gap: 12, minWidth: 0 }}>
          <div className="card">
            <div className="table-head">
              <span style={{ flex: 1 }}>Repositorios</span>
              {loading && <Spinner />}
              <Link to="/workspace" className="small">
                Acciones en lote
              </Link>
            </div>
            {list.map(({ entry, state, error }) => (
              <div key={entry.path} className="list-row" onClick={() => (s.openRepo(entry.path), nav(state?.files.length ? '/changes' : '/history'))}>
                <ProviderIcon provider={entry.provider} />
                <b className="ellipsis" style={{ flex: 1, color: 'var(--heading)' }}>
                  {entry.name}
                </b>
                {error ? (
                  <span className="small err-text">no disponible</span>
                ) : state ? (
                  <>
                    <span className="small muted ellipsis hide-mobile" style={{ maxWidth: 220 }}>
                      <Icon name="branch" size={12} /> {state.head ?? 'HEAD separado'}
                    </span>
                    {state.files.length > 0 && <span className="pill orange">{state.files.length} cambios</span>}
                    {state.ahead > 0 && <span className="pill blue">↑{state.ahead}</span>}
                    {state.behind > 0 && <span className="pill yellow">↓{state.behind}</span>}
                    {!state.files.length && !state.ahead && !state.behind && <span className="small muted">al día</span>}
                  </>
                ) : null}
              </div>
            ))}
            {!list.length && (
              <Empty icon="folder" title="Sin repositorios">
                <button className="btn primary" onClick={() => nav('/repos?tab=clone')}>
                  Clonar
                </button>
              </Empty>
            )}
          </div>

          {s.user && s.project && (
            <div className="card">
              <div className="table-head">
                <span style={{ flex: 1 }}>Mis tareas en {s.project.key}</span>
                <Link to="/board" className="small">
                  Tablero
                </Link>
              </div>
              {cards.map((c) => (
                <Link key={c.id} to={`/card/${c.key}`} className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <b style={{ color: 'var(--blue)', width: 90 }}>{c.key}</b>
                  <span className="ellipsis" style={{ flex: 1 }}>
                    {c.title}
                  </span>
                  {c.links_summary?.open_pull_requests ? <span className="pill green">PR abierto</span> : c.links_summary?.branches ? <span className="pill">con rama</span> : <span className="pill yellow">sin empezar</span>}
                </Link>
              ))}
              {!cards.length && <div className="small muted" style={{ padding: 16 }}>No tienes tareas asignadas.</div>}
            </div>
          )}
        </div>

        <div className="col" style={{ flex: 1, gap: 12, minWidth: 280 }}>
          {unpushedRepos > 0 && (
            <div className="card pad col">
              <h2>Push en lote</h2>
              {list
                .filter((r) => (r.state?.ahead ?? 0) > 0)
                .map((r) => (
                  <span key={r.entry.path} className="small">
                    <b>{r.entry.name}</b> · {r.state!.ahead} commit(s) en {r.state!.head}
                  </span>
                ))}
              <button className="btn primary" onClick={() => nav('/workspace')}>
                Ir a push en lote
              </button>
            </div>
          )}
          {s.user && notifs.length > 0 && (
            <div className="card pad col">
              <h2>Notificaciones</h2>
              {notifs.slice(0, 6).map((n) => (
                <Link key={n.id} to={n.card ? `/card/${n.card.key}` : '/notifications'} className="small" style={{ color: 'inherit' }}>
                  <b>{n.actor?.name}</b> {n.kind === 'mentioned' ? 'te mencionó en' : 'te asignó'} <b style={{ color: 'var(--blue)' }}>{n.data?.key}</b>
                </Link>
              ))}
            </div>
          )}
          {s.user && activity.length > 0 && (
            <div className="card pad col" style={{ gap: 4 }}>
              <h2>Actividad del equipo</h2>
              {activity.map((a) => (
                <div key={a.id} className="row small" style={{ alignItems: 'flex-start' }}>
                  <Avatar name={a.actor?.name ?? 'Gitos'} size="xs" />
                  <span>
                    <b>{a.actor?.name ?? 'Gitos'}</b> {describeActivity(a)} <span className="muted">· {ago(a.created_at)}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
          {!s.user && (
            <div className="callout info">
              <b>Conecta tu servidor de Gitos</b>
              <span className="small">Para tableros, tareas, sprints y permisos de equipo.</span>
              <button className="btn sm primary" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/onboarding')}>
                Iniciar sesión
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

function Stat({ n, label, bg }: { n: number; label: string; bg: string }) {
  return (
    <div className="stat" style={{ background: bg, flex: '1 1 150px' }}>
      <b>{n}</b>
      <span className="small">{label}</span>
    </div>
  )
}

function Welcome() {
  const nav = useNavigate()
  return (
    <main className="main" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div className="card pad col" style={{ maxWidth: 560, gap: 16, textAlign: 'center', alignItems: 'center', padding: 32 }}>
        <span className="logo-mark" style={{ width: 56, height: 56, borderRadius: 16 }}>
          <Icon name="logo" size={30} />
        </span>
        <h1 style={{ fontSize: 26, fontFamily: 'Poppins' }}>Bienvenido a Gitos</h1>
        <p className="muted" style={{ margin: 0 }}>
          Tu cliente git con tablero integrado: commits, ramas, PRs, issues y tareas en un solo lugar, en escritorio y en el teléfono.
        </p>
        <button className="btn primary" onClick={() => nav('/onboarding')}>
          Empezar
        </button>
      </div>
    </main>
  )
}

export function Onboarding() {
  const s = useStore()
  const nav = useNavigate()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError(null)
    setBusy(true)
    try {
      const r = mode === 'login' ? await api.login({ email, password }) : await api.signup({ name, email, password })
      await s.signIn(r.token, r.user)
      s.toast(`Hola, ${r.user.name}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="main">
      <div className="toolbar">
        <h1>Primera vez</h1>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => nav('/')}>
          Saltar
        </button>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="col" style={{ flex: 1, gap: 12, minWidth: 0 }}>
          <div className="card pad col" style={{ gap: 12 }}>
            <h2>1. Tu cuenta de Gitos</h2>
            {s.user ? (
              <div className="row">
                <Icon name="check" style={{ color: 'var(--green)' }} /> Sesión iniciada como <b>{s.user.email}</b>
              </div>
            ) : (
              <>
                <div className="row">
                  <button className={`chip ${mode === 'login' ? 'on' : ''}`} onClick={() => setMode('login')}>
                    Iniciar sesión
                  </button>
                  <button className={`chip ${mode === 'signup' ? 'on' : ''}`} onClick={() => setMode('signup')}>
                    Crear cuenta
                  </button>
                </div>
                {mode === 'signup' && <input className="input" placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} />}
                <input className="input" placeholder="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
                <input className="input" placeholder="Contraseña (mín. 8)" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
                {error && <span className="err-text">{error}</span>}
                <button className="btn primary" disabled={busy || !email || password.length < 8} onClick={submit}>
                  {mode === 'login' ? 'Entrar' : 'Crear cuenta'}
                </button>
                <span className="small muted">
                  Servidor: <Link to="/settings/server">cambiar</Link>
                </span>
              </>
            )}
          </div>
          <div className="card pad col">
            <h2>3. Tus repos</h2>
            <span className="small muted">Clona desde GitHub o Bitbucket, o abre una carpeta.</span>
            <button className="btn secondary" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/repos?tab=clone')}>
              Clonar repositorios
            </button>
          </div>
        </div>
        <div className="col" style={{ flex: 1, gap: 12, minWidth: 0 }}>
          <h2>2. Conecta GitHub y Bitbucket</h2>
          <Accounts />
        </div>
      </div>
    </main>
  )
}
