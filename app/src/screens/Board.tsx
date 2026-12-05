import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, type Card, type Column, type Sprint } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Empty, Loading } from '../ui/misc'
import { useMenu } from '../ui/Menu'
import { peek, useCached } from '../lib/cache'
import { NewBranchModal } from './NewBranchModal'
import { locale, t } from '../lib/i18n'

export const GIT_HINT: Record<string, string> = {
  todo: t('Move it to «In progress» and Gitos creates the branch.'),
  in_progress: t('Branch created; it moves on its own when the PR opens.'),
  in_review: t('PR open; it moves to «Ready» once approved.'),
  ready: t('Approved: merge it from the PR.'),
  merged: t('On main; waiting for deployment.'),
  deployed: t('Deployed.'),
  none: '',
}
export const KIND_LABEL: Record<string, string> = { feature: t('Feature'), bug: t('Bug'), chore: t('Chore'), spike: t('Spike'), epic: t('Epic') }
export const PRIO_LABEL: Record<string, string> = { low: t('Low'), medium: t('Medium'), high: t('High'), urgent: t('Urgent') }

export function NeedSession({ children }: { children: React.ReactNode }) {
  const s = useStore()
  const nav = useNavigate()
  if (!s.user)
    return (
      <main className="main">
        <div className="card">
          <Empty icon="board" title={t('Sign in to your Gitos server')}>
            <p>{t('Boards, cards, sprints, permissions and team live on your backend (Rails). Your GitHub and Bitbucket tokens stay on this computer.')}</p>
            <button className="btn primary" onClick={() => nav('/onboarding')}>
              {t('Sign in')}
            </button>
          </Empty>
        </div>
      </main>
    )
  if (!s.project)
    return (
      <main className="main">
        <div className="card">
          <Empty icon="board" title={t('Create your first project')}>
            <p>{t('A project groups repos and cards under a key (e.g. RKM-123).')}</p>
            <button className="btn primary" onClick={() => nav('/settings/org')}>
              {t('Create project')}
            </button>
          </Empty>
        </div>
      </main>
    )
  return <>{children}</>
}

export function ProjectPicker() {
  const s = useStore()
  if (s.projects.length < 2) return <span className="small muted">{s.project?.name}</span>
  return (
    <select className="select" style={{ width: 200, height: 32 }} value={s.project?.id ?? ''} onChange={(e) => s.setProject(s.projects.find((p) => p.id === +e.target.value) ?? null)}>
      {s.projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.key} · {p.name}
        </option>
      ))}
    </select>
  )
}

