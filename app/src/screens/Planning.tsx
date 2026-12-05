import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, type Card, type Column, type Sprint } from '../lib/api'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { Empty, Loading } from '../ui/misc'
import { Modal } from '../ui/Modal'
import { useCached } from '../lib/cache'
import { ProjectPicker, fmt, KIND_LABEL, PRIO_LABEL } from './Board'
import { locale, t, tn } from '../lib/i18n'

const iso = (d: Date) => d.toISOString().slice(0, 10)

/** Lista, backlog y sprints. */
export function ListView() {
  const s = useStore()
  const project = s.project!
  const [q, setQ] = useState('')
  const [newSprint, setNewSprint] = useState(false)
  const [reload, setReload] = useState(0)
  const bq = useCached<[Card[], Column[], Sprint[]]>(
    `api:${s.user?.id ?? 0}:p${project.id}:backlog`,
    () => Promise.all([api.cards(project.id, { per_page: 200, parent_id: 'none' }), api.columns(project.id), api.sprints(project.id)]),
    [reload, s.version],
  )
  const [cards, columns, sprints] = bq.data ?? [null, [] as Column[], [] as Sprint[]]
  useEffect(() => {
    if (bq.error && !bq.data) s.toast(bq.error, 'error')
  }, [bq.error]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => (cards ?? []).filter((c) => (c.key + ' ' + c.title + ' ' + c.labels.join(' ')).toLowerCase().includes(q.toLowerCase())), [cards, q])
  if (!cards) return <main className="main"><Loading /></main>

  const groups: { sprint: Sprint | null; cards: Card[] }[] = [
    ...sprints.filter((x) => x.state !== 'closed').map((sp) => ({ sprint: sp, cards: filtered.filter((c) => c.sprint_id === sp.id) })),
    { sprint: null, cards: filtered.filter((c) => !c.sprint_id || sprints.find((x) => x.id === c.sprint_id)?.state === 'closed') },
  ]
  const setSprintFor = async (c: Card, sprintId: number | null) => {
    await s.run(t('Moving…'), () => api.updateCard(c.id, { sprint_id: sprintId }))
    setReload((r) => r + 1)
  }

  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('List & backlog')}</h1>
        <ProjectPicker />
        <input className="input" style={{ width: 220, height: 32 }} placeholder={t('Filter cards')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        {s.can('sprint.manage') && (
          <button className="btn secondary sm" onClick={() => setNewSprint(true)}>
            <Icon name="plus" /> {t('New sprint')}
          </button>
        )}
      </div>
      {groups.map(({ sprint, cards }) => (
        <div key={sprint?.id ?? 'backlog'} className="card">
          <div className="table-head" style={{ height: 'auto', padding: '10px 16px', gap: 10, flexWrap: 'wrap' }}>
            <b style={{ color: 'var(--heading)', fontSize: 14 }}>{sprint ? sprint.name : 'Backlog'}</b>
            {sprint && (
              <span className="muted">
                {fmt(sprint.starts_on)} – {fmt(sprint.ends_on)} {sprint.state === 'active' ? t('· active') : t('· planned')}
              </span>
            )}
            <span className="muted">
              {tn(cards.length, '{n} card · {pts} pts', '{n} cards · {pts} pts', { pts: cards.reduce((n, c) => n + (c.estimate ?? 0), 0) })}
            </span>
            {sprint?.goal && <span className="muted ellipsis">🎯 {sprint.goal}</span>}
            <span className="spacer" />
            {sprint && s.can('sprint.manage') && sprint.state === 'planned' && (
              <button className="btn sm secondary" onClick={() => s.run(t('Starting…'), () => api.updateSprint(sprint.id, { state: 'active' }), t('Sprint started')).then(() => setReload((r) => r + 1))}>
                {t('Start sprint')}
              </button>
            )}
            {sprint && s.can('sprint.manage') && sprint.state === 'active' && (
              <button className="btn sm secondary" onClick={() => confirm(t('Close {name}?', { name: sprint.name })) && s.run(t('Closing…'), () => api.updateSprint(sprint.id, { state: 'closed' }), t('Sprint closed')).then(() => setReload((r) => r + 1))}>
                {t('Close sprint')}
              </button>
            )}
          </div>
          {cards.map((c) => (
            <div key={c.id} className="list-row" style={{ cursor: 'default' }}>
              <Link to={`/card/${c.key}`} style={{ width: 80, fontWeight: 700 }}>
                {c.key}
              </Link>
              <Link to={`/card/${c.key}`} className="ellipsis" style={{ flex: 1, color: 'var(--text)' }}>
                {c.title}
              </Link>
              <span className="pill hide-mobile">{KIND_LABEL[c.kind]}</span>
              <span className={`small prio-${c.priority} hide-mobile`} style={{ width: 60 }}>
                {PRIO_LABEL[c.priority]}
              </span>
              <span className="small muted hide-mobile" style={{ width: 110 }}>
                {columns.find((x) => x.id === c.column_id)?.name}
              </span>
              <span className="small muted hide-mobile" style={{ width: 40 }}>
                {c.estimate ?? ''}
              </span>
              {c.assignee ? <Avatar name={c.assignee.name} size="xs" /> : <span style={{ width: 20 }} />}
              {s.can('card.update') && (
                <select className="select" style={{ width: 130, height: 28, fontSize: 12 }} value={c.sprint_id ?? ''} onChange={(e) => setSprintFor(c, e.target.value ? +e.target.value : null)}>
                  <option value="">Backlog</option>
                  {sprints
                    .filter((x) => x.state !== 'closed')
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              )}
            </div>
          ))}
          {!cards.length && <div className="small muted" style={{ padding: 16 }}>{t('No cards')}</div>}
        </div>
      ))}
      {newSprint && <NewSprintModal onClose={() => (setNewSprint(false), setReload((r) => r + 1))} />}
    </main>
  )
}

