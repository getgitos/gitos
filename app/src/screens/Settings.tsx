import { useEffect, useState } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, getApiUrl, setApiUrl, PROD_API, LOCAL_API, type Activity, type Column, type Invitation, type Membership, type Rule } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Loading, Spinner } from '../ui/misc'
import { ago } from '../ui/format'
import { openExternal, platformName } from '../lib/platform'
import { oauthLogin } from '../lib/oauth'
import type { Account, ProviderId } from '../lib/hosting'
import { describeActivity } from './CardDetail'

const SECTIONS = [
  { id: 'accounts', label: 'Cuentas e integraciones' },
  { id: 'server', label: 'Servidor de Gitos' },
  { id: 'profile', label: 'Perfil de git' },
  { id: 'appearance', label: 'Apariencia y atajos' },
  { id: 'org', label: 'Organización y proyectos' },
  { id: 'members', label: 'Miembros y roles' },
  { id: 'rules', label: 'Reglas del tablero' },
  { id: 'audit', label: 'Auditoría' },
]

export function Settings() {
  const { section = 'accounts' } = useParams()
  return (
    <main className="main">
      <div className="toolbar">
        <h1>Ajustes</h1>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
        <nav className="card" style={{ width: 240, padding: 8, flexShrink: 0 }}>
          {SECTIONS.map((x) => (
            <NavLink key={x.id} to={`/settings/${x.id}`} className={`side-link ${section === x.id ? 'active' : ''}`}>
              {x.label}
            </NavLink>
          ))}
        </nav>
        <div className="col" style={{ flex: 1, minWidth: 0, gap: 16 }}>
          {section === 'accounts' && <Accounts />}
          {section === 'server' && <Server />}
          {section === 'profile' && <GitProfile />}
          {section === 'appearance' && <Appearance />}
          {section === 'org' && <OrgSettings />}
          {section === 'members' && <Members />}
          {section === 'rules' && <Rules />}
          {section === 'audit' && <Audit />}
        </div>
      </div>
    </main>
  )
}

