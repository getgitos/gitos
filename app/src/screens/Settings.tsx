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
import { LANGS, lang, setLang, t, tn } from '../lib/i18n'

const SECTIONS = [
  { id: 'accounts', label: t('Accounts & integrations') },
  { id: 'server', label: t('Gitos server') },
  { id: 'profile', label: t('Git profile') },
  { id: 'appearance', label: t('Appearance & shortcuts') },
  { id: 'org', label: t('Organization & projects') },
  { id: 'members', label: t('Members & roles') },
  { id: 'rules', label: t('Board rules') },
  { id: 'audit', label: t('Audit log') },
]

export function Settings() {
  const { section = 'accounts' } = useParams()
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Settings')}</h1>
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
      const tok = await oauthLogin(id, ctrl.signal)
      const secret =
        id === 'github'
          ? tok.access_token
          : JSON.stringify({ username: '', token: tok.access_token, tokenType: 'oauth', refreshToken: tok.refresh_token, expiresAt: Date.now() + (tok.expires_in ?? 7200) * 1000 })
      const acc = await s.run(t('Connecting {provider}…', { provider: id === 'github' ? 'GitHub' : 'Bitbucket' }), () => s.connectAccount(id, secret, { tokenType: 'oauth' }), (a) => t('{provider} connected as {login}', { provider: id === 'github' ? 'GitHub' : 'Bitbucket', login: a.login }))
      afterConnect(acc, id)
    } catch (e: any) {
      if (e?.name !== 'AbortError') s.toast(e?.message ?? String(e), 'error')
    } finally {
      setWaiting(null)
    }
  }

  const connectGh = async () => {
    const acc = await s.run(t('Connecting {provider}…', { provider: 'GitHub' }), () => s.connectAccount('github', ghToken.trim(), { tokenType: 'pat' }), (a) => t('{provider} connected as {login}', { provider: 'GitHub', login: a.login }))
    if (acc) setGhToken('')
    afterConnect(acc, 'github')
  }
  const connectBb = async () => {
    const secret = JSON.stringify({ username: bbUser.trim(), email: bbEmail.trim() || undefined, token: bbToken.trim(), tokenType: bbType })
    const acc = await s.run(t('Connecting {provider}…', { provider: 'Bitbucket' }), () => s.connectAccount('bitbucket', secret, { email: bbEmail.trim(), tokenType: bbType }), (a) => t('{provider} connected as {login}', { provider: 'Bitbucket', login: a.login }))
    if (acc) setBbToken('')
    afterConnect(acc, 'bitbucket')
  }

  const oauthButton = (id: ProviderId) =>
    waiting?.provider === id ? (
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <Spinner />
        <span className="small">{t('Authorize Gitos in the browser window that opened; this screen updates on its own.')}</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => waiting.ctrl.abort()}>
          {t('Cancel')}
        </button>
      </div>
    ) : (
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={!!waiting || !s.user} onClick={() => connectOAuth(id)}>
          <Icon name={id} size={18} /> {t('Connect with {provider}', { provider: id === 'github' ? 'GitHub' : 'Bitbucket' })}
        </button>
        {!s.user && <span className="small muted">{t('Sign in to Gitos to connect with one tap.')}</span>}
      </div>
    )

  return (
    <>
      <div className="callout info">
        <b className="row">
          <Icon name="shield" /> {t('Your tokens live on this computer')}
        </b>
        <span className="small">
          {t('They are stored encrypted in {store}, and Gitos uses them directly against GitHub and Bitbucket. With “Connect with…”, the Gitos server only handles the authorization exchange: it holds the encrypted token until this computer picks it up, and deletes it on delivery. It is never stored there.', { store: platformName() === 'web' ? t('browser storage (development only)') : platformName() === 'macOS' ? t('the macOS Keychain') : platformName() === 'Windows' ? t('Windows DPAPI') : t("the app's private storage") })}
          {s.caps.engine === 'cli' && ' ' + t('SSH remotes use your system keys.')}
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
                {t('Disconnect')}
              </button>
            </>
          )}
        </div>
        {!gh && (
          <>
            {oauthButton('github')}
            <details className="advanced">
              <summary className="small muted">{t('Use a personal access token')}</summary>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
                <span className="small muted">
                  {t('Create a token (fine-grained or classic) with read permissions for repo, pull requests, issues and workflows.')}{' '}
                  <a href="#" onClick={(e) => (e.preventDefault(), openExternal('https://github.com/settings/tokens/new?scopes=repo,read:org,workflow&description=Gitos'))}>
                    {t('Create token on GitHub')}
                  </a>
                </span>
                <div className="row">
                  <input className="input" type="password" placeholder={t('ghp_… or github_pat_…')} value={ghToken} onChange={(e) => setGhToken(e.target.value)} />
                  <button className="btn" disabled={!ghToken.trim()} onClick={connectGh}>
                    {t('Connect')}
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
                {t('Disconnect')}
              </button>
            </>
          )}
        </div>
        {!bb && (
          <>
            {oauthButton('bitbucket')}
            <details className="advanced">
              <summary className="small muted">{t('Use an API token or app password')}</summary>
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
                      {t('Create an API token with Bitbucket scopes (repositories, pull requests, issues, workspace).')}{' '}
                      <a href="#" onClick={(e) => (e.preventDefault(), openExternal('https://id.atlassian.com/manage-profile/security/api-tokens'))}>
                        {t('Create API token')}
                      </a>
                    </>
                  ) : (
                    t('App password with permissions for account (read), repositories, pull requests and issues (read and write).')
                  )}
                </span>
                <div className="grid2">
                  <input className="input" placeholder={t('Bitbucket username')} value={bbUser} onChange={(e) => setBbUser(e.target.value)} />
                  {bbType === 'api_token' && <input className="input" placeholder={t('Atlassian email')} value={bbEmail} onChange={(e) => setBbEmail(e.target.value)} />}
                </div>
                <div className="row">
                  <input className="input" type="password" placeholder="Token" value={bbToken} onChange={(e) => setBbToken(e.target.value)} />
                  <button className="btn" disabled={!bbToken.trim() || !bbUser.trim()} onClick={connectBb}>
                    {t('Connect')}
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
          <span className="pill">{t('coming soon')}</span>
        </div>
      </div>
      <DeleteAccount />
    </>
  )
}