function NewSprintModal({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const today = new Date()
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [start, setStart] = useState(iso(today))
  const [end, setEnd] = useState(iso(new Date(today.getTime() + 13 * 86400000)))
  return (
    <Modal
      title={t('New sprint')}
      onClose={onClose}
      footer={
        <button className="btn primary" disabled={!name.trim()} onClick={async () => (await s.run(t('Creating…'), () => api.createSprint(s.project!.id, { name, goal, starts_on: start, ends_on: end }), t('Sprint created')), onClose())}>
          {t('Create')}
        </button>
      }
    >
      <div className="field">
        <label>{t('Name')}</label>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 49" />
      </div>
      <div className="field">
        <label>{t('Goal')}</label>
        <input className="input" value={goal} onChange={(e) => setGoal(e.target.value)} />
      </div>
      <div className="grid2">
        <div className="field">
          <label>{t('Start')}</label>
          <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="field">
          <label>{t('End')}</label>
          <input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
    </Modal>
  )
}

/** Timeline / Gantt de tareas y sprints. */
export function Timeline() {
  const s = useStore()
  const nav = useNavigate()
  const project = s.project!
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 14 * 86400000)))
  const [to, setTo] = useState(() => iso(new Date(Date.now() + 45 * 86400000)))
  const tq = useCached<{ cards: Card[]; sprints: Sprint[] }>(`api:${s.user?.id ?? 0}:p${project.id}:timeline:${from}:${to}`, () => api.timeline(project.id, from, to), [s.version])
  const data = tq.data ?? null
  useEffect(() => {
    if (tq.error && !tq.data) s.toast(tq.error, 'error')
  }, [tq.error]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <main className="main"><Loading /></main>
  const a = new Date(from + 'T00:00:00').getTime()
  const b = new Date(to + 'T23:59:59').getTime()
  const span = b - a
  const x = (d: string) => Math.max(0, Math.min(100, ((new Date(d + 'T12:00:00').getTime() - a) / span) * 100))
  const days = Math.round(span / 86400000)
  const weeks = Array.from({ length: Math.ceil(days / 7) + 1 }, (_, i) => a + i * 7 * 86400000).filter((w) => w <= b)
  const todayX = ((Date.now() - a) / span) * 100
  const shift = (n: number) => {
    setFrom(iso(new Date(new Date(from).getTime() + n * 86400000)))
    setTo(iso(new Date(new Date(to).getTime() + n * 86400000)))
  }
  const cards = [...data.cards].sort((p, q) => (p.start_on ?? p.due_on ?? '').localeCompare(q.start_on ?? q.due_on ?? ''))

  return (
    <main className="main">
      <div className="toolbar">
        <h1>Timeline</h1>
        <ProjectPicker />
        <button className="btn ghost sm" onClick={() => shift(-14)}>
          <Icon name="left" />
        </button>
        <span className="small">
          {fmt(from)} – {fmt(to)}
        </span>
        <button className="btn ghost sm" onClick={() => shift(14)}>
          <Icon name="right" />
        </button>
      </div>
      <div className="card pad" style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 820 }}>
          <div style={{ marginLeft: 280, position: 'relative', height: 22 }} className="small muted">
            {weeks.map((w) => (
              <span key={w} style={{ position: 'absolute', left: `${((w - a) / span) * 100}%` }}>
                {new Date(w).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
              </span>
            ))}
          </div>
          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', left: `calc(280px + (100% - 280px) * ${todayX / 100})`, top: 0, bottom: 0, width: 2, background: 'var(--orange)', zIndex: 1 }} title={t('Today')} />
            {data.sprints.map((sp) => (
              <div key={'s' + sp.id} className="row" style={{ height: 30 }}>
                <span className="small ellipsis" style={{ width: 272, flexShrink: 0, fontWeight: 700, color: 'var(--heading)' }}>
                  {sp.name}
                </span>
                <span style={{ flex: 1, position: 'relative', height: 18 }}>
                  {sp.starts_on && sp.ends_on && (
                    <span style={{ position: 'absolute', left: `${x(sp.starts_on)}%`, width: `${Math.max(x(sp.ends_on) - x(sp.starts_on), 0.5)}%`, top: 0, bottom: 0, background: 'var(--blue-10)', border: '1px solid var(--blue-8)', borderRadius: 4 }} />
                  )}
                </span>
              </div>
            ))}
            {cards.map((c) => {
              const start = c.start_on ?? c.due_on!
              const end = c.due_on ?? c.start_on!
              const done = c.links?.some((l) => l.kind === 'pull_request' && l.state === 'merged')
              return (
                <div key={c.id} className="row" style={{ height: 30, cursor: 'pointer' }} onClick={() => nav(`/card/${c.key}`)}>
                  <span className="small ellipsis" style={{ width: 272, flexShrink: 0 }}>
                    <b style={{ color: 'var(--blue)' }}>{c.key}</b> {c.title}
                  </span>
                  <span style={{ flex: 1, position: 'relative', height: 18 }}>
                    <span
                      title={`${fmt(start)} → ${fmt(end)}`}
                      style={{
                        position: 'absolute',
                        left: `${x(start)}%`,
                        width: `${Math.max(x(end) - x(start), 0.8)}%`,
                        top: 0,
                        bottom: 0,
                        borderRadius: 9,
                        background: done ? 'var(--green-4)' : c.kind === 'bug' ? 'var(--orange-6)' : c.kind === 'epic' ? 'var(--navy)' : 'var(--blue)',
                      }}
                    />
                  </span>
                </div>
              )
            })}
            {!cards.length && !data.sprints.length && <Empty icon="gantt" title={t('Nothing in this range')}>{t('Add start or due dates to cards.')}</Empty>}
          </div>
        </div>
      </div>
    </main>
  )
}

