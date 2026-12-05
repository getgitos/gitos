import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { repoKey, type HostRepo, type ProviderId } from '../lib/hosting'
import { api } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Empty, Loading, ProviderIcon, Spinner } from '../ui/misc'
import { ago } from '../ui/format'
import { useCached } from '../lib/cache'
import { t, tn } from '../lib/i18n'

type Tab = 'mine' | 'clone' | 'new' | 'open'

export function Repos() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'mine'
  const setTab = (tab: Tab) => setParams({ tab })
  const s = useStore()
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Repositories')}</h1>
        <nav className="tabs">
          <button className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}>
            {t('My repos')}
          </button>
          <button className={tab === 'clone' ? 'active' : ''} onClick={() => setTab('clone')}>
            {t('Clone')}
          </button>
          <button className={tab === 'new' ? 'active' : ''} onClick={() => setTab('new')}>
            {t('Create')}
          </button>
          {(s.caps.engine === 'cli' || s.engine.localRepos) && (
            <button className={tab === 'open' ? 'active' : ''} onClick={() => setTab('open')}>
              {t('Open folder')}
            </button>
          )}
        </nav>
      </div>
      {tab === 'mine' && <MyRepos onClone={() => setTab('clone')} />}
      {tab === 'clone' && <CloneRepo key={params.get('url') ?? ''} />}
      {tab === 'new' && <NewRepo />}
      {tab === 'open' && <OpenFolder />}
    </main>
  )
}

