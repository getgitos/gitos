import { useState } from 'react'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Issue, PRComment } from '../lib/hosting'
import { api } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Empty, Loading } from '../ui/misc'
import { Markdown } from '../ui/Markdown'
import { Modal } from '../ui/Modal'
import { ago } from '../ui/format'
import { openExternal } from '../lib/platform'
import { peek, useCached } from '../lib/cache'
import { t } from '../lib/i18n'

export function IssueList() {
  const s = useStore()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { provider, fullName } = s.hosting!
  const [state, setState] = useState<'open' | 'closed'>('open')
  const [q, setQ] = useState('')
  const creating = params.get('new') === '1'

  const q0 = useCached(`${provider.id}:${fullName}:issues:${state}`, () => provider.listIssues(fullName, state), [provider, s.version])
  const issues = q0.data ?? null
  const error = issues ? null : q0.error

  const list = (issues ?? []).filter((i) => (i.title + i.body).toLowerCase().includes(q.toLowerCase()))
  return (
    <main className="main">
      <div className="toolbar">
        <h1>Issues</h1>
        <span className="small muted">{fullName}</span>
        <button className={`chip ${state === 'open' ? 'on' : ''}`} onClick={() => setState('open')}>
          {t('Open issues')}
        </button>
        <button className={`chip ${state === 'closed' ? 'on' : ''}`} onClick={() => setState('closed')}>
          {t('Closed issues')}
        </button>
        <input className="input" style={{ width: 200, height: 32 }} placeholder={t('Filter')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button className="btn primary sm" onClick={() => setParams({ new: '1' })}>
          <Icon name="plus" /> {t('New issue')}
        </button>
      </div>
      {error && (
        <div className="callout err">
          {error}
          {provider.id === 'bitbucket' && <span className="small">{t('On Bitbucket, the issue tracker must be enabled for the repository.')}</span>}
        </div>
      )}
      {!issues && !error && <Loading />}
      {issues && (
        <div className="card">
          {!list.length && <Empty icon="issue" title={t('No issues')} />}
          {list.map((i) => (
            <div key={i.number} className="list-row" onClick={() => nav(`/issues/${i.number}`)}>
              <Icon name="issue" style={{ color: i.state === 'open' ? 'var(--green)' : 'var(--text-3)' }} />
              <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                <b className="ellipsis" style={{ color: 'var(--heading)' }}>
                  {i.title}
                </b>
                <span className="small muted">
                  #{i.number} · {i.author.login} · {ago(i.updatedAt)}
                </span>
              </div>
              <div className="row hide-mobile" style={{ gap: 4 }}>
                {i.labels.slice(0, 3).map((l) => (
                  <span key={l} className="pill">
                    {l}
                  </span>
                ))}
              </div>
              {i.assignees.slice(0, 2).map((a) => (
                <Avatar key={a.login} name={a.login} url={a.avatarUrl} size="xs" />
              ))}
              {i.comments > 0 && <span className="small muted">💬 {i.comments}</span>}
            </div>
          ))}
        </div>
      )}
      {creating && <NewIssueModal onClose={() => setParams({})} />}
    </main>
  )
}

function NewIssueModal({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const { provider, fullName } = s.hosting!
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [labels, setLabels] = useState('')
  const [asCard, setAsCard] = useState(!!(s.user && s.project))
  const create = async () => {
    const issue = await s.run(t('Creating issue…'), () => provider.createIssue(fullName, { title, body, labels: labels.split(',').map((l) => l.trim()).filter(Boolean) }), (i) => t('Issue #{n} created', { n: i.number }))
    if (!issue) return
    if (asCard && s.project) {
      const card = await api.createCard(s.project.id, { title, description: `${body}\n\nIssue: ${issue.url}`, kind: 'bug', labels: labels.split(',').map((l) => l.trim()).filter(Boolean) }).catch(() => null)
      if (card) await api.addLink(card.id, { kind: 'issue', provider: provider.id, repository: fullName, number: issue.number, url: issue.url, state: 'open', title }).catch(() => undefined)
    }
    onClose()
    nav(`/issues/${issue.number}`)
  }
  return (
    <Modal
      title={t('New issue in {repo}', { repo: fullName })}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={!title.trim()} onClick={create}>
            {t('Create issue')}
          </button>
        </>
      }
    >
      <div className="field">
        <label>{t('Title')}</label>
        <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label>{t('Description (markdown)')}</label>
        <textarea className="textarea" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      {provider.id === 'github' && (
        <div className="field">
          <label>{t('Labels (comma-separated)')}</label>
          <input className="input" value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="bug, frontend" />
        </div>
      )}
      {s.user && s.project && (
        <label className="check">
          <input type="checkbox" checked={asCard} onChange={(e) => setAsCard(e.target.checked)} /> {t('Also create the card on board {key}', { key: s.project.key })}
        </label>
      )}
    </Modal>
  )
}

export function IssueDetail() {
  const s = useStore()
  const { number } = useParams()
  const n = Number(number)
  const { provider, fullName } = s.hosting!
  const [reply, setReply] = useState('')
  const [reload, setReload] = useState(0)

  // Mientras llega, se muestra lo que ya estaba en la lista de issues.
  const base = `${provider.id}:${fullName}:issue:${n}`
  const iq = useCached(base, async () => (await provider.listIssues(fullName, 'all')).find((i) => i.number === n) ?? null, [provider, reload])
  const fromList = (['open', 'closed'] as const).map((st) => peek<Issue[]>(`${provider.id}:${fullName}:issues:${st}`)?.find((i) => i.number === n)).find(Boolean)
  const issue = iq.data ?? fromList ?? null
  const comments = useCached<PRComment[]>(`${base}:comments`, () => provider.issueComments(fullName, n), [provider, reload]).data ?? []
  const error = issue ? null : iq.error || (iq.data === null ? t('Issue #{n} not found', { n }) : null)

  if (error) return <main className="main"><div className="callout err">{error}</div></main>
  if (!issue) return <main className="main"><Loading /></main>
  const toCard = async () => {
    if (!s.project) return
    const card = await s.run(t('Creating card…'), () => api.createCard(s.project!.id, { title: issue.title, description: `${issue.body}\n\nIssue: ${issue.url}`, kind: 'bug', labels: issue.labels }), (c) => t('Card {key} created', { key: c.key }))
    if (card) await api.addLink(card.id, { kind: 'issue', provider: provider.id, repository: fullName, number: issue.number, url: issue.url, state: issue.state, title: issue.title }).catch(() => undefined)
  }
  return (
    <main className="main">
      <div className="row small muted">
        <Link to="/issues">Issues</Link> <Icon name="right" /> #{issue.number}
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 22 }}>{issue.title}</h1>
        <span className={`pill ${issue.state === 'open' ? 'green' : ''}`}>{issue.state === 'open' ? t('Open') : t('Closed')}</span>
        <span className="spacer" />
        {s.user && s.project && (
          <button className="btn secondary sm" onClick={toCard}>
            {t('Create card in {key}', { key: s.project.key })}
          </button>
        )}
        <button className="btn ghost sm" onClick={() => openExternal(issue.url)}>
          <Icon name="external" /> {t('Open in browser')}
        </button>
      </div>
      <div className="card pad col">
        <span className="small muted">
          <b>{issue.author.login}</b> {t('opened this issue')} {ago(issue.createdAt)}
        </span>
        <Markdown text={issue.body} />
      </div>
      {comments.map((c) => (
        <div key={c.id} className="card pad col" style={{ gap: 6 }}>
          <span className="small muted">
            <b>{c.author.login}</b> · {ago(c.createdAt)}
          </span>
          <Markdown text={c.body} />
        </div>
      ))}
      <div className="card pad col">
        <textarea className="textarea" rows={4} placeholder={t('Comment (markdown)')} value={reply} onChange={(e) => setReply(e.target.value)} />
        <div className="row">
          <button
            className="btn primary sm"
            disabled={!reply.trim()}
            onClick={async () => {
              if (await s.run(t('Commenting…'), async () => (await provider.commentIssue(fullName, n, reply), true), t('Comment posted'))) {
                setReply('')
                setReload((r) => r + 1)
              }
            }}
          >
            {t('Comment')}
          </button>
          <button
            className="btn secondary sm"
            onClick={async () => {
              const next = issue.state === 'open' ? 'closed' : 'open'
              if (await s.run(t('Updating…'), async () => (await provider.setIssueState(fullName, n, next), true), next === 'closed' ? t('Issue closed') : t('Issue reopened'))) setReload((r) => r + 1)
            }}
          >
            {issue.state === 'open' ? t('Close issue') : t('Reopen')}
          </button>
        </div>
      </div>
    </main>
  )
}
