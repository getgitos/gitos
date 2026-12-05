// Selector de repositorio y rama de la barra superior, al estilo GitKraken:
// «repositorio ▾  ›  rama ▾», cada uno con su lista y buscador.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Branch } from '../lib/git'
import { Icon } from './Icon'
import { t } from '../lib/i18n'

type Open = 'repo' | 'branch' | null

export function RepoBranchPicker({ onNewBranch }: { onNewBranch: () => void }) {
  const s = useStore()
  const nav = useNavigate()
  const st = s.repoState
  const [open, setOpen] = useState<Open>(null)
  const [q, setQ] = useState('')
  const [branches, setBranches] = useState<Branch[] | null>(null)
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const branchBtn = useRef<HTMLButtonElement>(null)
  const repo = s.current?.path

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  useEffect(() => {
    setQ('')
    setHi(0)
    if (open === 'branch' && repo) s.engine.branches(repo).then(setBranches).catch(() => setBranches([]))
  }, [open, repo, s.engine, s.version])

  const ql = q.trim().toLowerCase()
  const repos = useMemo(
    () => [...s.repos].sort((a, b) => (b.lastOpened ?? 0) - (a.lastOpened ?? 0)).filter((r) => !ql || r.name.toLowerCase().includes(ql) || r.path.toLowerCase().includes(ql)),
    [s.repos, ql],
  )
  const local = (branches ?? []).filter((b) => !b.remote && (!ql || b.name.toLowerCase().includes(ql)))
  const remote = (branches ?? []).filter(
    (b) => b.remote && !b.name.endsWith('/HEAD') && !local.some((l) => b.name.endsWith('/' + l.name)) && (!ql || b.name.toLowerCase().includes(ql)),
  )

  const pickRepo = (path: string) => {
    setOpen(null)
    if (path !== repo) s.openRepo(path)
  }
  const pickBranch = (b: Branch) => {
    setOpen(null)
    if (b.current || !repo) return
    const name = b.remote ? b.name.replace(/^[^/]+\//, '') : b.name
    s.run('Checkout…', () => s.engine.checkout(repo, b.name), t('Now on {branch}', { branch: name }))
  }

  const items: (() => void)[] = open === 'repo' ? repos.map((r) => () => pickRepo(r.path)) : [...local, ...remote].map((b) => () => pickBranch(b))
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setHi((h) => Math.min(h + 1, items.length - 1)))
    if (e.key === 'ArrowUp') (e.preventDefault(), setHi((h) => Math.max(h - 1, 0)))
    if (e.key === 'Enter') items[hi]?.()
    if (e.key === 'Escape') setOpen(null)
  }
  useEffect(() => setHi(0), [q])

  const head = st?.head ?? (st?.headSha ? st.headSha.slice(0, 7) : '…')
  const changes = st?.files.length ?? 0
  let idx = -1

  return (
    <div className="rb-picker" ref={box}>
      <button className={`rb-cell ${open === 'repo' ? 'on' : ''}`} onClick={() => setOpen(open === 'repo' ? null : 'repo')} title={t('Switch repository')}>
        <span className="rb-label">{t('repository')}</span>
        <span className="rb-value">
          <b>{s.current?.name ?? t('Choose…')}</b>
          <span className="rb-caret" />
        </span>
      </button>
      {s.current && (
        <>
          <Icon name="right" size={18} className="rb-sep" />
          <button ref={branchBtn} className={`rb-cell ${open === 'branch' ? 'on' : ''}`} onClick={() => setOpen(open === 'branch' ? null : 'branch')} title={t('Switch branch')}>
            <span className="rb-label">{st?.detached ? 'detached' : t('branch')}</span>
            <span className="rb-value">
              <span className="rb-branch">{head}</span>
              <span className="rb-caret" />
            </span>
          </button>
        </>
      )}

      {open && (
        <div className={`rb-pop ${open}`} style={open === 'branch' && window.innerWidth > 860 ? { left: branchBtn.current?.offsetLeft ?? 0 } : undefined}>
          <input autoFocus className="rb-search" placeholder={open === 'repo' ? t('Search repositories') : t('Search branches')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} />
          <div className="rb-list">
            {open === 'repo' &&
              (repos.length ? (
                repos.map((r) => {
                  idx++
                  const cur = r.path === repo
                  return (
                    <button key={r.path} className={`rb-item ${idx === hi ? 'hi' : ''}`} onClick={() => pickRepo(r.path)} title={r.path}>
                      <span className="rb-check">{cur && <Icon name="check" size={14} />}</span>
                      <span className="col" style={{ gap: 0, minWidth: 0, flex: 1 }}>
                        <b className="ellipsis">{r.name}</b>
                        <span className="small muted ellipsis">{r.fullName ?? r.path.replace(/^\/Users\/[^/]+/, '~')}</span>
                      </span>
                      {cur && changes > 0 && <span className="pill">{changes}</span>}
                    </button>
                  )
                })
              ) : (
                <div className="small muted" style={{ padding: 12 }}>{t('No results')}</div>
              ))}
            {open === 'branch' &&
              (branches === null ? (
                <div className="small muted" style={{ padding: 12 }}>{t('Loading…')}</div>
              ) : (
                <>
                  {local.length > 0 && <div className="rb-group">Local</div>}
                  {local.map((b) => {
                    idx++
                    return (
                      <button key={b.name} className={`rb-item ${idx === hi ? 'hi' : ''}`} onClick={() => pickBranch(b)}>
                        <span className="rb-check">{b.current && <Icon name="check" size={14} />}</span>
                        <span className="ellipsis" style={{ flex: 1 }}>{b.name}</span>
                        {(b.ahead > 0 || b.behind > 0) && (
                          <span className="small muted">
                            {b.ahead > 0 && `↑${b.ahead}`} {b.behind > 0 && `↓${b.behind}`}
                          </span>
                        )}
                      </button>
                    )
                  })}
                  {remote.length > 0 && <div className="rb-group">{t('Remote')}</div>}
                  {remote.map((b) => {
                    idx++
                    return (
                      <button key={b.name} className={`rb-item ${idx === hi ? 'hi' : ''}`} onClick={() => pickBranch(b)}>
                        <span className="rb-check" />
                        <span className="ellipsis" style={{ flex: 1 }}>{b.name}</span>
                        <Icon name="cloud" size={13} />
                      </button>
                    )
                  })}
                  {!local.length && !remote.length && <div className="small muted" style={{ padding: 12 }}>{t('No results')}</div>}
                </>
              ))}
          </div>
          <div className="rb-foot">
            {open === 'repo' ? (
              <button className="rb-item" onClick={() => (setOpen(null), nav('/repos'))}>
                <Icon name="plus" size={14} /> {t('Open or clone repository')}
              </button>
            ) : (
              <button className="rb-item" onClick={() => (setOpen(null), onNewBranch())}>
                <Icon name="plus" size={14} /> {t('New branch')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