function MyRepos({ onClone }: { onClone: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const list = s.repos.filter((r) => (r.name + (r.fullName ?? '')).toLowerCase().includes(q.toLowerCase()))
  useEffect(() => {
    s.refreshCloudRepos()
  }, [])
  if (!s.repos.length)
    return (
      <>
        {!s.cloudRepos.length && (
          <div className="card">
            <Empty icon="folder" title={t('No repositories yet')}>
              <p>{t('Clone one from GitHub or Bitbucket, or create a new one.')}</p>
              <button className="btn primary" onClick={onClone}>
                {t('Clone repository')}
              </button>
            </Empty>
          </div>
        )}
        <CloudRepos />
      </>
    )
  return (
    <>
    <div className="card">
      <div className="row" style={{ padding: 12, gap: 8 }}>
        <input className="input" placeholder={t('Filter repos')} value={q} onChange={(e) => setQ(e.target.value)} />
        {Object.keys(s.providers).length > 0 && (
          <button className="btn secondary" style={{ flexShrink: 0 }} onClick={onClone} title={t('Browse and search your GitHub or Bitbucket repos')}>
            <Icon name="search" /> {t('Search {provider}', { provider: s.providers.github ? 'GitHub' : 'Bitbucket' })}
          </button>
        )}
      </div>
      {list.map((r) => (
        <div key={r.path} className={`list-row ${s.current?.path === r.path ? 'sel' : ''}`} onClick={() => (s.openRepo(r.path), nav('/history'))}>
          <ProviderIcon provider={r.provider} />
          <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <b className="ellipsis" style={{ color: 'var(--heading)' }}>
              {r.name}
            </b>
            <span className="small muted ellipsis">{r.fullName ? `${r.fullName} · ${r.path}` : r.path}</span>
          </div>
          {r.lastOpened && <span className="small muted hide-mobile">{ago(r.lastOpened / 1000)}</span>}
          <ProjectLink path={r.path} />
          <button
            className="icon-btn"
            title={t('Remove from list (does not delete files)')}
            onClick={(e) => {
              e.stopPropagation()
              s.removeRepo(r.path)
            }}
          >
            <Icon name="x" />
          </button>
          <DeleteRepoButton path={r.path} name={r.name} />
        </div>
      ))}
    </div>
    <CloudRepos />
    </>
  )
}

// Borra la carpeta del repo en este dispositivo. En escritorio va a la papelera; en móvil se borra.
// Antes avisa si hay cambios sin commitear o commits sin subir, que se perderían.
function DeleteRepoButton({ path, name, onDeleted }: { path: string; name: string; onDeleted?: () => void }) {
  const s = useStore()
  const desktop = s.caps.engine === 'cli'
  const del = async () => {
    const st = await s.engine.state(path).catch(() => null)
    const risks = [
      st?.files.length ? tn(st.files.length, '{n} file with uncommitted changes', '{n} files with uncommitted changes') : '',
      st?.ahead ? tn(st.ahead, '{n} unpushed commit', '{n} unpushed commits') : '',
      st && !st.upstream && st.headSha ? t('the current branch is not published') : '',
    ].filter(Boolean)
    const where = desktop ? t('The folder {path} will be moved to the trash.', { path }) : t('It will be deleted from this device and cannot be undone.')
    const warn = risks.length ? `\n\n${t('Heads up: {risks}. That is lost if it is not stored somewhere else.', { risks: risks.join(', ') })}` : ''
    if (!confirm(t('Delete {name}?', { name }) + `\n\n${where} ` + t('The repo on GitHub/Bitbucket is not touched.') + warn)) return
    const ok = await s.run(t('Deleting…'), () => s.deleteRepo(path).then(() => true), desktop ? t('{name} moved to the trash', { name }) : t('{name} deleted from the device', { name }))
    if (ok !== undefined) onDeleted?.()
  }
  return (
    <button
      className="icon-btn"
      title={desktop ? t('Delete from disk (move to trash)') : t('Delete from device')}
      onClick={(e) => {
        e.stopPropagation()
        del()
      }}
    >
      <Icon name="trash" />
    </button>
  )
}

// Repos de tu cuenta que todavía no están en este dispositivo. Solo se guarda la URL:
// al clonar se usan las credenciales de este dispositivo.
function CloudRepos() {
  const s = useStore()
  const nav = useNavigate()
  if (!s.user || !s.cloudRepos.length) return null
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="row" style={{ padding: '12px 12px 4px', gap: 8 }}>
        <Icon name="cloud" />
        <b style={{ color: 'var(--heading)' }}>{t('On your other devices')}</b>
        <span className="small muted">{s.cloudRepos.length}</span>
      </div>
      <p className="small muted" style={{ padding: '0 12px 8px', margin: 0 }}>
        {t('Your account only stores the URL. Cloning uses this device\'s credentials.')}
      </p>
      {s.cloudRepos.map((r) => (
        <div key={r.id} className="list-row">
          <ProviderIcon provider={(r.provider ?? undefined) as ProviderId | undefined} />
          <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <b className="ellipsis" style={{ color: 'var(--heading)' }}>
              {r.name}
            </b>
            <span className="small muted ellipsis">{r.full_name ?? r.clone_url}</span>
          </div>
          <button className="btn primary sm" onClick={() => nav(`/repos?tab=clone&url=${encodeURIComponent(r.clone_url)}`)}>
            <Icon name="download" /> {t('Click to clone')}
          </button>
          <button
            className="icon-btn"
            title={t('Forget on all devices (nothing is deleted on GitHub/Bitbucket)')}
            onClick={() => s.run(t('Forgetting…'), () => s.forgetCloudRepo(r.id), t('{name} is no longer shown on your devices', { name: r.name }))}
          >
            <Icon name="x" />
          </button>
        </div>
      ))}
    </div>
  )
}

function ProjectLink({ path }: { path: string }) {
  const s = useStore()
  const repo = s.repos.find((r) => r.path === path)
  if (!s.user || !s.projects.length || !repo) return null
  return (
    <select
      className="select hide-mobile"
      style={{ width: 150, height: 30, fontSize: 12 }}
      value={repo.projectId ?? ''}
      onClick={(e) => e.stopPropagation()}
      onChange={async (e) => {
        const pid = e.target.value ? +e.target.value : undefined
        s.updateRepo(path, { projectId: pid })
        if (pid && repo.fullName && repo.provider) {
          await api.addRepository(pid, { provider: repo.provider, full_name: repo.fullName }).catch(() => undefined)
        }
      }}
      title={t('Gitos project it belongs to')}
    >
      <option value="">{t('No project')}</option>
      {s.projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.key} · {p.name}
        </option>
      ))}
    </select>
  )
}