export function Accounts() {
  const s = useStore()
  const gh = s.accounts.find((a) => a.provider === 'github')
  const bb = s.accounts.find((a) => a.provider === 'bitbucket')
  const [ghToken, setGhToken] = useState('')
  const [bbUser, setBbUser] = useState('')
  const [bbEmail, setBbEmail] = useState('')
  const [bbToken, setBbToken] = useState('')
  const [bbType, setBbType] = useState<'api_token' | 'app_password'>('api_token')

  const [waiting, setWaiting] = useState<{ provider: ProviderId; ctrl: AbortController } | null>(null)

  const afterConnect = (acc: Account | undefined, id: ProviderId) => {
    if (!acc || !s.user) return
    if (id === 'github' && !s.user.github_login) api.updateMe({ github_login: acc.login }).catch(() => undefined)
    if (id === 'bitbucket' && !s.user.bitbucket_login) api.updateMe({ bitbucket_login: acc.login }).catch(() => undefined)
  }

  const connectOAuth = async (id: ProviderId) => {
    const ctrl = new AbortController()
    setWaiting({ provider: id, ctrl })
    try {
      const t = await oauthLogin(id, ctrl.signal)
      const secret =
        id === 'github'
          ? t.access_token
          : JSON.stringify({ username: '', token: t.access_token, tokenType: 'oauth', refreshToken: t.refresh_token, expiresAt: Date.now() + (t.expires_in ?? 7200) * 1000 })
      const acc = await s.run(`Conectando ${id === 'github' ? 'GitHub' : 'Bitbucket'}…`, () => s.connectAccount(id, secret, { tokenType: 'oauth' }), (a) => `${id === 'github' ? 'GitHub' : 'Bitbucket'} conectado como ${a.login}`)
      afterConnect(acc, id)
    } catch (e: any) {
      if (e?.name !== 'AbortError') s.toast(e?.message ?? String(e), 'error')
    } finally {
      setWaiting(null)
    }
  }

  const connectGh = async () => {
    const acc = await s.run('Conectando GitHub…', () => s.connectAccount('github', ghToken.trim(), { tokenType: 'pat' }), (a) => `GitHub conectado como ${a.login}`)
    if (acc) setGhToken('')
    afterConnect(acc, 'github')
  }
  const connectBb = async () => {
    const secret = JSON.stringify({ username: bbUser.trim(), email: bbEmail.trim() || undefined, token: bbToken.trim(), tokenType: bbType })
    const acc = await s.run('Conectando Bitbucket…', () => s.connectAccount('bitbucket', secret, { email: bbEmail.trim(), tokenType: bbType }), (a) => `Bitbucket conectado como ${a.login}`)
    if (acc) setBbToken('')
    afterConnect(acc, 'bitbucket')
  }

  const oauthButton = (id: ProviderId) =>
    waiting?.provider === id ? (
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <Spinner />
        <span className="small">Autoriza Gitos en el navegador que se abrió; esta pantalla se actualiza sola.</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => waiting.ctrl.abort()}>
          Cancelar
        </button>
      </div>
    ) : (
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={!!waiting || !s.user} onClick={() => connectOAuth(id)}>
          <Icon name={id} size={18} /> Conectar con {id === 'github' ? 'GitHub' : 'Bitbucket'}
        </button>
        {!s.user && <span className="small muted">Inicia sesión en Gitos para conectar con un toque.</span>}
      </div>
    )

  return (
    <>
      <div className="callout info">
        <b className="row">
          <Icon name="shield" /> Tus tokens viven en este equipo
        </b>
        <span className="small">
          Se guardan cifrados en {platformName() === 'web' ? 'el almacenamiento del navegador (solo desarrollo)' : platformName() === 'macOS' ? 'el Llavero de macOS' : platformName() === 'Windows' ? 'DPAPI de Windows' : 'el almacenamiento privado de la app'} y Gitos los usa directo contra GitHub y Bitbucket. Con «Conectar con…», el servidor de Gitos solo hace el intercambio de autorización: retiene el token cifrado hasta que este equipo lo recoge y lo borra al entregarlo. Nunca queda guardado allí.
          {s.caps.engine === 'cli' && ' Para remotos SSH se usan tus llaves del sistema.'}
        </span>
      </div>
      <div className="card pad col" style={{ gap: 12 }}>
        <div className="row">
          <Icon name="github" size={22} />
          <h2>GitHub</h2>
          <span className="spacer" />
          {gh && (
            <>
              <Avatar name={gh.login} url={gh.avatarUrl} />
              <b>{gh.login}</b>
              <button className="btn danger sm" onClick={() => s.disconnectAccount('github')}>
                Desconectar
              </button>
            </>
          )}
        </div>
        {!gh && (
          <>
            {oauthButton('github')}
            <details className="advanced">
              <summary className="small muted">Usar un token personal</summary>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
                <span className="small muted">
                  Crea un token (fine-grained o classic) con permisos de repo, pull requests, issues y workflows de lectura.{' '}
                  <a href="#" onClick={(e) => (e.preventDefault(), openExternal('https://github.com/settings/tokens/new?scopes=repo,read:org,workflow&description=Gitos'))}>
                    Crear token en GitHub
                  </a>
                </span>
                <div className="row">
                  <input className="input" type="password" placeholder="ghp_… o github_pat_…" value={ghToken} onChange={(e) => setGhToken(e.target.value)} />
                  <button className="btn" disabled={!ghToken.trim()} onClick={connectGh}>
                    Conectar
                  </button>
                </div>
              </div>
            </details>
          </>
        )}
      </div>
      <div className="card pad col" style={{ gap: 12 }}>
        <div className="row">
          <Icon name="bitbucket" size={22} />
          <h2>Bitbucket Cloud</h2>
          <span className="spacer" />
          {bb && (
            <>
              <Avatar name={bb.login} url={bb.avatarUrl} />
              <b>{bb.login}</b>
              <button className="btn danger sm" onClick={() => s.disconnectAccount('bitbucket')}>
                Desconectar
              </button>
            </>
          )}
        </div>
        {!bb && (
          <>
            {oauthButton('bitbucket')}
            <details className="advanced">
              <summary className="small muted">Usar un API token o app password</summary>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
                <div className="row">
                  <button className={`chip ${bbType === 'api_token' ? 'on' : ''}`} onClick={() => setBbType('api_token')}>
                    API token (Atlassian)
                  </button>
                  <button className={`chip ${bbType === 'app_password' ? 'on' : ''}`} onClick={() => setBbType('app_password')}>
                    App password
                  </button>
                </div>
                <span className="small muted">
                  {bbType === 'api_token' ? (
                    <>
                      Crea un API token con alcances de Bitbucket (repositorios, pull requests, issues, workspace).{' '}
                      <a href="#" onClick={(e) => (e.preventDefault(), openExternal('https://id.atlassian.com/manage-profile/security/api-tokens'))}>
                        Crear API token
                      </a>
                    </>
                  ) : (
                    'App password con permisos de cuenta (lectura), repositorios, pull requests e issues (lectura y escritura).'
                  )}
                </span>
                <div className="grid2">
                  <input className="input" placeholder="Usuario de Bitbucket" value={bbUser} onChange={(e) => setBbUser(e.target.value)} />
                  {bbType === 'api_token' && <input className="input" placeholder="Email de Atlassian" value={bbEmail} onChange={(e) => setBbEmail(e.target.value)} />}
                </div>
                <div className="row">
                  <input className="input" type="password" placeholder="Token" value={bbToken} onChange={(e) => setBbToken(e.target.value)} />
                  <button className="btn" disabled={!bbToken.trim() || !bbUser.trim()} onClick={connectBb}>
                    Conectar
                  </button>
                </div>
              </div>
            </details>
          </>
        )}
      </div>
      <div className="card pad col">
        <div className="row">
          <Icon name="cloud" size={22} />
          <h2>GitLab</h2>
          <span className="pill">próximamente</span>
        </div>
      </div>
    </>
  )
}

