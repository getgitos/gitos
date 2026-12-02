import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, type Card } from '../lib/api'
import type { Branch } from '../lib/git'
import { Icon } from '../ui/Icon'

interface Item {
  id: string
  label: string
  hint?: string
  icon: string
  run: () => void
}

export function Palette({ onClose, onNewBranch }: { onClose: () => void; onNewBranch: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [branches, setBranches] = useState<Branch[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    if (s.current) s.engine.branches(s.current.path).then(setBranches).catch(() => undefined)
  }, [s.current, s.engine])

  useEffect(() => {
    if (!s.user || !s.project || q.length < 2) {
      setCards([])
      return
    }
    const t = setTimeout(() => api.cards(s.project!.id, { q, per_page: 8 }).then(setCards).catch(() => undefined), 200)
    return () => clearTimeout(t)
  }, [q, s.user, s.project])

  const go = (path: string) => () => nav(path)
  const items: Item[] = useMemo(() => {
    const repo = s.current?.path
    const list: Item[] = [
      ...s.repos.map((r) => ({ id: 'repo:' + r.path, label: r.name, hint: r.fullName ?? r.path, icon: 'folder', run: () => s.openRepo(r.path) })),
      { id: 'c:clone', label: 'Clonar repositorio', icon: 'download', run: go('/repos?tab=clone') },
      { id: 'c:new', label: 'Crear repositorio nuevo', icon: 'plus', run: go('/repos?tab=new') },
      ...(repo
        ? [
            { id: 'c:commit', label: 'Ver cambios y hacer commit', icon: 'changes', run: go('/changes') },
            { id: 'c:pull', label: 'Pull', icon: 'pull', run: () => s.run('Pull…', () => s.engine.pull(repo, { auth: s.authFor() }), 'Pull listo') },
            { id: 'c:push', label: 'Push', icon: 'push', run: () => s.run('Push…', () => s.engine.push(repo, { auth: s.authFor() }), 'Push listo') },
            { id: 'c:fetch', label: 'Fetch de todos los remotos', icon: 'fetch', run: () => s.run('Fetch…', () => s.engine.fetch(repo, { auth: s.authFor() }), 'Fetch listo') },
            { id: 'c:branch', label: 'Nueva rama', hint: '⇧⌘B', icon: 'branch', run: onNewBranch },
            { id: 'c:pr', label: 'Crear pull request', icon: 'pr', run: go('/prs/new') },
            { id: 'c:issue', label: 'Crear issue', icon: 'issue', run: go('/issues?new=1') },
            { id: 'c:stash', label: 'Stashes y reflog', icon: 'stash', run: go('/recover') },
            { id: 'c:tags', label: 'Tags y releases', icon: 'tag', run: go('/tags') },
            { id: 'c:compare', label: 'Comparar ramas', icon: 'eye', run: go('/compare') },
            { id: 'c:files', label: 'Archivos, historial y blame', icon: 'file', run: go('/files') },
            ...(s.caps.rebaseInteractive ? [{ id: 'c:rebase', label: 'Rebase interactivo', icon: 'rebase', run: go('/rebase') }] : []),
            ...(s.caps.terminal ? [{ id: 'c:term', label: 'Terminal', icon: 'terminal', run: go('/terminal') }] : []),
            ...branches
              .filter((b) => !b.current)
              .map((b) => ({
                id: 'b:' + b.name,
                label: `Cambiar a ${b.name}`,
                hint: b.remote ? 'remota' : 'local',
                icon: 'branch',
                run: () => s.run(`Checkout ${b.name}…`, () => s.engine.checkout(repo, b.name), `Ahora en ${b.name.replace(/^origin\//, '')}`),
              })),
          ]
        : []),
      { id: 'c:board', label: 'Tablero', icon: 'board', run: go('/board') },
      { id: 'c:list', label: 'Lista y backlog', icon: 'list', run: go('/list') },
      { id: 'c:timeline', label: 'Timeline', icon: 'gantt', run: go('/timeline') },
      { id: 'c:cal', label: 'Calendario', icon: 'calendar', run: go('/calendar') },
      { id: 'c:accounts', label: 'Cuentas: GitHub, Bitbucket y servidor', icon: 'link', run: go('/settings/accounts') },
      { id: 'c:org', label: 'Organización, miembros y permisos', icon: 'users', run: go('/settings/org') },
      { id: 'c:theme', label: s.theme === 'dark' ? 'Tema claro' : 'Tema oscuro', icon: s.theme === 'dark' ? 'sun' : 'moon', run: () => s.setTheme(s.theme === 'dark' ? 'light' : 'dark') },
    ]
    return list
  }, [s, branches, onNewBranch]) // eslint-disable-line

  const filtered = useMemo(() => {
    const cardItems: Item[] = cards.map((c) => ({ id: 'card:' + c.id, label: `${c.key} · ${c.title}`, hint: 'tarea', icon: 'board', run: go(`/card/${c.key}`) }))
    const term = q.toLowerCase().trim()
    const base = term ? items.filter((i) => (i.label + ' ' + (i.hint ?? '')).toLowerCase().includes(term)) : items
    return [...cardItems, ...base].slice(0, 60)
  }, [items, cards, q]) // eslint-disable-line

  useEffect(() => setSel(0), [q])

  const choose = (i: Item | undefined) => {
    if (!i) return
    onClose()
    i.run()
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 640 }}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Repos, ramas, tareas (RKM-…) o acciones"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((v) => Math.min(v + 1, filtered.length - 1))
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((v) => Math.max(v - 1, 0))
            }
            if (e.key === 'Enter') choose(filtered[sel])
          }}
        />
        <div style={{ overflowY: 'auto', maxHeight: '60vh', padding: '6px 0' }}>
          {filtered.map((i, idx) => (
            <div key={i.id} className={`palette-item ${idx === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(idx)} onClick={() => choose(i)}>
              <Icon name={i.icon} />
              <span className="ellipsis">{i.label}</span>
              {i.hint && <span className="hint ellipsis" style={{ maxWidth: 220 }}>{i.hint}</span>}
            </div>
          ))}
          {!filtered.length && <div className="empty">Nada coincide con «{q}»</div>}
        </div>
      </div>
    </div>
  )
}
