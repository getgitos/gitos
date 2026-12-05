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
import { useCached, useHostMe } from '../lib/cache'
import { t, tn, locale } from '../lib/i18n'

export function NeedHosting({ children }: { children: React.ReactNode }) {
  const s = useStore()
  const nav = useNavigate()
  if (s.hosting) return <>{children}</>
  const parsed = s.current?.provider
  return (
    <main className="main">
      <div className="card">
        <Empty icon="pr" title={parsed ? t('Connect your {provider} account', { provider: parsed === 'github' ? 'GitHub' : 'Bitbucket' }) : t("This repository doesn't have a GitHub or Bitbucket remote")}>
          <p>{parsed ? t('Gitos uses your token to view and create PRs and issues.') : t('Add a GitHub or Bitbucket origin remote in Branches → Remotes.')}</p>
          {parsed && (
            <button className="btn primary" onClick={() => nav('/settings/accounts')}>
              {t('Connect account')}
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
  const [scope, setScope] = useState<Scope>('open')
  const [view, setView] = useState<'list' | 'timeline'>('list')
  const which = scope === 'closed' || view === 'timeline' ? 'all' : 'open'
  const { data: prs, error: loadError } = useCached(`${provider.id}:${fullName}:prs:${which}`, () => provider.listPRs(fullName, which), [provider, s.version])
  const me = useHostMe(provider)
  const error = prs ? null : loadError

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
            {t('List')}
          </button>
          <button className={view === 'timeline' ? 'active' : ''} onClick={() => setView('timeline')}>
            {t('Timeline')}
          </button>
        </nav>
        <span className="spacer" />
        <button className="btn primary sm" onClick={() => nav('/prs/new')}>
          <Icon name="plus" /> {t('Create PR')}
        </button>
      </div>
      {view === 'list' && (
        <div className="toolbar">
          {(['open', 'mine', 'review', 'closed'] as Scope[]).map((sc) => (
            <button key={sc} className={`chip ${scope === sc ? 'on' : ''}`} onClick={() => setScope(sc)}>
              {{ open: t('Open PRs'), mine: t('Mine'), review: t('Review requested'), closed: t('Closed PRs') }[sc]}
            </button>
          ))}
        </div>
      )}
      {error && <div className="callout err">{error}</div>}
      {!prs && !error && <Loading />}
      {prs && view === 'timeline' && <PRTimelineChart prs={prs} />}
      {prs && view === 'list' && (
        <div className="card">
          {!list.length && <Empty icon="pr" title={t('No PRs here')} />}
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
  if (!items.length) return <Empty icon="pr" title={t('No PRs')} />
  const start = Math.min(...items.map((p) => new Date(p.createdAt).getTime()))
  const end = Date.now()
  const span = Math.max(end - start, 86400000)
  const pct = (x: number) => ((x - start) / span) * 100
  const days = Math.ceil(span / 86400000)
  const ticks = Array.from({ length: 6 }, (_, i) => start + (span * i) / 5)
  return (
    <div className="card pad" style={{ overflowX: 'auto' }}>
      <div style={{ minWidth: 700 }}>
        <div className="row small muted" style={{ marginLeft: 260, position: 'relative', height: 20 }}>
          {ticks.map((tick, i) => (
            <span key={i} style={{ position: 'absolute', left: `${(i / 5) * 100}%`, transform: 'translateX(-50%)' }}>
              {new Date(tick).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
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
                  title={`${dateTime(p.createdAt)} → ${p.mergedAt ? t('merged {date}', { date: dateTime(p.mergedAt) }) : p.closedAt ? t('closed {date}', { date: dateTime(p.closedAt) }) : t('open')}`}
                  style={{ position: 'absolute', left: `${pct(a)}%`, width: `${Math.max(pct(b) - pct(a), 0.8)}%`, top: 0, bottom: 0, background: color, borderRadius: 7 }}
                />
              </span>
            </Link>
          )
        })}
        <p className="small muted">
          {t('{n} PRs over {days} days · green open, blue merged, red closed. Average time to merge:', { n: items.length, days })}{' '}
          {(() => {
            const merged = items.filter((p) => p.mergedAt)
            if (!merged.length) return '—'
            const avg = merged.reduce((s, p) => s + (new Date(p.mergedAt!).getTime() - new Date(p.createdAt).getTime()), 0) / merged.length
            return avg > 86400000 ? t('{n} days', { n: (avg / 86400000).toFixed(1) }) : `${(avg / 3600000).toFixed(1)} h`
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
          const guess = cs.length === 1 ? cs[0].subject : head.replace(/^[a-z]+\//, '').replace(/[-_]/g, ' ')
          setTitle(key && !guess.toUpperCase().includes(key) ? `${key}: ${guess}` : guess)
        }
        if (!body && cs.length) setBody(cs.map((c) => `- ${c.subject}`).join('\n'))
      })
      .catch(() => setCommits([]))
    s.engine.diffRefs(repo, baseRef, head).then(setFiles).catch(() => setFiles([]))
  }, [head, base, branches]) // eslint-disable-line

  const headInfo = branches.includes(head)
  const create = async () => {
    const pr = await s.run(
      t('Creating PR…'),
      async () => {
        // publicar la rama si no está en el remoto
        const bs = await s.engine.branches(repo)
        const b = bs.find((x) => x.name === head)
        if (b && (!b.upstream || b.ahead > 0)) await s.engine.push(repo, { branch: head, setUpstream: !b.upstream, auth: s.authFor() })
        return provider.createPR(fullName, { title, body, head, base, draft, reviewers })
      },
      (p) => t('PR #{n} created', { n: p.number }),
    )
    if (pr) {
      s.reportGitEvent({ type: 'pr_opened', branch: head, pr_number: pr.number, pr_url: pr.url, pr_title: pr.title, pr_state: pr.state, provider: s.current?.provider })
      nav(`/prs/${pr.number}`)
    }
  }

  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Create pull request')}</h1>
        <span className="small muted">{fullName}</span>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="card pad col" style={{ flex: 2, gap: 14, minWidth: 0 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label>{t('From (head)')}</label>
              <select className="select" value={head} onChange={(e) => setHead(e.target.value)}>
                {!headInfo && head && <option>{head}</option>}
                {branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </div>
            <Icon name="right" />
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label>{t('Into (base)')}</label>
              <input className="input" value={base} onChange={(e) => setBase(e.target.value)} list="bases" />
              <datalist id="bases">
                {branches.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="field">
            <label>{t('Title')}</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label>{t('Description (markdown)')}</label>
            <textarea className="textarea" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          {people.length > 0 && (
            <div className="field">
              <label>{t('Reviewers')}</label>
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
            <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} /> {t('Create as draft')}
          </label>
          <div className="row">
            <button className="btn primary" disabled={!title.trim() || !head || !base || head === base} onClick={create}>
              {t('Create pull request')}
            </button>
            <button className="btn ghost" onClick={() => nav(-1)}>
              {t('Cancel')}
            </button>
          </div>
        </div>
        <div className="card pad col" style={{ flex: 1, minWidth: 260, gap: 10 }}>
          <h3>
            {tn(commits.length, '{n} commit', '{n} commits')} · {tn(files.length, '{n} file', '{n} files')}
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
  const [tab, setTab] = useState<'conv' | 'files' | 'commits'>('conv')
  const [fileSel, setFileSel] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [mergeMethod, setMergeMethod] = useState<'merge' | 'squash' | 'rebase'>('squash')
  const [reload, setReload] = useState(0)
  // Todo lo del PR sale primero de la caché y se refresca en segundo plano.
  const base = `${provider.id}:${fullName}:pr:${n}`
  const dep = [provider, reload]
  const prQ = useCached(base, () => provider.getPR(fullName, n), dep)
  const pr = prQ.data ?? null
  const checks = useCached<Check[]>(pr?.headSha ? `${base}:checks:${pr.headSha}` : null, () => provider.checks(fullName, pr!.headSha!).catch(() => []), dep).data ?? []
  const comments = useCached<PRComment[]>(`${base}:comments`, () => provider.prComments(fullName, n), dep).data ?? []
  const reviews = useCached<PRReview[]>(`${base}:reviews`, () => provider.prReviews(fullName, n), dep).data ?? []
  const timeline = useCached<TimelineEvent[]>(`${base}:timeline`, () => provider.prTimeline(fullName, n), dep).data ?? []
  const commits = useCached<{ sha: string; message: string; author: string; date: string }[]>(`${base}:commits`, () => provider.prCommits(fullName, n), dep).data ?? []
  const filesQ = useCached<PRFile[]>(tab === 'files' ? `${base}:files:${pr?.headSha ?? ''}` : null, () => provider.prFiles(fullName, n), dep)
  const files = filesQ.data ?? null
  useEffect(() => {
    if (files && !files.some((f) => f.path === fileSel)) setFileSel(files[0]?.path ?? null)
  }, [files]) // eslint-disable-line react-hooks/exhaustive-deps
  const meLogin = useHostMe(provider)?.login ?? null
  const error = (!pr && prQ.error) || (tab === 'files' && !files && filesQ.error) || null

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
      t('Merging…'),
      async () => {
        await provider.mergePR(fullName, n, mergeMethod)
        if (s.current && confirm(t('Merged. Update local {base} and delete branch {head}?', { base: pr.base, head: pr.head }))) {
          const repo = s.current.path
          await s.engine.fetch(repo, { auth: s.authFor() })
          if (s.repoState?.head === pr.head) await s.engine.checkout(repo, pr.base)
          if (s.repoState?.head === pr.base || (await s.engine.state(repo)).head === pr.base) await s.engine.pull(repo, { auth: s.authFor() }).catch(() => undefined)
          await s.engine.deleteBranch(repo, pr.head, true).catch(() => undefined)
        }
      },
      t('PR #{n} merged', { n }),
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
            <Icon name="external" /> {t('Open in {provider}', { provider: provider.label })}
          </button>
          {s.repoState?.head !== pr.head && (
            <button className="btn secondary sm" onClick={() => s.run('Checkout…', async () => (await s.engine.fetch(s.current!.path, { auth: s.authFor() }), s.engine.checkout(s.current!.path, `origin/${pr.head}`)), t('Now on {branch}', { branch: pr.head }))}>
              {t('Check out branch')}
            </button>
          )}
        </div>
        <span className="small muted">
          <Avatar name={pr.author.login} url={pr.author.avatarUrl} size="xs" /> <b>{pr.author.login}</b> {t('wants to merge')} <span className="pill">{pr.head}</span> {t('into')} <span className="pill">{pr.base}</span> · {ago(pr.createdAt)}
          {pr.additions !== undefined && (
            <>
              {' '}
              · <b style={{ color: 'var(--green)' }}>+{pr.additions}</b> <b style={{ color: 'var(--red)' }}>−{pr.deletions}</b> {tn(pr.changedFiles ?? 0, 'in {n} file', 'in {n} files')}
            </>
          )}
        </span>
      </div>

      <nav className="tabs" style={{ alignSelf: 'flex-start' }}>
        <button className={tab === 'conv' ? 'active' : ''} onClick={() => setTab('conv')}>
          {t('Conversation')}
        </button>
        <button className={tab === 'files' ? 'active' : ''} onClick={() => setTab('files')}>
          {t('Files')} {pr.changedFiles ? `(${pr.changedFiles})` : ''}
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
              <h3>{t('Timeline')}</h3>
              {mergeTimeline(timeline, comments).map((e, i) => (
                <div key={i} className="tl-item">
                  <span className="tl-dot" style={{ background: e.type === 'merged' ? 'var(--blue)' : e.type === 'reviewed' ? (e.approved ? 'var(--green)' : 'var(--orange)') : e.type === 'committed' ? 'var(--navy)' : 'var(--border)' }} />
                  <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <span>
                      <b>{e.actor?.login ?? ''}</b> {e.type === 'commented' ? t('commented') : e.text}
                      <span className="muted small"> · {ago(e.at)}</span>
                    </span>
                    {e.type === 'commented' && <div className="card pad" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}><Markdown text={e.body ?? e.text} /></div>}
                  </div>
                </div>
              ))}
            </div>
            {open && (
              <div className="card pad col">
                <textarea className="textarea" rows={4} placeholder={t('Write a comment or your review (markdown)')} value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <button className="btn secondary sm" disabled={!reply.trim()} onClick={() => act(t('Commenting…'), () => provider.commentPR(fullName, n, reply), t('Comment posted'))}>
                    {t('Comment')}
                  </button>
                  <span className="spacer" />
                  {isMine ? (
                    <span className="small muted">{t("It's your PR: someone else has to approve it.")}</span>
                  ) : (<>
                  <button className="btn danger sm" onClick={() => act(t('Submitting review…'), () => provider.reviewPR(fullName, n, 'REQUEST_CHANGES', reply || t('Requesting changes')), t('You requested changes'))}>
                    {t('Request changes')}
                  </button>
                  <button className="btn success sm" onClick={() => act(t('Approving…'), () => provider.reviewPR(fullName, n, 'APPROVE', reply), t('PR approved'), { type: 'pr_approved', pr_state: 'approved' })}>
                    <Icon name="check" /> {t('Approve')}
                  </button>
                  </>)}
                </div>
              </div>
            )}
          </div>
          <div className="col" style={{ flex: 1, gap: 12, minWidth: 260 }}>
            <div className="card pad col">
              <h3>{t('Reviews')}</h3>
              {approvals.map((r) => (
                <span key={r.author.login} className="row small">
                  <Icon name="check" style={{ color: 'var(--green)' }} /> {t('{user} approved', { user: r.author.login })}
                </span>
              ))}
              {changesReq.map((r) => (
                <span key={r.author.login} className="row small">
                  <Icon name="warning" style={{ color: 'var(--orange-4)' }} /> {t('{user} requested changes', { user: r.author.login })}
                </span>
              ))}
              {pr.reviewers?.map((r) => (
                <span key={r.login} className="row small muted">
                  <Avatar name={r.login} url={r.avatarUrl} size="xs" /> {r.login} · {t('pending')}
                </span>
              ))}
              {!approvals.length && !changesReq.length && !pr.reviewers?.length && <span className="small muted">{t('No reviews')}</span>}
            </div>
            <div className="card pad col">
              <h3>Checks</h3>
              {!checks.length && <span className="small muted">{t('No checks')}</span>}
              {checks.map((c, i) => (
                <a key={i} href={c.url} target="_blank" rel="noreferrer" className="row small" style={{ color: 'inherit' }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: c.status !== 'completed' ? 'var(--yellow)' : c.conclusion === 'success' ? 'var(--green-4)' : c.conclusion === 'failure' ? 'var(--red-4)' : 'var(--border)' }} />
                  <span className="ellipsis" style={{ flex: 1 }}>{c.name}</span>
                  <span className="muted">{c.status !== 'completed' ? t('running') : c.conclusion}</span>
                </a>
              ))}
            </div>
            {open && (
              <div className={`callout ${failing.length || changesReq.length ? '' : 'ok'}`}>
                <b>{failing.length ? tn(failing.length, '{n} check failing', '{n} checks failing') : pending.length ? tn(pending.length, '{n} check in progress', '{n} checks in progress') : changesReq.length ? t('Changes requested') : tn(approvals.length, 'Ready to merge · {n} approval', 'Ready to merge · {n} approvals')}</b>
                <select className="select" value={mergeMethod} onChange={(e) => setMergeMethod(e.target.value as typeof mergeMethod)}>
                  <option value="squash">Squash and merge</option>
                  <option value="merge">Merge commit</option>
                  <option value="rebase">{pr.provider === 'bitbucket' ? 'Fast-forward' : 'Rebase and merge'}</option>
                </select>
                <div className="row">
                  <button className="btn primary sm" disabled={pr.state === 'draft'} onClick={merge}>
                    <Icon name="merge" /> {t('Merge pull request')}
                  </button>
                  <button className="btn danger sm" onClick={() => confirm(t('Close the PR without merging?')) && act(t('Closing…'), () => provider.closePR(fullName, n), t('PR closed'))}>
                    {t('Close')}
                  </button>
                </div>
                {pr.state === 'draft' && <span className="small">{t("It's a draft: mark it ready in {provider} to merge.", { provider: provider.label })}</span>}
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
                <DiffView diff={fileObj.patch ? `--- a/${fileObj.path}\n+++ b/${fileObj.path}\n${fileObj.patch}` : ''} emptyText={t('Diff too large or binary: open it in the provider')} />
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
          <b>{t('Merged')} {pr.mergedAt ? ago(pr.mergedAt) : ''}</b>
          <button className="btn sm secondary" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/history')}>
            {t('View history')}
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
      <h3>{t('Comments on this file')}</h3>
      {comments.map((c) => (
        <div key={c.id} className="small">
          <b>{c.author.login}</b> <span className="muted">{t('line {n}', { n: c.line })} · {ago(c.createdAt)}</span>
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
      <h3>{t('Task')}</h3>
      <b style={{ color: 'var(--blue)' }}>{card.key}</b>
      <span>{card.title}</span>
    </Link>
  )
}