export function Server() {
  const s = useStore()
  const nav = useNavigate()
  const [url, setUrl] = useState(getApiUrl())
  const [status, setStatus] = useState<string | null>(null)
  const test = async (target = url) => {
    setUrl(target)
    setApiUrl(target)
    try {
      const h = await api.health()
      setStatus(`Conectado · ${h.status}${h.database ? ' · base de datos ' + h.database : ''}`)
    } catch (e: any) {
      setStatus(e.message)
    }
    await s.reloadSession() // cada servidor tiene su propia sesión
  }
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>Servidor de Gitos (backend Rails)</h2>
      <span className="small muted">Usuarios, organizaciones, permisos, tableros y tareas. Puede ser tu propio servidor.</span>
      <div className="row">
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn secondary" onClick={() => test()}>
          Probar y guardar
        </button>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className={`chip ${getApiUrl() === PROD_API ? 'on' : ''}`} onClick={() => test(PROD_API)}>
          Producción · api.getgitos.com
        </button>
        <button className={`chip ${getApiUrl() === LOCAL_API ? 'on' : ''}`} onClick={() => test(LOCAL_API)}>
          Local · localhost:3090
        </button>
      </div>
      {status && <span className="small">{status}</span>}
      {s.user ? (
        <div className="row">
          <Avatar name={s.user.name} url={s.user.avatar_url} />
          <span className="col" style={{ gap: 0 }}>
            <b>{s.user.name}</b>
            <span className="small muted">{s.user.email}</span>
          </span>
          <span className="spacer" />
          <button className="btn danger sm" onClick={() => s.signOut()}>
            Cerrar sesión
          </button>
        </div>
      ) : (
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/onboarding')}>
          Iniciar sesión o crear cuenta
        </button>
      )}
    </div>
  )
}