// Required by App Store guideline 5.1.1(v): accounts created in the app can be deleted in the app.
function DeleteAccount() {
  const s = useStore()
  const nav = useNavigate()
  if (!s.user) return null
  const remove = async () => {
    if (!confirm(t('Delete your Gitos account ({email})? Organizations where you are the only member are deleted too. This cannot be undone.', { email: s.user!.email }))) return
    if (!confirm(t('Are you sure? Your account will be permanently deleted.'))) return
    const ok = await s.run(t('Deleting account…'), () => s.deleteAccount(), t('Account deleted'))
    if (ok !== undefined) nav('/')
  }
  return (
    <div className="card pad col" style={{ gap: 8 }}>
      <h2>{t('Delete account')}</h2>
      <span className="small muted">{t('Permanently deletes your Gitos account and its data on the Gitos server. Repositories on GitHub or Bitbucket are not touched.')}</span>
      <button className="btn danger" style={{ alignSelf: 'flex-start' }} onClick={remove}>
        {t('Delete account')}
      </button>
    </div>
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
      setStatus(t('Connected · {status}', { status: h.status }) + (h.database ? ' · ' + t('database {db}', { db: h.database }) : ''))
    } catch (e: any) {
      setStatus(e.message)
    }
    await s.reloadSession() // cada servidor tiene su propia sesión
  }
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>{t('Gitos server (Rails backend)')}</h2>
      <span className="small muted">{t('Users, organizations, permissions, boards and tasks. It can be your own server.')}</span>
      <div className="row">
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn secondary" onClick={() => test()}>
          {t('Test and save')}
        </button>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className={`chip ${getApiUrl() === PROD_API ? 'on' : ''}`} onClick={() => test(PROD_API)}>
          {t('Production')} · api.getgitos.com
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
            {t('Sign out')}
          </button>
        </div>
      ) : (
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/onboarding')}>
          {t('Sign in or create account')}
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
      t('Saving…'),
      async () => {
        const r = scope === 'repo' ? repo : null
        await s.engine.config(r, 'user.name', name)
        await s.engine.config(r, 'user.email', email)
      },
      t('Profile saved'),
    )
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>{t('Git identity')}</h2>
      <div className="row">
        <button className={`chip ${scope === 'global' ? 'on' : ''}`} onClick={() => setScope('global')}>
          Global
        </button>
        {repo && (
          <button className={`chip ${scope === 'repo' ? 'on' : ''}`} onClick={() => setScope('repo')}>
            {t('Only {name}', { name: s.current?.name })}
          </button>
        )}
      </div>
      <div className="grid2">
        <div className="field">
          <label>{t('Name')}</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>Email</label>
          <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      </div>
      {s.caps.engine === 'cli' && (
        <span className="small muted">
          {t('Commit signing: {state}.', { state: signing === 'true' ? t('enabled (uses your system GPG/SSH settings)') : t('disabled') })}{' '}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              s.run(t('Saving…'), () => s.engine.config(scope === 'repo' ? repo : null, 'commit.gpgsign', signing === 'true' ? 'false' : 'true'), t('Done')).then(() => setSigning(signing === 'true' ? 'false' : 'true'))
            }}
          >
            {signing === 'true' ? t('Disable') : t('Enable')}
          </a>
        </span>
      )}
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={save}>
        {t('Save')}
      </button>
    </div>
  )
}

