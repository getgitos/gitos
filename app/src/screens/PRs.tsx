import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Check, PRComment, PRFile, PRReview, PullRequest, TimelineEvent, HostUser } from '../lib/hosting'
import { latestByAuthor } from '../lib/hosting/github'
import { findCardKeys } from '../lib/cards'
import { api } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Empty, FileStat, Loading, PRStatePill } from '../ui/misc'
import { Markdown } from '../ui/Markdown'
import { DiffView } from '../ui/DiffView'
import { ago, dateTime } from '../ui/format'
import { openExternal } from '../lib/platform'

export function NeedHosting({ children }: { children: React.ReactNode }) {
  const s = useStore()
  const nav = useNavigate()
  if (s.hosting) return <>{children}</>
  const parsed = s.current?.provider
  return (
    <main className="main">
      <div className="card">
        <Empty icon="pr" title={parsed ? `Conecta tu cuenta de ${parsed === 'github' ? 'GitHub' : 'Bitbucket'}` : 'Este repo no tiene un remoto de GitHub o Bitbucket'}>
          <p>{parsed ? 'Gitos usa tu token para ver y crear PRs e issues.' : 'Agrega un remoto origin de GitHub o Bitbucket en Ramas → Remotos.'}</p>
          {parsed && (
            <button className="btn primary" onClick={() => nav('/settings/accounts')}>
              Conectar cuenta
            </button>
          )}
        </Empty>
      </div>
    </main>
  )
}

type Scope = 'open' | 'mine' | 'review' | 'closed'

export function PRList() {
  const s = useStore()
  const nav = useNavigate()
  const { provider, fullName } = s.hosting!
  const [prs, setPrs] = useState<PullRequest[] | null>(null)
  const [me, setMe] = useState<HostUser | null>(null)
  const [scope, setScope] = useState<Scope>('open')
  const [view, setView] = useState<'list' | 'timeline'>('list')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPrs(null)
    setError(null)
    provider
      .listPRs(fullName, scope === 'closed' || view === 'timeline' ? 'all' : 'open')
      .then(setPrs)
      .catch((e) => setError(e.message))
    provider.me().then(setMe).catch(() => undefined)
  }, [provider, fullName, scope, view, s.version])

  const list = useMemo(() => {
    if (!prs) return []
    if (scope === 'mine') return prs.filter((p) => p.author.login === me?.login)
    if (scope === 'review') return prs.filter((p) => p.reviewers?.some((r) => r.login === me?.login))
    if (scope === 'closed') return prs.filter((p) => p.state === 'closed' || p.state === 'merged')
    return prs
  }, [prs, scope, me])

  return (
    <main className="main">
      <div className="toolbar">
        <h1>Pull requests</h1>
        <span className="small muted">{fullName}</span>
        <nav className="tabs">
          <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>
            Lista
          </button>
          <button className={view === 'timeline' ? 'active' : ''} onClick={() => setView('timeline')}>
            Línea de tiempo
          </button>
        </nav>
        <span className="spacer" />
        <button className="btn primary sm" onClick={() => nav('/prs/new')}>
          <Icon name="plus" /> Crear PR
        </button>
      </div>
      {view === 'list' && (
        <div className="toolbar">
          {(['open', 'mine', 'review', 'closed'] as Scope[]).map((sc) => (
            <button key={sc} className={`chip ${scope === sc ? 'on' : ''}`} onClick={() => setScope(sc)}>
              {{ open: 'Abiertos', mine: 'Míos', review: 'Me piden revisión', closed: 'Cerrados' }[sc]}
            </button>
          ))}
        </div>
      )}
      {error && <div className="callout err">{error}</div>}
      {!prs && !error && <Loading />}
      {prs && view === 'timeline' && <PRTimelineChart prs={prs} />}
      {prs && view === 'list' && (
        <div className="card">
          {!list.length && <Empty icon="pr" title="No hay PRs aquí" />}
          {list.map((p) => {
            const key = findCardKeys(`${p.head} ${p.title}`)[0]
            return (
              <Link key={p.number} to={`/prs/${p.number}`} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Icon name="pr" style={{ color: p.state === 'merged' ? 'var(--blue)' : p.state === 'closed' ? 'var(--red)' : 'var(--green)' }} />
                <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                  <b className="ellipsis" style={{ color: 'var(--heading)' }}>
                    {p.title}
                  </b>
                  <span className="small muted ellipsis">
                    #{p.number} · {p.head} → {p.base} · {p.author.login} · {ago(p.updatedAt)}
                  </span>
                </div>
                {key && <span className="pill blue hide-mobile">{key}</span>}
                {p.comments ? (
                  <span className="small muted hide-mobile">💬 {p.comments}</span>
                ) : null}
                <div className="row hide-mobile" style={{ gap: -6 }}>
                  {p.reviewers?.slice(0, 3).map((r) => (
                    <Avatar key={r.login} name={r.login} url={r.avatarUrl} size="xs" />
                  ))}
                </div>
                <PRStatePill state={p.state} />
              </Link>
            )
          })}
        </div>
      )}
    </main>
  )
}