export function Board() {
  const s = useStore()
  const nav = useNavigate()
  const openMenu = useMenu()
  const project = s.project!
  const uid = s.user?.id ?? 0
  const sprintsQ = useCached<Sprint[]>(`api:${uid}:p${project.id}:sprints`, () => api.sprints(project.id), [s.version])
  const sprints = sprintsQ.data ?? []
  const pickActive = (sp?: Sprint[]) => String(sp?.find((x) => x.state === 'active')?.id ?? '')
  const [sprint, setSprint] = useState<string>(() => pickActive(peek<Sprint[]>(`api:${uid}:p${project.id}:sprints`)))
  const [mine, setMine] = useState(false)
  const [dragging, setDragging] = useState<Card | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [adding, setAdding] = useState<number | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [branchFor, setBranchFor] = useState<Card | null>(null)
  const [reload, setReload] = useState(0)
  const sprintsReady = sprintsQ.data !== undefined || !!sprintsQ.error
  const sprintPicked = useRef(false)
  useEffect(() => {
    if (sprintPicked.current || !sprintsQ.data) return
    sprintPicked.current = true
    if (!sprint) setSprint(pickActive(sprintsQ.data))
  }, [sprintsQ.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const boardQ = useCached<Column[]>(
    sprintsReady ? `api:${uid}:p${project.id}:board:${sprint}:${mine ? 'mine' : 'all'}` : null,
    () => api.board(project.id, { sprint_id: sprint || undefined, assignee_id: mine ? s.user?.id : undefined }),
    [reload, s.version],
  )
  const columns = boardQ.data ?? null
  const setColumns = boardQ.mutate
  useEffect(() => {
    if (boardQ.error && !boardQ.data) s.toast(boardQ.error, 'error')
  }, [boardQ.error]) // eslint-disable-line react-hooks/exhaustive-deps

  const move = async (card: Card, col: Column, index?: number) => {
    if (!columns) return
    const target = (col.cards ?? []).filter((c) => c.id !== card.id)
    const i = index ?? target.length
    const before = target[i - 1]?.position
    const after = target[i]?.position
    const position = before !== undefined && after !== undefined ? (before + after) / 2 : before !== undefined ? before + 1 : after !== undefined ? after - 1 : 1
    // optimista
    setColumns(columns.map((c) => ({ ...c, cards: c.id === col.id ? [...target.slice(0, i), { ...card, column_id: col.id, position }, ...target.slice(i)] : (c.cards ?? []).filter((x) => x.id !== card.id) })))
    try {
      await api.moveCard(card.id, col.id, position)
    } catch (e: any) {
      s.toast(e.message, 'error')
    }
    setReload((r) => r + 1)
    afterMove(card, col)
  }

  // mover la tarjeta mueve el código
  const afterMove = async (card: Card, col: Column) => {
    if (card.column_id === col.id) return
    if (col.git_state === 'in_progress' && !card.links_summary?.branches && s.current) setBranchFor(card)
    if (col.git_state === 'in_review' && !card.links_summary?.pull_requests && s.hosting) {
      const full = await api.card(card.id)
      const branch = full.links?.find((l) => l.kind === 'branch')?.ref
      if (branch && confirm(t('Create the PR for {key} from {branch}?', { key: card.key, branch }))) nav(`/prs/new?head=${encodeURIComponent(branch)}`)
    }
  }

  const create = async (col: Column) => {
    if (!newTitle.trim()) return
    const c = await s.run(t('Creating…'), () => api.createCard(project.id, { title: newTitle.trim(), column_id: col.id, sprint_id: sprint && sprint !== 'none' ? +sprint : undefined }), (c) => t('{key} created', { key: c.key }))
    if (c) {
      setNewTitle('')
      setReload((r) => r + 1)
    }
  }

  if (!columns) return <main className="main"><Loading /></main>
  const activeSprint = sprints.find((x) => String(x.id) === sprint)

  return (
    <main className="main" style={{ overflow: 'hidden' }}>
      <div className="toolbar">
        <h1>{activeSprint ? `${activeSprint.name}${activeSprint.starts_on ? ` · ${fmt(activeSprint.starts_on)} – ${fmt(activeSprint.ends_on)}` : ''}` : t('Board')}</h1>
        <ProjectPicker />
        <select className="select" style={{ width: 170, height: 32 }} value={sprint} onChange={(e) => setSprint(e.target.value)}>
          <option value="">{t('All sprints')}</option>
          <option value="none">{t('No sprint (backlog)')}</option>
          {sprints.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} {x.state === 'active' ? t('· active') : x.state === 'closed' ? t('· closed') : ''}
            </option>
          ))}
        </select>
        <button className={`chip ${!mine ? 'on' : ''}`} onClick={() => setMine(false)}>
          {t('Whole team')}
        </button>
        <button className={`chip ${mine ? 'on' : ''}`} onClick={() => setMine(true)}>
          {t('Only mine')}
        </button>
        <span className="spacer" />
        <Link to="/settings/rules" className="btn secondary sm">
          {t('Automation rules')}
        </Link>
      </div>
      <div className="board">
        {columns.map((col) => (
          <section
            key={col.id}
            className={`board-col ${over === col.id ? 'over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(col.id)
            }}
            onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              if (!dragging) return
              const cards = [...e.currentTarget.querySelectorAll('[data-card]')]
              const idx = cards.findIndex((el) => e.clientY < el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)
              move(dragging, col, idx === -1 ? undefined : idx)
              setDragging(null)
            }}
          >
            <h2>
              {col.name}
              <span className="muted small" style={{ fontWeight: 500 }}>
                {col.cards?.length ?? 0}
                {col.wip_limit ? ` / ${col.wip_limit}` : ''}
              </span>
              <span className="spacer" />
              {s.can('card.create') && (
                <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setAdding(col.id)} title={t('New card')}>
                  <Icon name="plus" />
                </button>
              )}
            </h2>
            {GIT_HINT[col.git_state] && <span className="hint">{GIT_HINT[col.git_state]}</span>}
            {adding === col.id && (
              <div className="kcard" style={{ cursor: 'default' }}>
                <textarea
                  className="textarea"
                  style={{ minHeight: 60 }}
                  autoFocus
                  placeholder={t('Card title')}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      create(col)
                    }
                    if (e.key === 'Escape') setAdding(null)
                  }}
                />
                <div className="row">
                  <button className="btn primary sm" onClick={() => create(col)}>
                    {t('Create')}
                  </button>
                  <button className="btn ghost sm" onClick={() => setAdding(null)}>
                    {t('Cancel')}
                  </button>
                </div>
              </div>
            )}
            {(col.cards ?? []).map((c) => (
              <article
                key={c.id}
                data-card
                className={`kcard ${dragging?.id === c.id ? 'dragging' : ''}`}
                draggable={s.can('card.move')}
                onDragStart={() => setDragging(c)}
                onDragEnd={() => setDragging(null)}
                onClick={() => nav(`/card/${c.key}`)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  openMenu(e, [
                    ...columns.filter((x) => x.id !== col.id).map((x) => ({ label: t('Move to {name}', { name: x.name }), onClick: () => move(c, x) })),
                    { separator: true },
                    { label: t('Create branch for this card'), disabled: !s.current, onClick: () => setBranchFor(c) },
                  ])
                }}
              >
                <div className="row">
                  <span className="key">{c.key}</span>
                  <span className={`small prio-${c.priority}`} title={t('Priority {priority}', { priority: PRIO_LABEL[c.priority] })}>
                    {c.priority === 'urgent' ? '▲▲' : c.priority === 'high' ? '▲' : ''}
                  </span>
                  <span className="spacer" />
                  {c.kind === 'bug' && <span className="pill red">bug</span>}
                  {c.kind === 'epic' && <span className="pill">{t('epic')}</span>}
                  <button
                    className="icon-btn only-mobile"
                    style={{ width: 24, height: 24 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      openMenu(e, columns.filter((x) => x.id !== col.id).map((x) => ({ label: t('Move to {name}', { name: x.name }), onClick: () => move(c, x) })))
                    }}
                  >
                    <Icon name="more" />
                  </button>
                </div>
                <span className="title">{c.title}</span>
                {c.labels?.length > 0 && (
                  <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                    {c.labels.map((l) => (
                      <span key={l} className="pill" style={{ fontWeight: 500 }}>
                        {l}
                      </span>
                    ))}
                  </div>
                )}
                <div className="row small muted">
                  {c.links_summary?.branches ? (
                    <span className="row" style={{ gap: 3 }}>
                      <Icon name="branch" size={13} />
                      {c.links_summary.branches}
                    </span>
                  ) : null}
                  {c.links_summary?.pull_requests ? (
                    <span className="row" style={{ gap: 3, color: c.links_summary.open_pull_requests ? 'var(--green)' : undefined }}>
                      <Icon name="pr" size={13} />
                      {c.links_summary.pull_requests}
                    </span>
                  ) : null}
                  {c.estimate ? <span>{c.estimate} pts</span> : null}
                  {c.due_on && <span style={{ color: new Date(c.due_on) < new Date() ? 'var(--red)' : undefined }}>{fmt(c.due_on)}</span>}
                  <span className="spacer" />
                  {c.assignee && <Avatar name={c.assignee.name} url={c.assignee.avatar_url} size="xs" />}
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>
      {branchFor && <NewBranchModal card={branchFor} onClose={() => setBranchFor(null)} />}
    </main>
  )
}

export const fmt = (d?: string | null) => (d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '')
