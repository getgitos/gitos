import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, type Card } from '../lib/api'
import type { Branch } from '../lib/git'
import { Icon } from '../ui/Icon'
import { t } from '../lib/i18n'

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
    const timer = setTimeout(() => api.cards(s.project!.id, { q, per_page: 8 }).then(setCards).catch(() => undefined), 200)
    return () => clearTimeout(timer)
  }, [q, s.user, s.project])

  const go = (path: string) => () => nav(path)
  const items: Item[] = useMemo(() => {
    const repo = s.current?.path
    const list: Item[] = [
      ...s.repos.map((r) => ({ id: 'repo:' + r.path, label: r.name, hint: r.fullName ?? r.path, icon: 'folder', run: () => s.openRepo(r.path) })),
      { id: 'c:clone', label: t('Clone repository'), icon: 'download', run: go('/repos?tab=clone') },
      { id: 'c:new', label: t('Create new repository'), icon: 'plus', run: go('/repos?tab=new') },
      ...(repo
        ? [
            { id: 'c:commit', label: t('View changes and commit'), icon: 'changes', run: go('/history?wip=1') },
            { id: 'c:pull', label: 'Pull', icon: 'pull', run: () => s.run(t('Pull…'), () => s.engine.pull(repo, { auth: s.authFor() }), t('Pull done')) },
            { id: 'c:push', label: 'Push', icon: 'push', run: () => s.run(t('Push…'), () => s.engine.push(repo, { auth: s.authFor() }), t('Push done')) },
            { id: 'c:fetch', label: t('Fetch all remotes'), icon: 'fetch', run: () => s.run(t('Fetch…'), () => s.engine.fetch(repo, { auth: s.authFor() }), t('Fetch done')) },
            { id: 'c:branch', label: t('New branch'), hint: '⇧⌘B', icon: 'branch', run: onNewBranch },
            { id: 'c:pr', label: t('Create pull request'), icon: 'pr', run: go('/prs/new') },
            { id: 'c:issue', label: t('Create issue'), icon: 'issue', run: go('/issues?new=1') },
            { id: 'c:stash', label: t('Stashes and reflog'), icon: 'stash', run: go('/recover') },
            { id: 'c:tags', label: t('Tags and releases'), icon: 'tag', run: go('/tags') },
            { id: 'c:compare', label: t('Compare branches'), icon: 'eye', run: go('/compare') },
            { id: 'c:files', label: t('Files, history and blame'), icon: 'file', run: go('/files') },
            ...(s.caps.rebaseInteractive ? [{ id: 'c:rebase', label: t('Interactive rebase'), icon: 'rebase', run: go('/rebase') }] : []),
            ...(s.caps.terminal ? [{ id: 'c:term', label: t('Terminal'), icon: 'terminal', run: go('/terminal') }] : []),
            ...branches
              .filter((b) => !b.current)
              .map((b) => ({
                id: 'b:' + b.name,
                label: t('Switch to {branch}', { branch: b.name }),
                hint: b.remote ? t('remote') : t('local'),
                icon: 'branch',
                run: () => s.run(t('Checkout {branch}…', { branch: b.name }), () => s.engine.checkout(repo, b.name), t('Now on {branch}', { branch: b.name.replace(/^origin\//, '') })),
              })),
          ]
        : []),
      { id: 'c:board', label: t('Board'), icon: 'board', run: go('/board') },
      { id: 'c:list', label: t('List and backlog'), icon: 'list', run: go('/list') },
      { id: 'c:timeline', label: t('Timeline'), icon: 'gantt', run: go('/timeline') },
      { id: 'c:cal', label: t('Calendar'), icon: 'calendar', run: go('/calendar') },
      { id: 'c:accounts', label: t('Accounts: GitHub, Bitbucket and server'), icon: 'link', run: go('/settings/accounts') },
      { id: 'c:org', label: t('Organization, members and permissions'), icon: 'users', run: go('/settings/org') },
      { id: 'c:theme', label: s.theme === 'dark' ? t('Light theme') : t('Dark theme'), icon: s.theme === 'dark' ? 'sun' : 'moon', run: () => s.setTheme(s.theme === 'dark' ? 'light' : 'dark') },
    ]
    return list
  }, [s, branches, onNewBranch]) // eslint-disable-line

  const filtered = useMemo(() => {
    const cardItems: Item[] = cards.map((c) => ({ id: 'card:' + c.id, label: `${c.key} · ${c.title}`, hint: t('task'), icon: 'board', run: go(`/card/${c.key}`) }))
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
          placeholder={t('Repos, branches, tasks (RKM-…) or actions')}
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
          {!filtered.length && <div className="empty">{t('Nothing matches “{q}”', { q })}</div>}
        </div>
      </div>
    </div>
  )
}