function useDestination(name: string) {
  const s = useStore()
  const [base, setBase] = useState('')
  useEffect(() => {
    s.engine.defaultCloneDir().then(setBase)
  }, [s.engine])
  const sep = base.includes('\\') ? '\\' : '/'
  return { base, setBase, dest: base && name ? `${base.replace(/[\\/]$/, '')}${sep}${name}` : '' }
}

function CloneRepo() {
  const s = useStore()
  const nav = useNavigate()
  const providers = Object.keys(s.providers) as ProviderId[]
  const [sp] = useSearchParams()
  const linkUrl = sp.get('url') ?? ''
  const [prov, setProv] = useState<ProviderId | 'url'>(linkUrl ? 'url' : (providers[0] ?? 'url'))
  const [q, setQ] = useState('')
  const [url, setUrl] = useState(linkUrl)
  const [selected, setSelected] = useState<HostRepo | null>(null)
  const [useSsh, setUseSsh] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const name = selected?.name ?? url.replace(/\.git$/, '').split(/[/:]/).pop() ?? ''
  const { base, setBase, dest } = useDestination(name)

  const hp = prov === 'url' ? undefined : s.providers[prov]
  const rq = useCached<HostRepo[]>(hp ? `${hp.id}:repos` : null, () => hp!.listRepos(), [hp])
  const repos = rq.data ?? null
  const error = repos ? null : rq.error

  // Búsqueda en el servidor: encuentra repos que no entraron en la lista cargada.
  const [owner, setOwner] = useState<string>('')
  const [remote, setRemote] = useState<HostRepo[]>([])
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    setRemote([])
    const term = q.trim()
    if (prov === 'url' || term.length < 2) return
    setSearching(true)
    const timer = setTimeout(() => {
      s.providers[prov]
        ?.searchRepos(term)
        .then(setRemote)
        .catch(() => setRemote([]))
        .finally(() => setSearching(false))
    }, 400)
    return () => {
      clearTimeout(timer)
      setSearching(false)
    }
  }, [q, prov, s.providers])
  const owners = useMemo(() => [...new Set((repos ?? []).map((r) => r.owner))], [repos])
  const filtered = useMemo(() => {
    const term = q.toLowerCase()
    const local = (repos ?? []).filter((r) => (!owner || r.owner === owner) && (r.fullName + ' ' + (r.description ?? '')).toLowerCase().includes(term))
    const seen = new Set(local.map((r) => r.fullName))
    return [...local, ...remote.filter((r) => !seen.has(r.fullName) && (!owner || r.owner === owner))]
  }, [repos, remote, q, owner])
  // Repos que ya están en este dispositivo → «Abrir» en vez de «Clonar».
  const localByKey = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of s.repos) {
      const k = repoKey(r.cloneUrl) ?? (r.provider && r.fullName ? `${r.provider}:${r.fullName}`.toLowerCase() : null)
      if (k) m.set(k, r.path)
    }
    return m
  }, [s.repos])
  const localPath = (r: HostRepo) => localByKey.get(`${r.provider}:${r.fullName}`.toLowerCase())
  const [cloning, setCloning] = useState<string | null>(null)

  const clone = async (target: HostRepo | null = selected) => {
    const cloneUrl = target ? (useSsh && target.sshUrl ? target.sshUrl : target.cloneUrl) : url.trim()
    const sep = base.includes('\\') ? '\\' : '/'
    const targetDest = target && target !== selected ? `${base.replace(/[\\/]$/, '')}${sep}${target.name}` : dest
    if (!cloneUrl || !targetDest) return
    const name = target?.name ?? cloneUrl.replace(/\.git$/, '').split(/[/:]/).pop() ?? ''
    const dest_ = targetDest
    // Ya está en este dispositivo (p. ej. clonado antes): abrirlo en vez de fallar con «ya existe».
    if (await s.engine.isRepo(dest_).catch(() => false)) {
      if (confirm(t('{name} is already at {path}. Open it?', { name, path: dest_ }))) {
        const r = await s.run(t('Opening…'), () => s.addRepo(dest_, target ? { provider: target.provider, fullName: target.fullName } : {}))
        if (r) {
          s.openRepo(dest_)
          nav('/history')
        }
      }
      return
    }
    setCloning(target?.fullName ?? null)
    setProgress(t('Connecting…'))
    const r = await s.run(
      t('Cloning {name}…', { name }),
      () =>
        s.engine.clone(cloneUrl, dest_, /^https?:/.test(cloneUrl) ? s.authFor(cloneUrl) : undefined, (p) =>
          setProgress(`${p.phase}${p.total ? ` ${Math.round(((p.loaded ?? 0) / p.total) * 100)}%` : ''}`),
        ),
      t('{name} cloned to {path}', { name, path: dest_ }),
    )
    setProgress(null)
    setCloning(null)
    if (r) {
      await s.addRepo(dest_, target ? { provider: target.provider, fullName: target.fullName } : {})
      s.openRepo(dest_)
      nav('/history')
    }
  }

  return (
    <div className="row split-mobile-stack" style={{ alignItems: 'stretch', gap: 16 }}>
      <div className="card" style={{ flex: 2, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="row" style={{ padding: 12, gap: 8, flexWrap: 'wrap' }}>
          {providers.map((p) => (
            <button key={p} className={`chip ${prov === p ? 'on' : ''}`} onClick={() => (setProv(p), setSelected(null))}>
              {p === 'github' ? 'GitHub' : 'Bitbucket'}
            </button>
          ))}
          <button className={`chip ${prov === 'url' ? 'on' : ''}`} onClick={() => (setProv('url'), setSelected(null))}>
            {t('From URL')}
          </button>
          {!providers.length && (
            <span className="small muted">
              {t('Connect GitHub or Bitbucket in')} <a href="#/settings/accounts">{t('Accounts')}</a> {t('to see your repos.')}
            </span>
          )}
        </div>
        {prov === 'url' ? (
          <div className="col" style={{ padding: '0 12px 16px' }}>
            <div className="field">
              <label>{t('Repository URL (HTTPS or SSH)')}</label>
              <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/org/repo.git" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
            </div>
          </div>
        ) : (
          <>
            <div className="col" style={{ padding: '0 12px 12px', gap: 8 }}>
              <input className="input" placeholder={t('Search {provider} (name or description)', { provider: prov === 'github' ? 'GitHub' : 'Bitbucket' })} value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              {owners.length > 1 && (
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button className={`chip ${!owner ? 'on' : ''}`} onClick={() => setOwner('')}>
                    {t('All')}
                  </button>
                  {owners.map((o) => (
                    <button key={o} className={`chip ${owner === o ? 'on' : ''}`} onClick={() => setOwner(owner === o ? '' : o)}>
                      {o}
                    </button>
                  ))}
                </div>
              )}
              <span className="small muted">
                {repos ? tn(filtered.length, '{n} repo', '{n} repos') + (q.trim().length >= 2 ? ' · ' + t('includes server search results') : '') : ''}
                {searching && (
                  <>
                    {' '}
                    <Spinner /> {t('searching…')}
                  </>
                )}
              </span>
            </div>
            <div style={{ overflowY: 'auto', maxHeight: '60vh' }}>
              {error && <div className="callout err" style={{ margin: 12 }}>{error}</div>}
              {!repos && !error && <Loading text={t('Loading repos…')} />}
              {repos && !filtered.length && !searching && <div className="small muted" style={{ padding: 16 }}>{t('No results.')}</div>}
              {filtered.map((r) => {
                const here = localPath(r)
                return (
                  <div key={r.fullName} className={`list-row ${selected?.fullName === r.fullName ? 'sel' : ''}`} onClick={() => setSelected(r)}>
                    {r.private ? <Icon name="lock" /> : <Icon name="folder" />}
                    <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                      <b className="ellipsis">{r.fullName}</b>
                      {r.description && <span className="small muted ellipsis">{r.description}</span>}
                    </div>
                    <span className="small muted hide-mobile">{r.updatedAt ? ago(r.updatedAt) : ''}</span>
                    {here ? (
                      <button
                        className="btn secondary sm"
                        title={here}
                        onClick={(e) => {
                          e.stopPropagation()
                          s.openRepo(here)
                          nav('/history')
                        }}
                      >
                        {t('Open repo')}
                      </button>
                    ) : (
                      <button
                        className="btn primary sm"
                        disabled={!!progress || !base}
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelected(r)
                          clone(r)
                        }}
                      >
                        {cloning === r.fullName ? <Spinner /> : <Icon name="download" />} {t('Clone')}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
      <div className="card pad col" style={{ flex: 1, minWidth: 260, gap: 14, alignSelf: 'flex-start' }}>
        <h2>{selected ? selected.fullName : name || t('Choose a repo')}</h2>
        <div className="field">
          <label>{t('Destination folder')}</label>
          <div className="row">
            <input className="input" value={base} onChange={(e) => setBase(e.target.value)} />
            {s.engine.pickDirectory && (
              <button className="btn secondary sm" onClick={async () => setBase((await s.engine.pickDirectory!()) ?? base)}>
                …
              </button>
            )}
          </div>
          {dest && <span className="small muted ellipsis">{t('Clones into {path}', { path: dest })}</span>}
        </div>
        {selected?.sshUrl && s.caps.engine === 'cli' && (
          <label className="check">
            <input type="checkbox" checked={useSsh} onChange={(e) => setUseSsh(e.target.checked)} /> {t('Use SSH (your system keys)')}
          </label>
        )}
        {progress && (
          <div className="row small">
            <Spinner /> {progress}
          </div>
        )}
        <button className="btn primary" disabled={(!selected && !url.trim()) || !!progress} onClick={() => clone()}>
          <Icon name="download" /> {t('Clone')}
        </button>
      </div>
    </div>
  )
}

function NewRepo() {
  const s = useStore()
  const nav = useNavigate()
  const providers = Object.keys(s.providers) as ProviderId[]
  const [where, setWhere] = useState<ProviderId | 'local'>(providers[0] ?? 'local')
  const [owners, setOwners] = useState<string[]>([])
  const [owner, setOwner] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [priv, setPriv] = useState(true)
  const [readme, setReadme] = useState(true)
  const slug = name.trim().replace(/\s+/g, '-')
  const { base, setBase, dest } = useDestination(slug)

  useEffect(() => {
    if (where === 'local') return
    s.providers[where]
      ?.listOwners()
      .then((o) => {
        setOwners(o)
        setOwner(o[0] ?? '')
      })
      .catch(() => setOwners([]))
  }, [where, s.providers])

  const create = async () => {
    if (!slug || !dest) return
    const r = await s.run(
      t('Creating {name}…', { name: slug }),
      async () => {
        let remote: { url: string; provider: ProviderId; fullName: string } | null = null
        const hp = where !== 'local' ? s.providers[where] : undefined
        if (hp && where !== 'local') {
          const created = await hp.createRepo({ owner, name: slug, description, private: priv })
          remote = { url: created.cloneUrl, provider: where, fullName: created.fullName }
        }
        await s.engine.init(dest, 'main')
        if (readme) {
          await s.engine.writeFile(dest, 'README.md', `# ${name.trim()}\n\n${description}\n`)
          await s.engine.stage(dest, ['README.md'])
          await s.engine.commit(dest, t('Initial commit'))
        }
        if (remote) {
          await s.engine.addRemote(dest, 'origin', remote.url)
          if (readme) await s.engine.push(dest, { remote: 'origin', branch: 'main', setUpstream: true, auth: hp!.gitAuth() })
        }
        return remote
      },
      (remote) => (remote ? t('{name} created and published', { name: remote.fullName }) : t('Local repo {name} created', { name: slug })),
    )
    if (r !== undefined) {
      await s.addRepo(dest, r ? { provider: r.provider, fullName: r.fullName } : {})
      s.openRepo(dest)
      nav('/history')
    }
  }

  return (
    <div className="card pad col" style={{ maxWidth: 640, gap: 14 }}>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {providers.map((p) => (
          <button key={p} className={`chip ${where === p ? 'on' : ''}`} onClick={() => setWhere(p)}>
            {t('On {provider}', { provider: p === 'github' ? 'GitHub' : 'Bitbucket' })}
          </button>
        ))}
        <button className={`chip ${where === 'local' ? 'on' : ''}`} onClick={() => setWhere('local')}>
          {t('Local only')}
        </button>
      </div>
      {where !== 'local' && (
        <div className="field">
          <label>{where === 'github' ? t('Owner (user or organization)') : 'Workspace'}</label>
          <select className="select" value={owner} onChange={(e) => setOwner(e.target.value)}>
            {owners.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label>{t('Name')}</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('my-service')} autoFocus />
      </div>
      <div className="field">
        <label>{t('Description')}</label>
        <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {where !== 'local' && (
        <label className="check">
          <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> {t('Private')}
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={readme} onChange={(e) => setReadme(e.target.checked)} /> {t('Create README and initial commit')}
      </label>
      <div className="field">
        <label>{t('Local folder')}</label>
        <input className="input" value={base} onChange={(e) => setBase(e.target.value)} />
        {dest && <span className="small muted">{dest}</span>}
      </div>
      <div className="row">
        <button className="btn primary" disabled={!slug} onClick={create}>
          {t('Create repository')}
        </button>
      </div>
    </div>
  )
}

function OpenFolder() {
  const s = useStore()
  const nav = useNavigate()
  const [path, setPath] = useState('')
  const [scan, setScan] = useState<{ root: string; repos: string[] } | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [scanning, setScanning] = useState(false)
  const openOne = async (p: string) => {
    const r = await s.run(t('Opening…'), () => s.addRepo(p))
    if (r) {
      s.openRepo(r.path)
      nav('/history')
    }
  }
  // Una carpeta que no es repo puede contener muchos: se buscan adentro y se agregan de una vez.
  const open = async (p: string) => {
    p = p.trim()
    if (!p) return
    setScan(null)
    if (!s.engine.findRepos || (await s.engine.isRepo(p).catch(() => false))) return openOne(p)
    setScanning(true)
    try {
      const repos = await s.engine.findRepos(p)
      if (!repos.length) return s.toast(t('No git repositories found in {path}', { path: p }), 'error')
      setScan({ root: p, repos })
      setPicked(new Set(repos.filter((r) => !s.repos.some((x) => x.path === r))))
    } catch (e: any) {
      s.toast(e.message, 'error')
    } finally {
      setScanning(false)
    }
  }
  const addPicked = async () => {
    const list = [...picked]
    const n = await s.run(t('Adding {n} repos…', { n: list.length }), async () => {
      let ok = 0
      for (const r of list) if (await s.addRepo(r).then(() => true, () => false)) ok++
      return ok
    }, (ok) => tn(ok, '{n} repo added', '{n} repos added', { n: ok }))
    if (n !== undefined) nav('/repos')
  }
  if (s.engine.localRepos) return <DeviceRepos onOpen={openOne} />
  const listed = new Set(s.repos.map((r) => r.path))
  return (
    <div className="card pad col" style={{ maxWidth: 720, gap: 14 }}>
      {s.engine.pickDirectory && (
        <button
          className="btn primary"
          style={{ alignSelf: 'flex-start' }}
          disabled={scanning}
          onClick={async () => {
            const p = await s.engine.pickDirectory!()
            if (p) open(p)
          }}
        >
          <Icon name="folder" /> {t('Choose folder…')}
        </button>
      )}
      <span className="small muted">{t('Pick a repository, or a folder that contains many: Gitos finds the repos inside.')}</span>
      <div className="field">
        <label>{t('Path to a repository or a folder of repositories')}</label>
        <div className="row">
          <input className="input" value={path} onChange={(e) => setPath(e.target.value)} placeholder={t('/Users/you/Development/project')} onKeyDown={(e) => e.key === 'Enter' && open(path)} />
          <button className="btn secondary" onClick={() => open(path)} disabled={!path || scanning}>
            {t('Open folder')}
          </button>
        </div>
      </div>
      {scanning && <Loading text={t('Looking for repositories…')} />}
      {scan && (
        <div className="col" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <b>{tn(scan.repos.length, '{n} repository in {path}', '{n} repositories in {path}', { n: scan.repos.length, path: scan.root })}</b>
            <span className="spacer" />
            <button className="btn ghost sm" onClick={() => setPicked(new Set(scan.repos.filter((r) => !listed.has(r))))}>
              {t('Select all')}
            </button>
            <button className="btn ghost sm" onClick={() => setPicked(new Set())}>
              {t('Select none')}
            </button>
            <button className="btn primary sm" disabled={!picked.size} onClick={addPicked}>
              {tn(picked.size, 'Add {n} repo', 'Add {n} repos', { n: picked.size })}
            </button>
          </div>
          <div className="card" style={{ maxHeight: 420, overflow: 'auto' }}>
            {scan.repos.map((r) => {
              const already = listed.has(r)
              return (
                <label key={r} className="list-row" style={{ cursor: already ? 'default' : 'pointer' }}>
                  <input
                    type="checkbox"
                    disabled={already}
                    checked={already || picked.has(r)}
                    onChange={(e) => {
                      const next = new Set(picked)
                      if (e.target.checked) next.add(r)
                      else next.delete(r)
                      setPicked(next)
                    }}
                  />
                  <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <b className="ellipsis" style={{ color: 'var(--heading)' }}>{r.split(/[\\/]/).pop()}</b>
                    <span className="small muted ellipsis">{r.slice(scan.root.length).replace(/^[\\/]/, '') || r}</span>
                  </div>
                  {already && <span className="pill">{t('already added')}</span>}
                </label>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// Móvil: los repos viven dentro de la app; se listan para abrir los que no están en «Mis repos».
function DeviceRepos({ onOpen }: { onOpen: (path: string) => void }) {
  const s = useStore()
  const [dirs, setDirs] = useState<string[] | null>(null)
  useEffect(() => {
    s.engine.localRepos!().then(setDirs).catch(() => setDirs([]))
  }, [s.engine])
  const listed = new Set(s.repos.map((r) => r.path))
  if (!dirs) return <Loading text={t('Looking for repos on the device…')} />
  return (
    <div className="card">
      <p className="small muted" style={{ padding: '12px 12px 4px', margin: 0 }}>
        {t('Repositories saved on this device.')}
      </p>
      {!dirs.length && <div className="small muted" style={{ padding: 16 }}>{t('No repos on the device yet. Clone one from the Clone tab.')}</div>}
      {dirs.map((d) => (
        <div key={d} className="list-row">
          <Icon name="folder" />
          <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <b className="ellipsis" style={{ color: 'var(--heading)' }}>
              {d.split('/').pop()}
            </b>
            <span className="small muted ellipsis">{listed.has(d) ? t('In My repos') : d}</span>
          </div>
          <button className="btn primary sm" onClick={() => onOpen(d)}>
            {t('Open repo')}
          </button>
          <DeleteRepoButton path={d} name={d.split('/').pop() || d} onDeleted={() => setDirs((l) => l?.filter((x) => x !== d) ?? l)} />
        </div>
      ))}
    </div>
  )
}
