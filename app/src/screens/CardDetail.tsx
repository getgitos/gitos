import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, type Activity, type Card, type Column, type Comment, type Membership, type Sprint } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Loading } from '../ui/misc'
import { Markdown } from '../ui/Markdown'
import { ago } from '../ui/format'
import { openExternal } from '../lib/platform'
import { NewBranchModal } from './NewBranchModal'
import { KIND_LABEL, PRIO_LABEL } from './Board'
import { useCached } from '../lib/cache'
import { t } from '../lib/i18n'

export function CardDetail() {
  const { key } = useParams()
  const s = useStore()
  const nav = useNavigate()
  const [editDesc, setEditDesc] = useState(false)
  const [desc, setDesc] = useState('')
  const [title, setTitle] = useState('')
  const [comment, setComment] = useState('')
  const [subtask, setSubtask] = useState('')
  const [branchModal, setBranchModal] = useState(false)
  const [reload, setReload] = useState(0)

  // La tarjeta y lo que cuelga de ella salen de la caché y se refrescan en segundo plano.
  const uid = s.user?.id ?? 0
  const cq = useCached<Card>(key ? `api:${uid}:card:${key}` : null, () => api.cardByKey(key!), [reload])
  const card = cq.data ?? null
  const setCard = cq.mutate
  const error = card ? null : cq.error
  const pid = card?.project_id
  const columns = useCached<Column[]>(pid ? `api:${uid}:p${pid}:columns` : null, () => api.columns(pid!), [reload]).data ?? []
  const sprints = useCached<Sprint[]>(pid ? `api:${uid}:p${pid}:sprints` : null, () => api.sprints(pid!), [reload]).data ?? []
  const comments = useCached<Comment[]>(card ? `api:${uid}:card:${card.id}:comments` : null, () => api.comments(card!.id), [reload]).data ?? []
  const activity = useCached<Activity[]>(card ? `api:${uid}:card:${card.id}:activity` : null, () => api.cardActivities(card!.id), [reload]).data ?? []
  const members = useCached<Membership[]>(s.org ? `api:${uid}:org${s.org.id}:members` : null, () => api.memberships(s.org!.id), [], { fresh: 300_000 }).data ?? []
  useEffect(() => {
    if (!card) return
    setDesc(card.description ?? '')
    setTitle(card.title)
  }, [card?.id, card?.updated_at]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!s.user) return <main className="main"><div className="callout">{t('Sign in to see cards.')}</div></main>
  if (error) return <main className="main"><div className="callout err">{key}: {error}</div></main>
  if (!card) return <main className="main"><Loading /></main>

  const update = async (patch: Partial<Card>) => {
    const r = await s.run(t('Saving…'), () => api.updateCard(card.id, patch))
    if (r) setCard({ ...card, ...r })
  }
  const col = columns.find((c) => c.id === card.column_id)
  const branches = card.links?.filter((l) => l.kind === 'branch') ?? []
  const prs = card.links?.filter((l) => l.kind === 'pull_request') ?? []
  const others = card.links?.filter((l) => !['branch', 'pull_request'].includes(l.kind)) ?? []
  const canEdit = s.can('card.update')

  return (
    <main className="main">
      <div className="row small muted">
        <Link to="/board">{t('Board')}</Link> <Icon name="right" />
        {card.parent && (
          <>
            <Link to={`/card/${card.parent.key}`}>{card.parent.key}</Link> <Icon name="right" />
          </>
        )}
        <b style={{ color: 'var(--blue)' }}>{card.key}</b>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="col" style={{ flex: 2, gap: 12, minWidth: 0 }}>
          <div className="card pad col" style={{ gap: 12 }}>
            <input
              className="input"
              style={{ fontSize: 22, fontWeight: 700, color: 'var(--heading)', border: 0, padding: 0, height: 'auto', boxShadow: 'none' }}
              value={title}
              disabled={!canEdit}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== card.title && update({ title: title.trim() })}
            />
            <div className="row">
              <h3>{t('Description')}</h3>
              <span className="spacer" />
              {canEdit && !editDesc && (
                <button className="btn ghost sm" onClick={() => setEditDesc(true)}>
                  <Icon name="edit" /> {t('Edit')}
                </button>
              )}
            </div>
            {editDesc ? (
              <>
                <textarea className="textarea" rows={10} value={desc} onChange={(e) => setDesc(e.target.value)} autoFocus />
                <div className="row">
                  <button className="btn primary sm" onClick={async () => (await update({ description: desc }), setEditDesc(false))}>
                    {t('Save')}
                  </button>
                  <button className="btn ghost sm" onClick={() => (setDesc(card.description ?? ''), setEditDesc(false))}>
                    {t('Cancel')}
                  </button>
                </div>
              </>
            ) : (
              <Markdown text={card.description ?? ''} />
            )}
          </div>

          <div className="card pad col">
            <div className="row">
              <h3>{t('Linked code')}</h3>
              <span className="spacer" />
              {s.current && (
                <button className="btn secondary sm" onClick={() => setBranchModal(true)}>
                  <Icon name="branch" /> {branches.length ? t('Another branch') : t('Start work (create branch)')}
                </button>
              )}
              {branches[0] && s.hosting && !prs.some((p) => p.state === 'open') && (
                <button className="btn primary sm" onClick={() => nav(`/prs/new?head=${encodeURIComponent(branches[0].ref!)}`)}>
                  <Icon name="pr" /> {t('Create PR')}
                </button>
              )}
            </div>
            {!card.links?.length && <span className="small muted">{t('No branches or PRs. Create a branch with {key} in its name and it links itself.', { key: card.key })}</span>}
            {branches.map((l) => (
              <div key={l.id} className="row small">
                <Icon name="branch" />
                <b className="ellipsis">{l.ref}</b>
                <span className="muted">{l.repository}</span>
                <span className="pill">{l.state}</span>
                <span className="spacer" />
                {s.current && s.repoState?.head !== l.ref && (
                  <button className="btn ghost sm" onClick={() => s.run('Checkout…', () => s.engine.checkout(s.current!.path, l.ref!), t('Now on {branch}', { branch: l.ref }))}>
                    Checkout
                  </button>
                )}
              </div>
            ))}
            {prs.map((l) => (
              <div key={l.id} className="row small">
                <Icon name="pr" style={{ color: l.state === 'merged' ? 'var(--blue)' : 'var(--green)' }} />
                <Link to={s.current?.fullName === l.repository ? `/prs/${l.number}` : '#'} onClick={(e) => s.current?.fullName !== l.repository && l.url && (e.preventDefault(), openExternal(l.url))}>
                  #{l.number} {l.title}
                </Link>
                <span className="muted">{l.repository}</span>
                <span className="pill">{l.state}</span>
              </div>
            ))}
            {others.map((l) => (
              <div key={l.id} className="row small">
                <Icon name={l.kind === 'issue' ? 'issue' : l.kind === 'deployment' ? 'rocket' : 'commit'} />
                <span className="ellipsis">
                  {l.kind === 'issue' ? `Issue #${l.number} ${l.title ?? ''}` : l.kind === 'deployment' ? t('Deployment to {ref}', { ref: l.ref }) : l.ref?.slice(0, 7)}
                </span>
                <span className="muted">{l.repository}</span>
                {l.url && (
                  <button className="icon-btn" onClick={() => openExternal(l.url!)}>
                    <Icon name="external" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="card pad col">
            <h3>{t('Subtasks · {n}', { n: card.subtasks?.length ?? 0 })}</h3>
            {card.subtasks?.map((t) => (
              <Link key={t.id} to={`/card/${t.key}`} className="row small" style={{ color: 'inherit' }}>
                <b style={{ color: 'var(--blue)' }}>{t.key}</b>
                <span className="ellipsis" style={{ flex: 1 }}>
                  {t.title}
                </span>
                <span className="muted">{columns.find((c) => c.id === t.column_id)?.name}</span>
              </Link>
            ))}
            {s.can('card.create') && (
              <input
                className="input"
                placeholder={t('+ Add subtask (Enter)')}
                value={subtask}
                onChange={(e) => setSubtask(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter' && subtask.trim()) {
                    await s.run(t('Creating…'), () => api.createCard(card.project_id, { title: subtask.trim(), parent_id: card.id, sprint_id: card.sprint_id ?? undefined }))
                    setSubtask('')
                    setReload((r) => r + 1)
                  }
                }}
              />
            )}
          </div>

          <div className="card pad col">
            <h3>{t('Comments · {n}', { n: comments.length })}</h3>
            {comments.map((c) => (
              <div key={c.id} className="row" style={{ alignItems: 'flex-start' }}>
                <Avatar name={c.author?.name} url={c.author?.avatar_url} />
                <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                  <span className="small">
                    <b>{c.author?.name}</b> <span className="muted">{ago(c.created_at)}{c.edited_at ? ` · ${t('edited')}` : ''}</span>
                  </span>
                  <Markdown text={c.body} />
                </div>
                {c.author?.id === s.user?.id && (
                  <button className="icon-btn" onClick={() => s.run(t('Deleting…'), () => api.deleteComment(c.id)).then(() => setReload((r) => r + 1))}>
                    <Icon name="trash" />
                  </button>
                )}
              </div>
            ))}
            {s.can('comment.create') && (
              <>
                <textarea className="textarea" rows={3} placeholder={t('Comment; use @username to notify')} value={comment} onChange={(e) => setComment(e.target.value)} />
                <button
                  className="btn primary sm"
                  style={{ alignSelf: 'flex-start' }}
                  disabled={!comment.trim()}
                  onClick={async () => {
                    if (await s.run(t('Commenting…'), () => api.addComment(card.id, comment.trim()))) {
                      setComment('')
                      setReload((r) => r + 1)
                    }
                  }}
                >
                  {t('Comment')}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="col" style={{ flex: 1, minWidth: 260, gap: 12 }}>
          <div className="card pad col" style={{ gap: 12 }}>
            <Field label={t('Status')}>
              <select className="select" disabled={!s.can('card.move')} value={card.column_id} onChange={async (e) => {
                const r = await s.run(t('Moving…'), () => api.moveCard(card.id, +e.target.value, 9999))
                if (r) setCard({ ...card, ...r })
              }}>
                {columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Assignee')}>
              <select className="select" disabled={!canEdit} value={card.assignee_id ?? ''} onChange={(e) => update({ assignee_id: e.target.value ? +e.target.value : null })}>
                <option value="">{t('Unassigned')}</option>
                {members.map((m) => (
                  <option key={m.user.id} value={m.user.id}>
                    {m.user.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid2">
              <Field label={t('Type')}>
                <select className="select" disabled={!canEdit} value={card.kind} onChange={(e) => update({ kind: e.target.value as Card['kind'] })}>
                  {Object.entries(KIND_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('Priority')}>
                <select className="select" disabled={!canEdit} value={card.priority} onChange={(e) => update({ priority: e.target.value as Card['priority'] })}>
                  {Object.entries(PRIO_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Sprint">
              <select className="select" disabled={!canEdit} value={card.sprint_id ?? ''} onChange={(e) => update({ sprint_id: e.target.value ? +e.target.value : null })}>
                <option value="">Backlog</option>
                {sprints.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid2">
              <Field label={t('Start')}>
                <input type="date" className="input" disabled={!canEdit} value={card.start_on ?? ''} onChange={(e) => update({ start_on: e.target.value || null })} />
              </Field>
              <Field label={t('Due')}>
                <input type="date" className="input" disabled={!canEdit} value={card.due_on ?? ''} onChange={(e) => update({ due_on: e.target.value || null })} />
              </Field>
            </div>
            <div className="grid2">
              <Field label={t('Estimate (pts)')}>
                <input type="number" min={0} className="input" disabled={!canEdit} defaultValue={card.estimate ?? ''} onBlur={(e) => update({ estimate: e.target.value ? +e.target.value : null })} />
              </Field>
              <Field label={t('Labels')}>
                <input className="input" disabled={!canEdit} defaultValue={card.labels.join(', ')} onBlur={(e) => update({ labels: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
              </Field>
            </div>
            <span className="small muted">
              {col
                ? t('Created by {name} · {ago} · column {column}', { name: card.reporter?.name ?? '—', ago: ago(card.created_at), column: col.name })
                : t('Created by {name} · {ago}', { name: card.reporter?.name ?? '—', ago: ago(card.created_at) })}
            </span>
            {s.can('card.delete') && (
              <button
                className="btn danger sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={async () => {
                  if (confirm(t('Delete {name}?', { name: card.key })) && (await s.run(t('Deleting…'), async () => (await api.deleteCard(card.id), true), t('{key} deleted', { key: card.key })))) nav('/board')
                }}
              >
                {t('Delete card')}
              </button>
            )}
          </div>
          <div className="card pad col" style={{ gap: 4 }}>
            <h3>{t('Activity')}</h3>
            {activity.slice(0, 25).map((a) => (
              <div key={a.id} className="tl-item">
                <span className="tl-dot" />
                <span className="small">
                  <b>{a.actor?.name ?? 'Gitos'}</b> {describeActivity(a)} <span className="muted">· {ago(a.created_at)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {branchModal && <NewBranchModal card={card} onClose={() => (setBranchModal(false), setReload((r) => r + 1))} />}
    </main>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  )
}

export function describeActivity(a: Activity): string {
  const d = a.data ?? {}
  switch (a.action) {
    case 'card.created': return d.key ? t('created {key}', { key: d.key }) : t('created the card')
    case 'card.moved': {
      const vars = { key: d.key ?? '', column: d.to_column }
      if (d.via === 'rule') return d.to_column ? t('moved {key} to {column} (automation rule)', vars) : t('moved {key} to another column (automation rule)', vars)
      return d.to_column ? t('moved {key} to {column}', vars) : t('moved {key} to another column', vars)
    }
    case 'card.updated': return d.changes ? t('updated {key} ({fields})', { key: d.key ?? '', fields: Object.keys(d.changes).join(', ') }) : t('updated {key}', { key: d.key ?? '' })
    case 'card.assigned': return d.assignee ? t('assigned {key} to {assignee}', { key: d.key ?? '', assignee: d.assignee }) : t('assigned {key}', { key: d.key ?? '' })
    case 'card.linked': {
      const ref = d.ref ?? (d.number ? '#' + d.number : '')
      return d.kind ? t('linked {kind} {ref}', { kind: d.kind, ref }) : t('linked code {ref}', { ref })
    }
    case 'card.deleted': return d.key ? t('deleted {key}', { key: d.key }) : t('deleted a card')
    case 'comment.created': return t('commented on {key}', { key: d.key ?? '' })
    default:
      if (a.action.startsWith('git.')) {
        const event = a.action.slice(4).replace('_', ' ')
        return d.branch ? t('git event: {event} on {branch}', { event, branch: d.branch }) : t('git event: {event}', { event })
      }
      return a.action.replace('.', ' ')
  }
}