function Appearance() {
  const s = useStore()
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>{t('Theme')}</h2>
      <div className="row">
        <button className={`chip ${s.theme === 'light' ? 'on' : ''}`} onClick={() => s.setTheme('light')}>
          {t('Light')}
        </button>
        <button className={`chip ${s.theme === 'dark' ? 'on' : ''}`} onClick={() => s.setTheme('dark')}>
          {t('Dark')}
        </button>
      </div>
      <h2>{t('Language')}</h2>
      <div className="row">
        {LANGS.map((l) => (
          <button key={l.id} className={`chip ${lang === l.id ? 'on' : ''}`} onClick={() => lang !== l.id && setLang(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      <h2>{t('Shortcuts')}</h2>
      <table className="small" style={{ borderCollapse: 'collapse' }}>
        <tbody>
          {[
            ['⌘K / ⌘P', t('Command palette and repo switcher')],
            ['⇧⌘B', t('New branch')],
            ['⌘↵', t('Commit (in Changes)')],
            ['⇧⌘↵', t('Commit and push')],
            [t('Double-click a branch'), t('Checkout')],
            [t('Right-click a commit or branch'), t('Merge, rebase, cherry-pick, reset, tag…')],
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
    const o = await s.run(t('Creating organization…'), () => api.createOrganization(orgName.trim()), t('Organization created'))
    if (o) {
      setOrgName('')
      await s.reloadSession()
      s.setOrg(o)
    }
  }
  const createProject = async () => {
    if (!s.org) return
    const p = await s.run(t('Creating project…'), () => api.createProject(s.org!.id, { name: pName.trim(), key: pKey.trim().toUpperCase() }), (p) => t('Project {key} created', { key: p.key }))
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
        <h2>{t('Organization')}</h2>
        {s.orgs.length > 0 && (
          <select className="select" value={s.org?.id ?? ''} onChange={(e) => s.setOrg(s.orgs.find((o) => o.id === +e.target.value) ?? null)}>
            {s.orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} · {o.role}
              </option>
            ))}
          </select>
        )}
        {s.role && <span className="small muted">{t('Your role:')} <b>{s.role}</b> · {tn(s.permissions.length, '{n} permission', '{n} permissions')}</span>}
        <div className="row">
          <input className="input" placeholder={t('New organization')} value={orgName} onChange={(e) => setOrgName(e.target.value)} />
          <button className="btn secondary" disabled={!orgName.trim()} onClick={createOrg}>
            {t('Create')}
          </button>
        </div>
      </div>
      {s.org && (
        <div className="card pad col" style={{ gap: 12 }}>
          <h2>{t('Projects in {name}', { name: s.org.name })}</h2>
          {s.projects.map((p) => (
            <div key={p.id} className={`list-row ${s.project?.id === p.id ? 'sel' : ''}`} onClick={() => s.setProject(p)} style={{ borderRadius: 8 }}>
              <span className="pill blue">{p.key}</span>
              <b style={{ flex: 1 }}>{p.name}</b>
              {s.project?.id === p.id && <span className="small muted">{t('current')}</span>}
            </div>
          ))}
          {s.can('project.create') ? (
            <div className="row">
              <input className="input" placeholder={t('Project name')} value={pName} onChange={(e) => setPName(e.target.value)} />
              <input className="input" style={{ width: 110 }} placeholder={t('Key (RKM)')} value={pKey} onChange={(e) => setPKey(e.target.value.toUpperCase())} maxLength={10} />
              <button className="btn primary" disabled={!pName.trim() || pKey.length < 2} onClick={createProject}>
                {t('Create')}
              </button>
            </div>
          ) : (
            <span className="small muted">{t('Your role cannot create projects.')}</span>
          )}
        </div>
      )}
    </>
  )
}

const ROLES = ['owner', 'admin', 'maintainer', 'developer', 'viewer']
const ROLE_DESC: Record<string, string> = {
  owner: t('Everything, including deleting the organization'),
  admin: t('Members, projects, audit log'),
  maintainer: t('Projects, sprints and rules'),
  developer: t('Create and move tasks, comment'),
  viewer: t('Read only'),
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
    const r = await s.run(t('Inviting…'), () => api.invite(s.org!.id, email.trim(), role))
    if (r) {
      s.toast(r.type === 'membership' ? t('{email} added', { email }) : t('Invitation created. Token to share: {token}', { token: r.invitation?.token }), 'info')
      setEmail('')
      setReload((x) => x + 1)
    }
  }
  return (
    <>
      <div className="card">
        <div className="table-head">
          <span style={{ flex: 1 }}>{t('Members of {name}', { name: s.org.name })}</span>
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
              <select className="select" style={{ width: 140 }} value={m.role} onChange={(e) => s.run(t('Changing role…'), () => api.updateMembership(s.org!.id, m.id, e.target.value), t('Role updated')).then(() => setReload((x) => x + 1))}>
                {ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            ) : (
              <span className="pill">{m.role}</span>
            )}
            {(manage || m.user.id === s.user?.id) && (
              <button className="icon-btn" title={m.user.id === s.user?.id ? t('Leave') : t('Remove')} onClick={() => confirm(t('Remove {name}?', { name: m.user.name })) && s.run(t('Removing…'), () => api.removeMembership(s.org!.id, m.id), t('Member removed')).then(() => setReload((x) => x + 1))}>
                <Icon name="x" />
              </button>
            )}
          </div>
        ))}
      </div>
      {manage && (
        <div className="card pad col" style={{ gap: 12 }}>
          <h2>{t('Invite')}</h2>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder={t('email@company.com')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <select className="select" style={{ width: 150 }} value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <button className="btn primary" disabled={!email.includes('@')} onClick={invite}>
              {t('Invite')}
            </button>
          </div>
          {invites.map((i) => (
            <div key={i.id} className="row small">
              <span className="ellipsis" style={{ flex: 1 }}>
                {i.email} · {i.role} · token <code>{i.token}</code>
              </span>
              <button className="btn ghost sm" onClick={() => s.run(t('Revoking…'), () => api.revokeInvitation(i.id), t('Invitation revoked')).then(() => setReload((x) => x + 1))}>
                {t('Revoke')}
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="card pad col">
        <h2>{t('Roles')}</h2>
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
  branch_created: t('A branch is created with the key'),
  commit_pushed: t('A commit is pushed'),
  pr_opened: t('The PR is opened'),
  pr_approved: t('The PR is approved'),
  pr_merged: t('The PR is merged'),
  deployed: t('It is deployed'),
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
      <h2>{t('Board rules · {key}', { key: s.project.key })}</h2>
      <span className="small muted">{t('When something happens in git, the card whose key appears in the branch name or PR title moves on its own.')}</span>
      {!rules && <Loading />}
      {rules?.map((r) => (
        <div key={r.id} className="row" style={{ flexWrap: 'wrap' }}>
          <label className="check" style={{ flex: 1, minWidth: 220 }}>
            <input type="checkbox" disabled={!manage} checked={r.enabled} onChange={(e) => s.run(t('Saving…'), () => api.updateRule(r.id, { enabled: e.target.checked })).then(() => setReload((x) => x + 1))} />
            {TRIGGERS[r.trigger] ?? r.trigger}
          </label>
          <Icon name="right" />
          <select className="select" style={{ width: 200 }} disabled={!manage} value={r.column_id} onChange={(e) => s.run(t('Saving…'), () => api.updateRule(r.id, { column_id: +e.target.value })).then(() => setReload((x) => x + 1))}>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {manage && (
            <button className="icon-btn" onClick={() => s.run(t('Deleting…'), () => api.deleteRule(r.id)).then(() => setReload((x) => x + 1))}>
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
          onChange={(e) => e.target.value && columns[0] && s.run(t('Creating…'), () => api.createRule(s.project!.id, { trigger: e.target.value, column_id: columns[0].id, enabled: true }), t('Rule created')).then(() => setReload((x) => x + 1))}
        >
          <option value="">{t('+ Add rule…')}</option>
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
        <span style={{ flex: 1 }}>{t('Audit log for {name}', { name: s.org.name })}</span>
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
