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

export const GIT_HINT: Record<string, string> = {
  todo: 'Al moverla a «En desarrollo», Gitos crea la rama.',
  in_progress: 'Rama creada; se mueve sola al abrir el PR.',
  in_review: 'PR abierto; pasa a «Listo» con la aprobación.',
  ready: 'Aprobado: haz merge desde el PR.',
  merged: 'En main; espera el despliegue.',
  deployed: 'Desplegado.',
  none: '',
}
export const KIND_LABEL: Record<string, string> = { feature: 'Funcionalidad', bug: 'Bug', chore: 'Tarea', spike: 'Investigación', epic: 'Épica' }
export const PRIO_LABEL: Record<string, string> = { low: 'Baja', medium: 'Media', high: 'Alta', urgent: 'Urgente' }

export function NeedSession({ children }: { children: React.ReactNode }) {
  const s = useStore()
  const nav = useNavigate()
  if (!s.user)
    return (
      <main className="main">
        <div className="card">
          <Empty icon="board" title="Inicia sesión en tu servidor de Gitos">
            <p>Tableros, tareas, sprints, permisos y equipo viven en tu backend (Rails). Tus tokens de GitHub y Bitbucket se quedan en este equipo.</p>
            <button className="btn primary" onClick={() => nav('/onboarding')}>
              Iniciar sesión
            </button>
          </Empty>
        </div>
      </main>
    )
  if (!s.project)
    return (
      <main className="main">
        <div className="card">
          <Empty icon="board" title="Crea tu primer proyecto">
            <p>Un proyecto agrupa repos y tareas con una clave (p. ej. RKM-123).</p>
            <button className="btn primary" onClick={() => nav('/settings/org')}>
              Crear proyecto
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
      if (branch && confirm(`¿Crear el PR de ${card.key} desde ${branch}?`)) nav(`/prs/new?head=${encodeURIComponent(branch)}`)
    }
  }

  const create = async (col: Column) => {
    if (!newTitle.trim()) return
    const c = await s.run('Creando…', () => api.createCard(project.id, { title: newTitle.trim(), column_id: col.id, sprint_id: sprint && sprint !== 'none' ? +sprint : undefined }), (c) => `${c.key} creada`)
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
        <h1>{activeSprint ? `${activeSprint.name}${activeSprint.starts_on ? ` · ${fmt(activeSprint.starts_on)} – ${fmt(activeSprint.ends_on)}` : ''}` : 'Tablero'}</h1>
        <ProjectPicker />
        <select className="select" style={{ width: 170, height: 32 }} value={sprint} onChange={(e) => setSprint(e.target.value)}>
          <option value="">Todos los sprints</option>
          <option value="none">Sin sprint (backlog)</option>
          {sprints.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} {x.state === 'active' ? '· activo' : x.state === 'closed' ? '· cerrado' : ''}
            </option>
          ))}
        </select>
        <button className={`chip ${!mine ? 'on' : ''}`} onClick={() => setMine(false)}>
          Todo el equipo
        </button>
        <button className={`chip ${mine ? 'on' : ''}`} onClick={() => setMine(true)}>
          Solo mías
        </button>
        <span className="spacer" />
        <Link to="/settings/rules" className="btn secondary sm">
          Reglas de automatización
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
                <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setAdding(col.id)} title="Nueva tarea">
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
                  placeholder="Título de la tarea"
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
                    Crear
                  </button>
                  <button className="btn ghost sm" onClick={() => setAdding(null)}>
                    Cancelar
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
                    ...columns.filter((x) => x.id !== col.id).map((x) => ({ label: `Mover a ${x.name}`, onClick: () => move(c, x) })),
                    { separator: true },
                    { label: 'Crear rama para esta tarea', disabled: !s.current, onClick: () => setBranchFor(c) },
                  ])
                }}
              >
                <div className="row">
                  <span className="key">{c.key}</span>
                  <span className={`small prio-${c.priority}`} title={`Prioridad ${PRIO_LABEL[c.priority]}`}>
                    {c.priority === 'urgent' ? '▲▲' : c.priority === 'high' ? '▲' : ''}
                  </span>
                  <span className="spacer" />
                  {c.kind === 'bug' && <span className="pill red">bug</span>}
                  {c.kind === 'epic' && <span className="pill">épica</span>}
                  <button
                    className="icon-btn only-mobile"
                    style={{ width: 24, height: 24 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      openMenu(e, columns.filter((x) => x.id !== col.id).map((x) => ({ label: `Mover a ${x.name}`, onClick: () => move(c, x) })))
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

export const fmt = (d?: string | null) => (d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('es', { day: 'numeric', month: 'short' }) : '')