/** Calendario mensual con entregas de tareas y sprints. */
export function Calendar() {
  const s = useStore()
  const nav = useNavigate()
  const project = s.project!
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const first = new Date(month)
  const startGrid = new Date(first)
  startGrid.setDate(1 - ((first.getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, i) => new Date(startGrid.getTime() + i * 86400000))
  const data = useCached<{ cards: Card[]; sprints: Sprint[] }>(`api:${s.user?.id ?? 0}:p${project.id}:timeline:${iso(days[0])}:${iso(days[41])}`, () => api.timeline(project.id, iso(days[0]), iso(days[41])), [s.version]).data ?? null
  const go = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
  const today = iso(new Date())
  return (
    <main className="main">
      <div className="toolbar">
        <h1 style={{ textTransform: 'capitalize' }}>{month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</h1>
        <ProjectPicker />
        <button className="btn ghost sm" onClick={() => go(-1)}>
          <Icon name="left" />
        </button>
        <button className="btn ghost sm" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
          {t('Today')}
        </button>
        <button className="btn ghost sm" onClick={() => go(1)}>
          <Icon name="right" />
        </button>
      </div>
      <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', overflow: 'hidden' }}>
        {[t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat'), t('Sun')].map((d) => (
          <div key={d} className="small muted" style={{ padding: 8, fontWeight: 700, borderBottom: '1px solid var(--line)' }}>
            {d}
          </div>
        ))}
        {days.map((d) => {
          const key = iso(d)
          const due = data?.cards.filter((c) => c.due_on === key) ?? []
          const starts = data?.sprints.filter((sp) => sp.starts_on === key || sp.ends_on === key) ?? []
          const other = d.getMonth() !== month.getMonth()
          return (
            <div key={key} style={{ minHeight: 96, padding: 6, borderRight: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: other ? 'var(--surface-2)' : undefined, display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <span className="small" style={{ fontWeight: key === today ? 700 : 400, color: key === today ? 'var(--orange)' : other ? 'var(--text-4)' : 'var(--text-2)' }}>
                {d.getDate()}
              </span>
              {starts.map((sp) => (
                <span key={sp.id} className="pill blue ellipsis" style={{ fontSize: 10 }}>
                  {sp.starts_on === key ? '▶' : '■'} {sp.name}
                </span>
              ))}
              {due.map((c) => (
                <span key={c.id} className="ellipsis small" style={{ cursor: 'pointer', background: 'var(--accent-bg)', color: 'var(--accent-text)', borderRadius: 4, padding: '1px 4px', fontSize: 11 }} onClick={() => nav(`/card/${c.key}`)}>
                  {c.key} {c.title}
                </span>
              ))}
            </div>
          )
        })}
      </div>
    </main>
  )
}