function GitProfile() {
  const s = useStore()
  const repo = s.current?.path ?? null
  const [scope, setScope] = useState<'global' | 'repo'>('global')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [signing, setSigning] = useState('')
  useEffect(() => {
    const r = scope === 'repo' ? repo : null
    s.engine.config(r, 'user.name').then((v) => setName(v ?? ''))
    s.engine.config(r, 'user.email').then((v) => setEmail(v ?? ''))
    s.engine.config(r, 'commit.gpgsign').then((v) => setSigning(v ?? ''))
  }, [scope, repo, s.engine])
  const save = () =>
    s.run(
      'Guardando…',
      async () => {
        const r = scope === 'repo' ? repo : null
        await s.engine.config(r, 'user.name', name)
        await s.engine.config(r, 'user.email', email)
      },
      'Perfil guardado',
    )
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>Identidad de git</h2>
      <div className="row">
        <button className={`chip ${scope === 'global' ? 'on' : ''}`} onClick={() => setScope('global')}>
          Global
        </button>
        {repo && (
          <button className={`chip ${scope === 'repo' ? 'on' : ''}`} onClick={() => setScope('repo')}>
            Solo {s.current?.name}
          </button>
        )}
      </div>
      <div className="grid2">
        <div className="field">
          <label>Nombre</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>Email</label>
          <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      </div>
      {s.caps.engine === 'cli' && (
        <span className="small muted">
          Firma de commits: {signing === 'true' ? 'activada (usa tu configuración de GPG/SSH del sistema)' : 'desactivada'}.{' '}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              s.run('Guardando…', () => s.engine.config(scope === 'repo' ? repo : null, 'commit.gpgsign', signing === 'true' ? 'false' : 'true'), 'Listo').then(() => setSigning(signing === 'true' ? 'false' : 'true'))
            }}
          >
            {signing === 'true' ? 'Desactivar' : 'Activar'}
          </a>
        </span>
      )}
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={save}>
        Guardar
      </button>
    </div>
  )
}

