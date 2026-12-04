import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { repoKey, type HostRepo, type ProviderId } from '../lib/hosting'
import { api } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Empty, Loading, ProviderIcon, Spinner } from '../ui/misc'
import { ago } from '../ui/format'

type Tab = 'mine' | 'clone' | 'new' | 'open'

export function Repos() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'mine'
  const setTab = (t: Tab) => setParams({ tab: t })
  const s = useStore()
  return (
    <main className="main">
      <div className="toolbar">
        <h1>Repositorios</h1>
        <nav className="tabs">
          <button className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}>
            Mis repos
          </button>
          <button className={tab === 'clone' ? 'active' : ''} onClick={() => setTab('clone')}>
            Clonar
          </button>
          <button className={tab === 'new' ? 'active' : ''} onClick={() => setTab('new')}>
            Crear
          </button>
          {(s.caps.engine === 'cli' || s.engine.localRepos) && (
            <button className={tab === 'open' ? 'active' : ''} onClick={() => setTab('open')}>
              Abrir carpeta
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
            <Empty icon="folder" title="Todavía no hay repositorios">
              <p>Clona uno desde GitHub o Bitbucket, o crea uno nuevo.</p>
              <button className="btn primary" onClick={onClone}>
                Clonar repositorio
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
        <input className="input" placeholder="Filtrar repos" value={q} onChange={(e) => setQ(e.target.value)} />
        {Object.keys(s.providers).length > 0 && (
          <button className="btn secondary" style={{ flexShrink: 0 }} onClick={onClone} title="Ver y buscar tus repos de GitHub o Bitbucket">
            <Icon name="search" /> Buscar en {s.providers.github ? 'GitHub' : 'Bitbucket'}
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
            title="Quitar de la lista (no borra archivos)"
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
      st?.files.length ? `${st.files.length} archivo(s) con cambios sin commitear` : '',
      st?.ahead ? `${st.ahead} commit(s) sin subir` : '',
      st && !st.upstream && st.headSha ? 'la rama actual no está publicada' : '',
    ].filter(Boolean)
    const where = desktop ? `La carpeta ${path} se moverá a la papelera.` : 'Se borrará de este dispositivo y no se puede deshacer.'
    const warn = risks.length ? `\n\nOjo: ${risks.join(', ')}. Eso se pierde si no está en otro lado.` : ''
    if (!confirm(`¿Borrar ${name}?\n\n${where} El repo en GitHub/Bitbucket no se toca.${warn}`)) return
    const ok = await s.run('Borrando…', () => s.deleteRepo(path).then(() => true), desktop ? `${name} quedó en la papelera` : `${name} borrado del dispositivo`)
    if (ok !== undefined) onDeleted?.()
  }
  return (
    <button
      className="icon-btn"
      title={desktop ? 'Borrar del disco (a la papelera)' : 'Borrar del dispositivo'}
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
        <b style={{ color: 'var(--heading)' }}>En tus otros dispositivos</b>
        <span className="small muted">{s.cloudRepos.length}</span>
      </div>
      <p className="small muted" style={{ padding: '0 12px 8px', margin: 0 }}>
        Tu cuenta guarda solo la URL. Al clonar se usan las credenciales de este dispositivo.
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
            <Icon name="download" /> Click para clonar
          </button>
          <button
            className="icon-btn"
            title="Olvidar en todos los dispositivos (no borra nada en GitHub/Bitbucket)"
            onClick={() => s.run('Olvidando…', () => s.forgetCloudRepo(r.id), `${r.name} ya no se muestra en tus dispositivos`)}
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
      title="Proyecto de Gitos al que pertenece"
    >
      <option value="">Sin proyecto</option>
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
  const [repos, setRepos] = useState<HostRepo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [url, setUrl] = useState(linkUrl)
  const [selected, setSelected] = useState<HostRepo | null>(null)
  const [useSsh, setUseSsh] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const name = selected?.name ?? url.replace(/\.git$/, '').split(/[/:]/).pop() ?? ''
  const { base, setBase, dest } = useDestination(name)

  useEffect(() => {
    if (prov === 'url') return
    setRepos(null)
    setError(null)
    s.providers[prov]
      ?.listRepos()
      .then(setRepos)
      .catch((e) => setError(e.message))
  }, [prov, s.providers])

  // Búsqueda en el servidor: encuentra repos que no entraron en la lista cargada.
  const [owner, setOwner] = useState<string>('')
  const [remote, setRemote] = useState<HostRepo[]>([])
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    setRemote([])
    const term = q.trim()
    if (prov === 'url' || term.length < 2) return
    setSearching(true)
    const t = setTimeout(() => {
      s.providers[prov]
        ?.searchRepos(term)
        .then(setRemote)
        .catch(() => setRemote([]))
        .finally(() => setSearching(false))
    }, 400)
    return () => {
      clearTimeout(t)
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
      if (confirm(`${name} ya está en ${dest_}. ¿Abrirlo?`)) {
        const r = await s.run('Abriendo…', () => s.addRepo(dest_, target ? { provider: target.provider, fullName: target.fullName } : {}))
        if (r) {
          s.openRepo(dest_)
          nav('/history')
        }
      }
      return
    }
    setCloning(target?.fullName ?? null)
    setProgress('Conectando…')
    const r = await s.run(
      `Clonando ${name}…`,
      () =>
        s.engine.clone(cloneUrl, dest_, /^https?:/.test(cloneUrl) ? s.authFor(cloneUrl) : undefined, (p) =>
          setProgress(`${p.phase}${p.total ? ` ${Math.round(((p.loaded ?? 0) / p.total) * 100)}%` : ''}`),
        ),
      `${name} clonado en ${dest_}`,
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
            Desde URL
          </button>
          {!providers.length && (
            <span className="small muted">
              Conecta GitHub o Bitbucket en <a href="#/settings/accounts">Cuentas</a> para ver tus repos.
            </span>
          )}
        </div>
        {prov === 'url' ? (
          <div className="col" style={{ padding: '0 12px 16px' }}>
            <div className="field">
              <label>URL del repositorio (HTTPS o SSH)</label>
              <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/org/repo.git" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
            </div>
          </div>
        ) : (
          <>
            <div className="col" style={{ padding: '0 12px 12px', gap: 8 }}>
              <input className="input" placeholder={`Buscar en ${prov === 'github' ? 'GitHub' : 'Bitbucket'} (nombre o descripción)`} value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              {owners.length > 1 && (
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button className={`chip ${!owner ? 'on' : ''}`} onClick={() => setOwner('')}>
                    Todos
                  </button>
                  {owners.map((o) => (
                    <button key={o} className={`chip ${owner === o ? 'on' : ''}`} onClick={() => setOwner(owner === o ? '' : o)}>
                      {o}
                    </button>
                  ))}
                </div>
              )}
              <span className="small muted">
                {repos ? `${filtered.length} repos${q.trim().length >= 2 ? ' · incluye resultados de la búsqueda en el servidor' : ''}` : ''}
                {searching && (
                  <>
                    {' '}
                    <Spinner /> buscando…
                  </>
                )}
              </span>
            </div>
            <div style={{ overflowY: 'auto', maxHeight: '60vh' }}>
              {error && <div className="callout err" style={{ margin: 12 }}>{error}</div>}
              {!repos && !error && <Loading text="Cargando repos…" />}
              {repos && !filtered.length && !searching && <div className="small muted" style={{ padding: 16 }}>Sin resultados.</div>}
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
                        Abrir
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
                        {cloning === r.fullName ? <Spinner /> : <Icon name="download" />} Clonar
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
        <h2>{selected ? selected.fullName : name || 'Elige un repo'}</h2>
        <div className="field">
          <label>Carpeta destino</label>
          <div className="row">
            <input className="input" value={base} onChange={(e) => setBase(e.target.value)} />
            {s.engine.pickDirectory && (
              <button className="btn secondary sm" onClick={async () => setBase((await s.engine.pickDirectory!()) ?? base)}>
                …
              </button>
            )}
          </div>
          {dest && <span className="small muted ellipsis">Se clona en {dest}</span>}
        </div>
        {selected?.sshUrl && s.caps.engine === 'cli' && (
          <label className="check">
            <input type="checkbox" checked={useSsh} onChange={(e) => setUseSsh(e.target.checked)} /> Usar SSH (tus llaves del sistema)
          </label>
        )}
        {progress && (
          <div className="row small">
            <Spinner /> {progress}
          </div>
        )}
        <button className="btn primary" disabled={(!selected && !url.trim()) || !!progress} onClick={() => clone()}>
          <Icon name="download" /> Clonar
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
      `Creando ${slug}…`,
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
          await s.engine.commit(dest, 'Primer commit')
        }
        if (remote) {
          await s.engine.addRemote(dest, 'origin', remote.url)
          if (readme) await s.engine.push(dest, { remote: 'origin', branch: 'main', setUpstream: true, auth: hp!.gitAuth() })
        }
        return remote
      },
      (remote) => (remote ? `${remote.fullName} creado y publicado` : `Repo local ${slug} creado`),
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
            En {p === 'github' ? 'GitHub' : 'Bitbucket'}
          </button>
        ))}
        <button className={`chip ${where === 'local' ? 'on' : ''}`} onClick={() => setWhere('local')}>
          Solo local
        </button>
      </div>
      {where !== 'local' && (
        <div className="field">
          <label>{where === 'github' ? 'Dueño (usuario u organización)' : 'Workspace'}</label>
          <select className="select" value={owner} onChange={(e) => setOwner(e.target.value)}>
            {owners.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label>Nombre</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="mi-servicio" autoFocus />
      </div>
      <div className="field">
        <label>Descripción</label>
        <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {where !== 'local' && (
        <label className="check">
          <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Privado
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={readme} onChange={(e) => setReadme(e.target.checked)} /> Crear README y primer commit
      </label>
      <div className="field">
        <label>Carpeta local</label>
        <input className="input" value={base} onChange={(e) => setBase(e.target.value)} />
        {dest && <span className="small muted">{dest}</span>}
      </div>
      <div className="row">
        <button className="btn primary" disabled={!slug} onClick={create}>
          Crear repositorio
        </button>
      </div>
    </div>
  )
}

function OpenFolder() {
  const s = useStore()
  const nav = useNavigate()
  const [path, setPath] = useState('')
  const open = async (p: string) => {
    const r = await s.run('Abriendo…', () => s.addRepo(p))
    if (r) {
      s.openRepo(r.path)
      nav('/history')
    }
  }
  if (s.engine.localRepos) return <DeviceRepos onOpen={open} />
  return (
    <div className="card pad col" style={{ maxWidth: 640, gap: 14 }}>
      {s.engine.pickDirectory && (
        <button
          className="btn primary"
          style={{ alignSelf: 'flex-start' }}
          onClick={async () => {
            const p = await s.engine.pickDirectory!()
            if (p) open(p)
          }}
        >
          <Icon name="folder" /> Elegir carpeta…
        </button>
      )}
      <div className="field">
        <label>Ruta de un repositorio git existente</label>
        <div className="row">
          <input className="input" value={path} onChange={(e) => setPath(e.target.value)} placeholder="/Users/tu/Development/proyecto" onKeyDown={(e) => e.key === 'Enter' && open(path)} />
          <button className="btn secondary" onClick={() => open(path)} disabled={!path}>
            Abrir
          </button>
        </div>
      </div>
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
  if (!dirs) return <Loading text="Buscando repos en el dispositivo…" />
  return (
    <div className="card">
      <p className="small muted" style={{ padding: '12px 12px 4px', margin: 0 }}>
        Repositorios guardados en este dispositivo.
      </p>
      {!dirs.length && <div className="small muted" style={{ padding: 16 }}>Todavía no hay repos en el dispositivo. Clona uno desde la pestaña Clonar.</div>}
      {dirs.map((d) => (
        <div key={d} className="list-row">
          <Icon name="folder" />
          <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <b className="ellipsis" style={{ color: 'var(--heading)' }}>
              {d.split('/').pop()}
            </b>
            <span className="small muted ellipsis">{listed.has(d) ? 'En Mis repos' : d}</span>
          </div>
          <button className="btn primary sm" onClick={() => onOpen(d)}>
            Abrir
          </button>
          <DeleteRepoButton path={d} name={d.split('/').pop() || d} onDeleted={() => setDirs((l) => l?.filter((x) => x !== d) ?? l)} />
        </div>
      ))}
    </div>
  )
}