/** Línea de tiempo de PRs: barra desde que se abre hasta que se mergea o cierra (o hoy). */
function PRTimelineChart({ prs }: { prs: PullRequest[] }) {
  const items = prs.slice(0, 60)
  if (!items.length) return <Empty icon="pr" title="Sin PRs" />
  const start = Math.min(...items.map((p) => new Date(p.createdAt).getTime()))
  const end = Date.now()
  const span = Math.max(end - start, 86400000)
  const pct = (t: number) => ((t - start) / span) * 100
  const days = Math.ceil(span / 86400000)
  const ticks = Array.from({ length: 6 }, (_, i) => start + (span * i) / 5)
  return (
    <div className="card pad" style={{ overflowX: 'auto' }}>
      <div style={{ minWidth: 700 }}>
        <div className="row small muted" style={{ marginLeft: 260, position: 'relative', height: 20 }}>
          {ticks.map((t, i) => (
            <span key={i} style={{ position: 'absolute', left: `${(i / 5) * 100}%`, transform: 'translateX(-50%)' }}>
              {new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short' })}
            </span>
          ))}
        </div>
        {items.map((p) => {
          const a = new Date(p.createdAt).getTime()
          const b = p.mergedAt ? new Date(p.mergedAt).getTime() : p.closedAt ? new Date(p.closedAt).getTime() : end
          const color = p.state === 'merged' ? 'var(--blue)' : p.state === 'closed' ? 'var(--red)' : p.state === 'draft' ? 'var(--text-4)' : 'var(--green)'
          return (
            <Link key={p.number} to={`/prs/${p.number}`} className="row" style={{ height: 30, textDecoration: 'none', color: 'inherit' }}>
              <span className="ellipsis small" style={{ width: 250, flexShrink: 0 }}>
                <b>#{p.number}</b> {p.title}
              </span>
              <span style={{ flex: 1, position: 'relative', height: 14, background: 'var(--surface-2)', borderRadius: 7 }}>
                <span
                  title={`${dateTime(p.createdAt)} → ${p.mergedAt ? 'merge ' + dateTime(p.mergedAt) : p.closedAt ? 'cerrado ' + dateTime(p.closedAt) : 'abierto'}`}
                  style={{ position: 'absolute', left: `${pct(a)}%`, width: `${Math.max(pct(b) - pct(a), 0.8)}%`, top: 0, bottom: 0, background: color, borderRadius: 7 }}
                />
              </span>
            </Link>
          )
        })}
        <p className="small muted">
          {items.length} PRs en {days} días · verde abierto, azul mergeado, rojo cerrado. Duración media hasta merge:{' '}
          {(() => {
            const merged = items.filter((p) => p.mergedAt)
            if (!merged.length) return '—'
            const avg = merged.reduce((s, p) => s + (new Date(p.mergedAt!).getTime() - new Date(p.createdAt).getTime()), 0) / merged.length
            return avg > 86400000 ? `${(avg / 86400000).toFixed(1)} días` : `${(avg / 3600000).toFixed(1)} h`
          })()}
        </p>
      </div>
    </div>
  )
}

export function CreatePR() {
  const s = useStore()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const repo = s.current!.path
  const { provider, fullName } = s.hosting!
  const st = s.repoState
  const [branches, setBranches] = useState<string[]>([])
  const [head, setHead] = useState(params.get('head') ?? st?.head ?? '')
  const [base, setBase] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [draft, setDraft] = useState(false)
  const [reviewers, setReviewers] = useState<string[]>([])
  const [people, setPeople] = useState<HostUser[]>([])
  const [commits, setCommits] = useState<{ subject: string; sha: string }[]>([])
  const [files, setFiles] = useState<{ path: string; additions: number; deletions: number; status: string }[]>([])

  useEffect(() => {
    s.engine.branches(repo).then((bs) => {
      const local = bs.filter((b) => !b.remote).map((b) => b.name)
      setBranches(local)
      const remoteDefault = bs.find((b) => b.name === 'origin/main' || b.name === 'origin/master')
      if (!base) setBase(remoteDefault ? remoteDefault.name.replace('origin/', '') : local.includes('main') ? 'main' : local[0] ?? 'main')
    })
    provider.collaborators(fullName).then(setPeople).catch(() => undefined)
  }, [repo]) // eslint-disable-line

  useEffect(() => {
    if (!head || !base || head === base) return
    const baseRef = branches.includes(base) ? base : `origin/${base}`
    s.engine
      .log(repo, { ref: `${baseRef}..${head}`, maxCount: 100, all: false })
      .then((cs) => {
        setCommits(cs.map((c) => ({ subject: c.subject, sha: c.sha })))
        if (!title) {
          const key = findCardKeys(head)[0]
          const t = cs.length === 1 ? cs[0].subject : head.replace(/^[a-z]+\//, '').replace(/[-_]/g, ' ')
          setTitle(key && !t.toUpperCase().includes(key) ? `${key}: ${t}` : t)
        }
        if (!body && cs.length) setBody(cs.map((c) => `- ${c.subject}`).join('\n'))
      })
      .catch(() => setCommits([]))
    s.engine.diffRefs(repo, baseRef, head).then(setFiles).catch(() => setFiles([]))
  }, [head, base, branches]) // eslint-disable-line

  const headInfo = branches.includes(head)
  const create = async () => {
    const pr = await s.run(
      'Creando PR…',
      async () => {
        // publicar la rama si no está en el remoto
        const bs = await s.engine.branches(repo)
        const b = bs.find((x) => x.name === head)
        if (b && (!b.upstream || b.ahead > 0)) await s.engine.push(repo, { branch: head, setUpstream: !b.upstream, auth: s.authFor() })
        return provider.createPR(fullName, { title, body, head, base, draft, reviewers })
      },
      (p) => `PR #${p.number} creado`,
    )
    if (pr) {
      s.reportGitEvent({ type: 'pr_opened', branch: head, pr_number: pr.number, pr_url: pr.url, pr_title: pr.title, pr_state: pr.state, provider: s.current?.provider })
      nav(`/prs/${pr.number}`)
    }
  }

  return (
    <main className="main">
      <div className="toolbar">
        <h1>Crear pull request</h1>
        <span className="small muted">{fullName}</span>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="card pad col" style={{ flex: 2, gap: 14, minWidth: 0 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label>Desde (head)</label>
              <select className="select" value={head} onChange={(e) => setHead(e.target.value)}>
                {!headInfo && head && <option>{head}</option>}
                {branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </div>
            <Icon name="right" />
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label>Hacia (base)</label>
              <input className="input" value={base} onChange={(e) => setBase(e.target.value)} list="bases" />
              <datalist id="bases">
                {branches.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="field">
            <label>Título</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label>Descripción (markdown)</label>
            <textarea className="textarea" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          {people.length > 0 && (
            <div className="field">
              <label>Revisores</label>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {people.slice(0, 30).map((p) => (
                  <button key={p.login} className={`chip ${reviewers.includes(p.login) ? 'on' : ''}`} onClick={() => setReviewers((r) => (r.includes(p.login) ? r.filter((x) => x !== p.login) : [...r, p.login]))}>
                    {p.login}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} /> Crear como borrador
          </label>
          <div className="row">
            <button className="btn primary" disabled={!title.trim() || !head || !base || head === base} onClick={create}>
              Crear pull request
            </button>
            <button className="btn ghost" onClick={() => nav(-1)}>
              Cancelar
            </button>
          </div>
        </div>
        <div className="card pad col" style={{ flex: 1, minWidth: 260, gap: 10 }}>
          <h3>
            {commits.length} commits · {files.length} archivos
          </h3>
          {commits.slice(0, 20).map((c) => (
            <span key={c.sha} className="small ellipsis">
              <span className="mono muted">{c.sha.slice(0, 7)}</span> {c.subject}
            </span>
          ))}
          <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
          {files.slice(0, 40).map((f) => (
            <span key={f.path} className="row small">
              <FileStat code={f.status} />
              <span className="ellipsis" style={{ flex: 1 }}>
                {f.path}
              </span>
              <b style={{ color: 'var(--green)' }}>+{f.additions}</b>
              <b style={{ color: 'var(--red)' }}>−{f.deletions}</b>
            </span>
          ))}
        </div>
      </div>
    </main>
  )
}

export function PRDetail() {
  const s = useStore()
  const nav = useNavigate()
  const { number } = useParams()
  const n = Number(number)
  const { provider, fullName } = s.hosting!
  const [pr, setPr] = useState<PullRequest | null>(null)
  const [tab, setTab] = useState<'conv' | 'files' | 'commits'>('conv')
  const [files, setFiles] = useState<PRFile[] | null>(null)
  const [fileSel, setFileSel] = useState<string | null>(null)
  const [comments, setComments] = useState<PRComment[]>([])
  const [reviews, setReviews] = useState<PRReview[]>([])
  const [timeline, setTimeline] = useState<TimelineEvent[]>([])
  const [checks, setChecks] = useState<Check[]>([])
  const [commits, setCommits] = useState<{ sha: string; message: string; author: string; date: string }[]>([])
  const [reply, setReply] = useState('')
  const [mergeMethod, setMergeMethod] = useState<'merge' | 'squash' | 'rebase'>('squash')
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    setError(null)
    provider
      .getPR(fullName, n)
      .then((p) => {
        setPr(p)
        if (p.headSha) provider.checks(fullName, p.headSha).then(setChecks).catch(() => setChecks([]))
      })
      .catch((e) => setError(e.message))
    provider.prComments(fullName, n).then(setComments).catch(() => undefined)
    provider.prReviews(fullName, n).then(setReviews).catch(() => undefined)
    provider.prTimeline(fullName, n).then(setTimeline).catch(() => undefined)
    provider.prCommits(fullName, n).then(setCommits).catch(() => undefined)
  }, [provider, fullName, n, reload])

  const [meLogin, setMeLogin] = useState<string | null>(null)
  useEffect(() => {
    provider.me().then((u) => setMeLogin(u.login)).catch(() => undefined)
  }, [provider])

  useEffect(() => {
    if (tab === 'files' && !files) provider.prFiles(fullName, n).then((f) => (setFiles(f), setFileSel(f[0]?.path ?? null))).catch((e) => setError(e.message))
  }, [tab, files, provider, fullName, n])

  if (error) return <main className="main"><div className="callout err">{error}</div></main>
  if (!pr) return <main className="main"><Loading /></main>

  // GitHub y Bitbucket no dejan aprobar ni pedir cambios en un PR propio.
  const isMine = !!meLogin && pr.author.login === meLogin
  const key = findCardKeys(`${pr.head} ${pr.title}`)[0]
  const approvals = latestByAuthor(reviews).filter((r) => r.state === 'APPROVED')
  const changesReq = latestByAuthor(reviews).filter((r) => r.state === 'CHANGES_REQUESTED')
  const failing = checks.filter((c) => c.conclusion === 'failure')
  const pending = checks.filter((c) => c.status !== 'completed')
  const open = pr.state === 'open' || pr.state === 'draft'
  const refresh = () => setReload((r) => r + 1)

  const act = async (label: string, fn: () => Promise<unknown>, ok: string, event?: Record<string, unknown>) => {
    const r = await s.run(label, async () => (await fn(), true), ok)
    if (r) {
      if (event) s.reportGitEvent({ branch: pr.head, pr_number: pr.number, pr_url: pr.url, pr_title: pr.title, provider: pr.provider, ...event })
      setReply('')
      refresh()
    }
  }

  const merge = () =>
    act(
      'Haciendo merge…',
      async () => {
        await provider.mergePR(fullName, n, mergeMethod)
        if (s.current && confirm(`Merge hecho. ¿Actualizar ${pr.base} local y borrar la rama ${pr.head}?`)) {
          const repo = s.current.path
          await s.engine.fetch(repo, { auth: s.authFor() })
          if (s.repoState?.head === pr.head) await s.engine.checkout(repo, pr.base)
          if (s.repoState?.head === pr.base || (await s.engine.state(repo)).head === pr.base) await s.engine.pull(repo, { auth: s.authFor() }).catch(() => undefined)
          await s.engine.deleteBranch(repo, pr.head, true).catch(() => undefined)
        }
      },
      `PR #${n} mergeado`,
      { type: 'pr_merged', pr_state: 'merged' },
    )

  const fileObj = files?.find((f) => f.path === fileSel)

  return (
    <main className="main">
      <div className="col" style={{ gap: 6 }}>
        <div className="row small muted">
          <Link to="/prs">Pull requests</Link> <Icon name="right" /> #{pr.number}
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h1 style={{ fontSize: 22 }}>{pr.title}</h1>
          <PRStatePill state={pr.state} />
          {key && (
            <Link to={`/card/${key}`} className="pill blue">
              {key}
            </Link>
          )}
          <span className="spacer" />
          <button className="btn ghost sm" onClick={() => openExternal(pr.url)}>
            <Icon name="external" /> Abrir en {provider.label}
          </button>
          {s.repoState?.head !== pr.head && (
            <button className="btn secondary sm" onClick={() => s.run('Checkout…', async () => (await s.engine.fetch(s.current!.path, { auth: s.authFor() }), s.engine.checkout(s.current!.path, `origin/${pr.head}`)), `Ahora en ${pr.head}`)}>
              Checkout de la rama
            </button>
          )}
        </div>
        <span className="small muted">
          <Avatar name={pr.author.login} url={pr.author.avatarUrl} size="xs" /> <b>{pr.author.login}</b> quiere integrar <span className="pill">{pr.head}</span> en <span className="pill">{pr.base}</span> · {ago(pr.createdAt)}
          {pr.additions !== undefined && (
            <>
              {' '}
              · <b style={{ color: 'var(--green)' }}>+{pr.additions}</b> <b style={{ color: 'var(--red)' }}>−{pr.deletions}</b> en {pr.changedFiles} archivos
            </>
          )}
        </span>
      </div>

      <nav className="tabs" style={{ alignSelf: 'flex-start' }}>
        <button className={tab === 'conv' ? 'active' : ''} onClick={() => setTab('conv')}>
          Conversación
        </button>
        <button className={tab === 'files' ? 'active' : ''} onClick={() => setTab('files')}>
          Archivos {pr.changedFiles ? `(${pr.changedFiles})` : ''}
        </button>
        <button className={tab === 'commits' ? 'active' : ''} onClick={() => setTab('commits')}>
          Commits ({commits.length})
        </button>
      </nav>

      {tab === 'conv' && (
        <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
          <div className="col" style={{ flex: 2, gap: 12, minWidth: 0 }}>
            <div className="card pad">
              <Markdown text={pr.body} />
            </div>
            <div className="card pad col" style={{ gap: 4 }}>
              <h3>Línea de tiempo</h3>
              {mergeTimeline(timeline, comments).map((e, i) => (
                <div key={i} className="tl-item">
                  <span className="tl-dot" style={{ background: e.type === 'merged' ? 'var(--blue)' : e.type === 'reviewed' ? (e.text.includes('aprob') ? 'var(--green)' : 'var(--orange)') : e.type === 'committed' ? 'var(--navy)' : 'var(--border)' }} />
                  <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <span>
                      <b>{e.actor?.login ?? ''}</b> {e.type === 'commented' ? 'comentó' : e.text}
                      <span className="muted small"> · {ago(e.at)}</span>
                    </span>
                    {e.type === 'commented' && <div className="card pad" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}><Markdown text={e.body ?? e.text} /></div>}
                  </div>
                </div>
              ))}
            </div>
            {open && (
              <div className="card pad col">
                <textarea className="textarea" rows={4} placeholder="Escribe un comentario o tu revisión (markdown)" value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <button className="btn secondary sm" disabled={!reply.trim()} onClick={() => act('Comentando…', () => provider.commentPR(fullName, n, reply), 'Comentario publicado')}>
                    Comentar
                  </button>
                  <span className="spacer" />
                  {isMine ? (
                    <span className="small muted">Es tu PR: aprobarlo le toca a otra persona.</span>
                  ) : (<>
                  <button className="btn danger sm" onClick={() => act('Enviando revisión…', () => provider.reviewPR(fullName, n, 'REQUEST_CHANGES', reply || 'Pido cambios'), 'Pediste cambios')}>
                    Pedir cambios
                  </button>
                  <button className="btn success sm" onClick={() => act('Aprobando…', () => provider.reviewPR(fullName, n, 'APPROVE', reply), 'PR aprobado', { type: 'pr_approved', pr_state: 'approved' })}>
                    <Icon name="check" /> Aprobar
                  </button>
                  </>)}
                </div>
              </div>
            )}
          </div>
          <div className="col" style={{ flex: 1, gap: 12, minWidth: 260 }}>
            <div className="card pad col">
              <h3>Revisiones</h3>
              {approvals.map((r) => (
                <span key={r.author.login} className="row small">
                  <Icon name="check" style={{ color: 'var(--green)' }} /> {r.author.login} aprobó
                </span>
              ))}
              {changesReq.map((r) => (
                <span key={r.author.login} className="row small">
                  <Icon name="warning" style={{ color: 'var(--orange-4)' }} /> {r.author.login} pidió cambios
                </span>
              ))}
              {pr.reviewers?.map((r) => (
                <span key={r.login} className="row small muted">
                  <Avatar name={r.login} url={r.avatarUrl} size="xs" /> {r.login} · pendiente
                </span>
              ))}
              {!approvals.length && !changesReq.length && !pr.reviewers?.length && <span className="small muted">Sin revisiones</span>}
            </div>
            <div className="card pad col">
              <h3>Checks</h3>
              {!checks.length && <span className="small muted">Sin checks</span>}
              {checks.map((c, i) => (
                <a key={i} href={c.url} target="_blank" rel="noreferrer" className="row small" style={{ color: 'inherit' }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: c.status !== 'completed' ? 'var(--yellow)' : c.conclusion === 'success' ? 'var(--green-4)' : c.conclusion === 'failure' ? 'var(--red-4)' : 'var(--border)' }} />
                  <span className="ellipsis" style={{ flex: 1 }}>{c.name}</span>
                  <span className="muted">{c.status !== 'completed' ? 'corriendo' : c.conclusion}</span>
                </a>
              ))}
            </div>
            {open && (
              <div className={`callout ${failing.length || changesReq.length ? '' : 'ok'}`}>
                <b>{failing.length ? `${failing.length} check(s) fallando` : pending.length ? `${pending.length} check(s) en curso` : changesReq.length ? 'Hay cambios pedidos' : `Listo para merge · ${approvals.length} aprobación(es)`}</b>
                <select className="select" value={mergeMethod} onChange={(e) => setMergeMethod(e.target.value as typeof mergeMethod)}>
                  <option value="squash">Squash and merge</option>
                  <option value="merge">Merge commit</option>
                  <option value="rebase">{pr.provider === 'bitbucket' ? 'Fast-forward' : 'Rebase and merge'}</option>
                </select>
                <div className="row">
                  <button className="btn primary sm" disabled={pr.state === 'draft'} onClick={merge}>
                    <Icon name="merge" /> Hacer merge
                  </button>
                  <button className="btn danger sm" onClick={() => confirm('¿Cerrar el PR sin merge?') && act('Cerrando…', () => provider.closePR(fullName, n), 'PR cerrado')}>
                    Cerrar
                  </button>
                </div>
                {pr.state === 'draft' && <span className="small">Es un borrador: márcalo listo en {provider.label} para hacer merge.</span>}
              </div>
            )}
            {key && s.user && <LinkedCard cardKey={key} />}
          </div>
        </div>
      )}

      {tab === 'files' && (
        <div className="row split-mobile-stack" style={{ alignItems: 'stretch', gap: 12, minHeight: 0 }}>
          <div className="card" style={{ width: 300, flexShrink: 0, padding: 8, overflowY: 'auto', maxHeight: '75vh' }}>
            {!files && <Loading />}
            {files?.map((f) => (
              <div key={f.path} className={`file-row ${fileSel === f.path ? 'sel' : ''}`} onClick={() => setFileSel(f.path)}>
                <FileStat code={f.status[0].toUpperCase() === 'R' ? 'R' : f.status.startsWith('add') ? 'A' : f.status.startsWith('remove') || f.status === 'deleted' ? 'D' : 'M'} />
                <span className="ellipsis" style={{ flex: 1 }} title={f.path}>
                  {f.path.split('/').pop()}
                </span>
                <span className="small">
                  <b style={{ color: 'var(--green)' }}>+{f.additions}</b> <b style={{ color: 'var(--red)' }}>−{f.deletions}</b>
                </span>
              </div>
            ))}
          </div>
          <div className="card" style={{ flex: 1, minWidth: 0, overflow: 'auto', maxHeight: '75vh' }}>
            {fileObj && (
              <>
                <div className="row" style={{ padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
                  <b className="ellipsis">{fileObj.path}</b>
                </div>
                <DiffView diff={fileObj.patch ? `--- a/${fileObj.path}\n+++ b/${fileObj.path}\n${fileObj.patch}` : ''} emptyText="Diff muy grande o binario: ábrelo en el proveedor" />
                <InlineComments comments={comments.filter((c) => c.path === fileObj.path)} />
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'commits' && (
        <div className="card">
          {commits.map((c) => (
            <div key={c.sha} className="list-row" style={{ cursor: 'default' }}>
              <span className="mono muted">{c.sha.slice(0, 7)}</span>
              <span className="ellipsis" style={{ flex: 1 }}>
                {c.message.split('\n')[0]}
              </span>
              <span className="small muted">{c.author}</span>
              <span className="small muted">{ago(c.date)}</span>
            </div>
          ))}
        </div>
      )}
      {!open && pr.state === 'merged' && (
        <div className="callout info">
          <b>Mergeado {pr.mergedAt ? ago(pr.mergedAt) : ''}</b>
          <button className="btn sm secondary" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/history')}>
            Ver historial
          </button>
        </div>
      )}
    </main>
  )
}

function InlineComments({ comments }: { comments: PRComment[] }) {
  if (!comments.length) return null
  return (
    <div className="col" style={{ padding: 16, borderTop: '1px solid var(--line)' }}>
      <h3>Comentarios en este archivo</h3>
      {comments.map((c) => (
        <div key={c.id} className="small">
          <b>{c.author.login}</b> <span className="muted">línea {c.line} · {ago(c.createdAt)}</span>
          <Markdown text={c.body} />
        </div>
      ))}
    </div>
  )
}

function mergeTimeline(events: TimelineEvent[], comments: PRComment[]) {
  const evs: (TimelineEvent & { body?: string })[] = events.filter((e) => e.type !== 'commented')
  for (const c of comments.filter((c) => !c.path)) evs.push({ type: 'commented', actor: c.author, at: c.createdAt, text: c.body.slice(0, 140), body: c.body })
  return evs.sort((a, b) => a.at.localeCompare(b.at))
}

function LinkedCard({ cardKey }: { cardKey: string }) {
  const [card, setCard] = useState<{ key: string; title: string } | null>(null)
  useEffect(() => {
    api.cardByKey(cardKey).then(setCard).catch(() => setCard(null))
  }, [cardKey])
  if (!card) return null
  return (
    <Link to={`/card/${card.key}`} className="card pad col" style={{ textDecoration: 'none', color: 'inherit', gap: 4 }}>
      <h3>Tarea</h3>
      <b style={{ color: 'var(--blue)' }}>{card.key}</b>
      <span>{card.title}</span>
    </Link>
  )
}