function Appearance() {
  const s = useStore()
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>Tema</h2>
      <div className="row">
        <button className={`chip ${s.theme === 'light' ? 'on' : ''}`} onClick={() => s.setTheme('light')}>
          Claro
        </button>
        <button className={`chip ${s.theme === 'dark' ? 'on' : ''}`} onClick={() => s.setTheme('dark')}>
          Oscuro
        </button>
      </div>
      <h2>Atajos</h2>
      <table className="small" style={{ borderCollapse: 'collapse' }}>
        <tbody>
          {[
            ['⌘K / ⌘P', 'Paleta de comandos y cambio de repo'],
            ['⇧⌘B', 'Nueva rama'],
            ['⌘↵', 'Commit (en Cambios)'],
            ['⇧⌘↵', 'Commit y push'],
            ['Doble clic en una rama', 'Checkout'],
            ['Clic derecho en commit o rama', 'Merge, rebase, cherry-pick, reset, tag…'],
          ].map(([k, v]) => (
            <tr key={k}>
              <td style={{ padding: '6px 12px 6px 0' }}>
                <span className="kbd" style={{ background: 'var(--muted-bg)' }}>{k}</span>
              </td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function OrgSettings() {
  const s = useStore()
  const [orgName, setOrgName] = useState('')
  const [pName, setPName] = useState('')
  const [pKey, setPKey] = useState('')
  if (!s.user) return <Server />
  const createOrg = async () => {
    const o = await s.run('Creando organización…', () => api.createOrganization(orgName.trim()), 'Organización creada')
    if (o) {
      setOrgName('')
      await s.reloadSession()
      s.setOrg(o)
    }
  }
  const createProject = async () => {
    if (!s.org) return
    const p = await s.run('Creando proyecto…', () => api.createProject(s.org!.id, { name: pName.trim(), key: pKey.trim().toUpperCase() }), (p) => `Proyecto ${p.key} creado`)
    if (p) {
      setPName('')
      setPKey('')
      const o = s.org
      s.setOrg(null)
      setTimeout(() => (s.setOrg(o), s.setProject(p)), 0)
    }
  }
  return (
    <>
      <div className="card pad col" style={{ gap: 12 }}>
        <h2>Organización</h2>
        {s.orgs.length > 0 && (
          <select className="select" value={s.org?.id ?? ''} onChange={(e) => s.setOrg(s.orgs.find((o) => o.id === +e.target.value) ?? null)}>
            {s.orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} · {o.role}
              </option>
            ))}
          </select>
        )}
        {s.role && <span className="small muted">Tu rol: <b>{s.role}</b> · {s.permissions.length} permisos</span>}
        <div className="row">
          <input className="input" placeholder="Nueva organización" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
          <button className="btn secondary" disabled={!orgName.trim()} onClick={createOrg}>
            Crear
          </button>
        </div>
      </div>
      {s.org && (
        <div className="card pad col" style={{ gap: 12 }}>
          <h2>Proyectos de {s.org.name}</h2>
          {s.projects.map((p) => (
            <div key={p.id} className={`list-row ${s.project?.id === p.id ? 'sel' : ''}`} onClick={() => s.setProject(p)} style={{ borderRadius: 8 }}>
              <span className="pill blue">{p.key}</span>
              <b style={{ flex: 1 }}>{p.name}</b>
              {s.project?.id === p.id && <span className="small muted">actual</span>}
            </div>
          ))}
          {s.can('project.create') ? (
            <div className="row">
              <input className="input" placeholder="Nombre del proyecto" value={pName} onChange={(e) => setPName(e.target.value)} />
              <input className="input" style={{ width: 110 }} placeholder="Clave (RKM)" value={pKey} onChange={(e) => setPKey(e.target.value.toUpperCase())} maxLength={10} />
              <button className="btn primary" disabled={!pName.trim() || pKey.length < 2} onClick={createProject}>
                Crear
              </button>
            </div>
          ) : (
            <span className="small muted">Tu rol no permite crear proyectos.</span>
          )}
        </div>
      )}
    </>
  )
}

const ROLES = ['owner', 'admin', 'maintainer', 'developer', 'viewer']
const ROLE_DESC: Record<string, string> = {
  owner: 'Todo, incluido borrar la organización',
  admin: 'Miembros, proyectos, auditoría',
  maintainer: 'Proyectos, sprints y reglas',
  developer: 'Crear y mover tareas, comentar',
  viewer: 'Solo lectura',
}

function Members() {
  const s = useStore()
  const [members, setMembers] = useState<Membership[] | null>(null)
  const [invites, setInvites] = useState<Invitation[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('developer')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!s.org) return
    api.memberships(s.org.id).then(setMembers).catch((e) => s.toast(e.message, 'error'))
    if (s.can('members.manage')) api.invitations(s.org.id).then(setInvites).catch(() => undefined)
  }, [s.org, reload]) // eslint-disable-line
  if (!s.org) return <OrgSettings />
  const manage = s.can('members.manage')
  const invite = async () => {
    const r = await s.run('Invitando…', () => api.invite(s.org!.id, email.trim(), role))
    if (r) {
      s.toast(r.type === 'membership' ? `${email} agregado` : `Invitación creada. Token para compartir: ${r.invitation?.token}`, 'info')
      setEmail('')
      setReload((x) => x + 1)
    }
  }
  return (
    <>
      <div className="card">
        <div className="table-head">
          <span style={{ flex: 1 }}>Miembros de {s.org.name}</span>
        </div>
        {!members && <Loading />}
        {members?.map((m) => (
          <div key={m.id} className="list-row" style={{ cursor: 'default' }}>
            <Avatar name={m.user.name} url={m.user.avatar_url} />
            <span className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
              <b className="ellipsis">{m.user.name}</b>
              <span className="small muted ellipsis">{m.user.email}</span>
            </span>
            {manage ? (
              <select className="select" style={{ width: 140 }} value={m.role} onChange={(e) => s.run('Cambiando rol…', () => api.updateMembership(s.org!.id, m.id, e.target.value), 'Rol actualizado').then(() => setReload((x) => x + 1))}>
                {ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            ) : (
              <span className="pill">{m.role}</span>
            )}
            {(manage || m.user.id === s.user?.id) && (
              <button className="icon-btn" title={m.user.id === s.user?.id ? 'Salir' : 'Quitar'} onClick={() => confirm(`¿Quitar a ${m.user.name}?`) && s.run('Quitando…', () => api.removeMembership(s.org!.id, m.id), 'Miembro quitado').then(() => setReload((x) => x + 1))}>
                <Icon name="x" />
              </button>
            )}
          </div>
        ))}
      </div>
      {manage && (
        <div className="card pad col" style={{ gap: 12 }}>
          <h2>Invitar</h2>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="email@empresa.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <select className="select" style={{ width: 150 }} value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <button className="btn primary" disabled={!email.includes('@')} onClick={invite}>
              Invitar
            </button>
          </div>
          {invites.map((i) => (
            <div key={i.id} className="row small">
              <span className="ellipsis" style={{ flex: 1 }}>
                {i.email} · {i.role} · token <code>{i.token}</code>
              </span>
              <button className="btn ghost sm" onClick={() => s.run('Revocando…', () => api.revokeInvitation(i.id), 'Invitación revocada').then(() => setReload((x) => x + 1))}>
                Revocar
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="card pad col">
        <h2>Roles</h2>
        {ROLES.map((r) => (
          <span key={r} className="small">
            <b>{r}</b> — {ROLE_DESC[r]}
          </span>
        ))}
      </div>
    </>
  )
}

const TRIGGERS: Record<string, string> = {
  branch_created: 'Se crea una rama con la clave',
  commit_pushed: 'Se hace push de un commit',
  pr_opened: 'Se abre el PR',
  pr_approved: 'Se aprueba el PR',
  pr_merged: 'Se hace merge del PR',
  deployed: 'Se despliega',
}

function Rules() {
  const s = useStore()
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [columns, setColumns] = useState<Column[]>([])
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!s.project) return
    api.rules(s.project.id).then(setRules)
    api.columns(s.project.id).then(setColumns)
  }, [s.project, reload])
  if (!s.project) return <OrgSettings />
  const manage = s.can('rule.manage')
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>Reglas del tablero · {s.project.key}</h2>
      <span className="small muted">Cuando pasa algo en git, la tarjeta cuya clave aparece en la rama o el título del PR se mueve sola.</span>
      {!rules && <Loading />}
      {rules?.map((r) => (
        <div key={r.id} className="row" style={{ flexWrap: 'wrap' }}>
          <label className="check" style={{ flex: 1, minWidth: 220 }}>
            <input type="checkbox" disabled={!manage} checked={r.enabled} onChange={(e) => s.run('Guardando…', () => api.updateRule(r.id, { enabled: e.target.checked })).then(() => setReload((x) => x + 1))} />
            {TRIGGERS[r.trigger] ?? r.trigger}
          </label>
          <Icon name="right" />
          <select className="select" style={{ width: 200 }} disabled={!manage} value={r.column_id} onChange={(e) => s.run('Guardando…', () => api.updateRule(r.id, { column_id: +e.target.value })).then(() => setReload((x) => x + 1))}>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {manage && (
            <button className="icon-btn" onClick={() => s.run('Borrando…', () => api.deleteRule(r.id)).then(() => setReload((x) => x + 1))}>
              <Icon name="trash" />
            </button>
          )}
        </div>
      ))}
      {manage && (
        <select
          className="select"
          style={{ width: 280 }}
          value=""
          onChange={(e) => e.target.value && columns[0] && s.run('Creando…', () => api.createRule(s.project!.id, { trigger: e.target.value, column_id: columns[0].id, enabled: true }), 'Regla creada').then(() => setReload((x) => x + 1))}
        >
          <option value="">+ Agregar regla…</option>
          {Object.entries(TRIGGERS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

function Audit() {
  const s = useStore()
  const [logs, setLogs] = useState<Activity[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!s.org) return
    api.auditLogs(s.org.id).then(setLogs).catch((e) => setError(e.message))
  }, [s.org])
  if (!s.org) return <OrgSettings />
  if (error) return <div className="callout err">{error}</div>
  return (
    <div className="card">
      <div className="table-head">
        <span style={{ flex: 1 }}>Auditoría de {s.org.name}</span>
      </div>
      {!logs && <Loading />}
      {logs?.map((a) => (
        <div key={a.id} className="list-row" style={{ cursor: 'default' }}>
          <Avatar name={a.actor?.name ?? 'Gitos'} size="xs" />
          <span className="ellipsis" style={{ flex: 1 }}>
            <b>{a.actor?.name ?? 'Gitos'}</b> {describeActivity(a)}
          </span>
          <span className="pill hide-mobile">{a.action}</span>
          <span className="small muted">{ago(a.created_at)}</span>
        </div>
      ))}
    </div>
  )
}
