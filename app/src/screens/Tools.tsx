import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { api, type Notification } from '../lib/api'
import type { BlameLine, Commit, CommitFile, ConflictVersions, RebaseAction, RebaseStep, ReflogEntry, Stash, Tag } from '../lib/git'
import type { Release } from '../lib/hosting'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { CommitSubject, Empty, FileStat, Loading, ProviderIcon } from '../ui/misc'
import { DiffView } from '../ui/DiffView'
import { Markdown } from '../ui/Markdown'
import { Modal } from '../ui/Modal'
import { ago, short } from '../ui/format'
import { useRepoStatuses } from './Home'
import { openExternal } from '../lib/platform'
import { t, tn } from '../lib/i18n'

// ---------------- Workspace multi-repo ----------------
export function Workspace() {
  const s = useStore()
  const { list, loading, load } = useRepoStatuses()
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [log, setLog] = useState<{ repo: string; ok: boolean; text: string }[]>([])
  const [running, setRunning] = useState(false)
  const all = list.filter((r) => r.state).map((r) => r.entry.path)
  const toggle = (p: string) => setSel((x) => (x.has(p) ? (x.delete(p), new Set(x)) : new Set(x.add(p))))
  const batch = async (label: string, fn: (path: string) => Promise<unknown>) => {
    const targets = sel.size ? [...sel] : all
    setRunning(true)
    setLog([])
    for (const path of targets) {
      const name = s.repos.find((r) => r.path === path)?.name ?? path
      try {
        const r = await fn(path)
        setLog((l) => [...l, { repo: name, ok: true, text: typeof r === 'string' && r ? r.split('\n').slice(-1)[0] : t('{action} done', { action: label }) }])
      } catch (e: any) {
        setLog((l) => [...l, { repo: name, ok: false, text: e.message }])
      }
    }
    setRunning(false)
    load()
  }
  const authOf = (path: string) => {
    const st = list.find((r) => r.entry.path === path)?.state
    return s.authFor(st?.remotes.find((r) => r.name === 'origin')?.url)
  }
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Multi-repo workspace')}</h1>
        <span className="small muted">{sel.size ? t('{n} selected', { n: sel.size }) : t('All repos')}</span>
        <span className="spacer" />
        <button className="btn secondary sm" disabled={running} onClick={() => batch('Fetch', (p) => s.engine.fetch(p, { auth: authOf(p) }))}>
          <Icon name="fetch" /> Fetch
        </button>
        <button className="btn secondary sm" disabled={running} onClick={() => batch('Pull', (p) => s.engine.pull(p, { auth: authOf(p) }))}>
          <Icon name="pull" /> Pull
        </button>
        <button className="btn primary sm" disabled={running} onClick={() => batch('Push', (p) => s.engine.push(p, { auth: authOf(p) }))}>
          <Icon name="push" /> Push
        </button>
      </div>
      <div className="card">
        <div className="table-head">
          <input type="checkbox" checked={sel.size === all.length && all.length > 0} onChange={(e) => setSel(e.target.checked ? new Set(all) : new Set())} />
          <span style={{ flex: 1 }}>{t('Repository')}</span>
          <span style={{ width: 200 }} className="hide-mobile">{t('Branch')}</span>
          <span style={{ width: 200 }}>{t('Status')}</span>
        </div>
        {loading && !list.length && <Loading />}
        {list.map(({ entry, state, error }) => (
          <div key={entry.path} className="list-row" onClick={() => toggle(entry.path)}>
            <input type="checkbox" checked={sel.has(entry.path)} readOnly />
            <ProviderIcon provider={entry.provider} />
            <b className="ellipsis" style={{ flex: 1 }}>
              {entry.name}
            </b>
            <span className="small muted ellipsis hide-mobile" style={{ width: 200 }}>
              {state?.head ?? '—'}
            </span>
            <span style={{ width: 200 }} className="row small">
              {error && <span className="err-text">{error.slice(0, 40)}</span>}
              {state && state.files.length > 0 && <span className="pill orange">{tn(state.files.length, '{n} change', '{n} changes')}</span>}
              {state && state.ahead > 0 && <span className="pill blue">↑{state.ahead}</span>}
              {state && state.behind > 0 && <span className="pill yellow">↓{state.behind}</span>}
              {state && !state.files.length && !state.ahead && !state.behind && <span className="muted">{t('up to date')}</span>}
            </span>
          </div>
        ))}
      </div>
      {log.length > 0 && (
        <div className="card pad col" style={{ gap: 6 }}>
          <h3>{t('Result')}</h3>
          {log.map((l, i) => (
            <span key={i} className="small row">
              <Icon name={l.ok ? 'check' : 'warning'} style={{ color: l.ok ? 'var(--green)' : 'var(--red)' }} />
              <b>{l.repo}</b> <span className="ellipsis">{l.text}</span>
            </span>
          ))}
        </div>
      )}
    </main>
  )
}

// ---------------- Notificaciones ----------------
export function Notifications() {
  const s = useStore()
  const [list, setList] = useState<Notification[] | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (s.user) api.notifications().then(setList).catch(() => setList([]))
  }, [s.user, reload])
  if (!s.user) return <main className="main"><div className="callout">{t('Sign in to see notifications.')}</div></main>
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Notifications')}</h1>
        <span className="spacer" />
        <button className="btn secondary sm" onClick={() => s.run(t('Marking…'), () => api.readAllNotifications()).then(() => setReload((r) => r + 1))}>
          {t('Mark all as read')}
        </button>
      </div>
      <div className="card">
        {!list && <Loading />}
        {list?.length === 0 && <Empty icon="bell" title={t('No notifications')} />}
        {list?.map((n) => (
          <Link key={n.id} to={n.card ? `/card/${n.card.key}` : '#'} className="list-row" style={{ color: 'inherit', textDecoration: 'none', fontWeight: n.read ? 400 : 700 }} onClick={() => !n.read && api.readNotification(n.id)}>
            {!n.read && <span style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--orange)' }} />}
            <Avatar name={n.actor?.name} size="xs" />
            <span className="ellipsis" style={{ flex: 1 }}>
              {n.kind === 'mentioned' ? t('{name} mentioned you in', { name: n.actor?.name ?? '' }) : t('{name} assigned you', { name: n.actor?.name ?? '' })} <span style={{ color: 'var(--blue)' }}>{n.data?.key}</span> {n.data?.title}
              {n.data?.excerpt && <span className="muted"> — {n.data.excerpt}</span>}
            </span>
            <span className="small muted">{ago(n.created_at)}</span>
          </Link>
        ))}
      </div>
    </main>
  )
}

// ---------------- Más (móvil) ----------------
export function More() {
  const s = useStore()
  const links = [
    ['/repos', 'folder', t('Repositories')],
    ['/branches', 'branch', t('Branches')],
    ['/issues', 'issue', t('Issues')],
    ['/list', 'list', t('List and backlog')],
    ['/timeline', 'gantt', t('Timeline')],
    ['/calendar', 'calendar', t('Calendar')],
    ['/tags', 'tag', t('Tags and releases')],
    ['/recover', 'stash', t('Stashes')],
    ['/files', 'file', t('Files')],
    ['/compare', 'eye', t('Compare')],
    ['/workspace', 'board', t('Multi-repo workspace')],
    ['/notifications', 'bell', t('Notifications')],
    ['/settings/accounts', 'settings', t('Settings')],
  ]
  return (
    <main className="main">
      <h1>{t('More')}</h1>
      <div className="card">
        {links.map(([to, icon, label]) => (
          <NavLink key={to} to={to} className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
            <Icon name={icon} />
            <span style={{ flex: 1 }}>{label}</span>
            <Icon name="right" />
          </NavLink>
        ))}
        <div className="list-row" onClick={() => s.setTheme(s.theme === 'dark' ? 'light' : 'dark')}>
          <Icon name={s.theme === 'dark' ? 'sun' : 'moon'} />
          <span style={{ flex: 1 }}>{s.theme === 'dark' ? t('Light theme') : t('Dark theme')}</span>
        </div>
      </div>
    </main>
  )
}

// ---------------- Stashes y reflog ----------------
export function Recover() {
  const s = useStore()
  const repo = s.current!.path
  const [stashes, setStashes] = useState<Stash[] | null>(null)
  const [reflog, setReflog] = useState<ReflogEntry[]>([])
  useEffect(() => {
    s.engine.stashes(repo).then(setStashes).catch(() => setStashes([]))
    s.engine.reflog?.(repo).then(setReflog).catch(() => undefined)
  }, [repo, s.engine, s.version])
  const files = s.repoState?.files.length ?? 0
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Stashes and recovery')}</h1>
        <span className="spacer" />
        <button
          className="btn primary sm"
          disabled={!files}
          onClick={() => {
            const msg = prompt(t('Stash message'), t('WIP on {branch}', { branch: s.repoState?.head ?? 'HEAD' }))
            if (msg !== null) s.run(t('Saving…'), () => s.engine.stashPush(repo, msg || undefined), t('Stash saved'))
          }}
        >
          {tn(files, 'Stash {n} change', 'Stash {n} changes')}
        </button>
      </div>
      <div className="card">
        <div className="table-head">{t('Stashes')}</div>
        {!stashes && <Loading />}
        {stashes?.length === 0 && <div className="small muted" style={{ padding: 16 }}>{t('No stashes.')}</div>}
        {stashes?.map((st) => (
          <div key={st.ref} className="list-row" style={{ cursor: 'default' }}>
            <Icon name="stash" />
            <span className="mono muted">{st.ref}</span>
            <span className="ellipsis" style={{ flex: 1 }}>
              {st.message}
            </span>
            {st.date > 0 && <span className="small muted">{ago(st.date)}</span>}
            <button className="btn sm secondary" onClick={() => s.run(t('Applying…'), () => s.engine.stashApply(repo, st.index), t('Stash applied'))}>
              {t('Apply')}
            </button>
            <button className="btn sm secondary" onClick={() => s.run(t('Applying…'), () => s.engine.stashApply(repo, st.index, true), t('Stash applied and dropped'))}>
              {t('Pop')}
            </button>
            <button className="icon-btn" onClick={() => confirm(t('Delete {ref}?', { ref: st.ref })) && s.run(t('Deleting…'), () => s.engine.stashDrop(repo, st.index), t('Stash dropped'))}>
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>
      {s.caps.reflog && (
        <div className="card">
          <div className="table-head">{t('Reflog: every position HEAD has been at (to undo)')}</div>
          {reflog.map((r) => (
            <div key={r.ref} className="list-row" style={{ cursor: 'default' }}>
              <span className="mono muted" style={{ width: 80 }}>
                {r.ref}
              </span>
              <span className="mono">{short(r.sha)}</span>
              <span className="ellipsis" style={{ flex: 1 }}>
                {r.message}
              </span>
              <span className="small muted hide-mobile">{ago(r.date)}</span>
              <button className="btn sm ghost" onClick={() => confirm(t('Hard reset to {sha}? Uncommitted changes will be lost.', { sha: short(r.sha) })) && s.run(t('Restoring…'), () => s.engine.reset(repo, r.sha, 'hard'), t('HEAD restored to {sha}', { sha: short(r.sha) }))}>
                {t('Go back here')}
              </button>
              <button className="btn sm ghost" onClick={() => {
                const name = prompt(t('Branch name to recover this point'))
                if (name) s.run(t('Creating…'), () => s.engine.createBranch(repo, name, r.sha, false), t('Branch {branch} created', { branch: name }))
              }}>
                {t('Branch here')}
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  )
}

// ---------------- Tags y releases ----------------
export function Tags() {
  const s = useStore()
  const repo = s.current!.path
  const [tags, setTags] = useState<Tag[] | null>(null)
  const [releases, setReleases] = useState<Release[]>([])
  const [creating, setCreating] = useState(false)
  useEffect(() => {
    s.engine.tags(repo).then(setTags).catch(() => setTags([]))
    s.hosting?.provider.releases(s.hosting.fullName).then(setReleases).catch(() => undefined)
  }, [repo, s.engine, s.version, s.hosting])
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Tags and releases')}</h1>
        <span className="spacer" />
        <button className="btn secondary sm" onClick={() => s.run(t('Pushing tags…'), () => s.engine.push(repo, { tags: true, auth: s.authFor() }), t('Tags pushed'))}>
          <Icon name="push" /> {t('Push tags')}
        </button>
        <button className="btn primary sm" onClick={() => setCreating(true)}>
          <Icon name="plus" /> {t('New version')}
        </button>
      </div>
      {releases.length > 0 && (
        <div className="col" style={{ gap: 12 }}>
          {releases.slice(0, 5).map((r) => (
            <div key={r.tag} className="card pad col">
              <div className="row">
                <h2>{r.name}</h2>
                <span className="pill tag">{r.tag}</span>
                {r.prerelease && <span className="pill yellow">{t('pre-release')}</span>}
                {r.draft && <span className="pill">{t('draft')}</span>}
                <span className="spacer" />
                <span className="small muted">{ago(r.createdAt)}</span>
                {r.url && (
                  <button className="icon-btn" onClick={() => openExternal(r.url)}>
                    <Icon name="external" />
                  </button>
                )}
              </div>
              <Markdown text={r.body} />
            </div>
          ))}
        </div>
      )}
      <div className="card">
        <div className="table-head">{t('Local tags · {n}', { n: tags?.length ?? 0 })}</div>
        {!tags && <Loading />}
        {tags?.map((tag) => (
          <div key={tag.name} className="list-row" style={{ cursor: 'default' }}>
            <Icon name="tag" />
            <b style={{ width: 140 }}>{tag.name}</b>
            <span className="mono muted">{short(tag.sha)}</span>
            <span className="ellipsis" style={{ flex: 1 }}>
              {tag.subject}
            </span>
            <span className="small muted">{ago(tag.date)}</span>
            <button className="btn sm ghost" onClick={() => s.run(t('Checkout…'), () => s.engine.checkout(repo, tag.name), t('HEAD at {tag}', { tag: tag.name }))}>
              {t('Checkout')}
            </button>
            <button className="icon-btn" onClick={() => confirm(t('Delete local tag {tag}?', { tag: tag.name })) && s.run(t('Deleting…'), () => s.engine.deleteTag(repo, tag.name), t('Tag deleted'))}>
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>
      {creating && <NewRelease tags={tags ?? []} onClose={() => setCreating(false)} />}
    </main>
  )
}

function NewRelease({ tags, onClose }: { tags: Tag[]; onClose: () => void }) {
  const s = useStore()
  const repo = s.current!.path
  const last = tags[0]?.name
  const bump = (v?: string) => {
    const m = v?.match(/^(v?)(\d+)\.(\d+)\.(\d+)/)
    return m ? `${m[1]}${m[2]}.${m[3]}.${+m[4] + 1}` : 'v0.1.0'
  }
  const [name, setName] = useState(bump(last))
  const [notes, setNotes] = useState('')
  const [release, setRelease] = useState(!!s.hosting)
  useEffect(() => {
    // changelog desde el último tag
    s.engine
      .log(repo, { ref: last ? `${last}..HEAD` : 'HEAD', maxCount: 200, all: false })
      .then((cs) => {
        const groups: Record<string, string[]> = {}
        for (const c of cs) {
          const m = c.subject.match(/^(\w+)(\([^)]*\))?!?:\s*(.*)/)
          const type = m ? m[1].toLowerCase() : 'otros'
          const label = { feat: t('New'), feature: t('New'), fix: t('Fixes'), hotfix: t('Fixes'), perf: t('Performance'), refactor: t('Internal'), docs: t('Documentation') }[type] ?? t('Other')
          ;(groups[label] ??= []).push(`- ${m ? m[3] : c.subject} (${short(c.sha)})`)
        }
        setNotes(Object.entries(groups).map(([k, v]) => `## ${k}\n${v.join('\n')}`).join('\n\n'))
      })
      .catch(() => undefined)
  }, [repo, last, s.engine])
  const create = async () => {
    const ok = await s.run(
      t('Creating version…'),
      async () => {
        await s.engine.createTag(repo, name, 'HEAD', t('Version {name}', { name }))
        await s.engine.push(repo, { tags: true, auth: s.authFor() })
        if (release && s.hosting) await s.hosting.provider.createRelease(s.hosting.fullName, { tag: name, name, body: notes, target: s.repoState?.headSha ?? undefined })
        return true
      },
      t('Version {name} published', { name }),
    )
    if (ok) onClose()
  }
  return (
    <Modal
      title={t('New version')}
      wide
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={create} disabled={!name.trim()}>
          {release ? t('Create tag and release') : t('Create tag')}
        </button>
      }
    >
      <div className="field">
        <label>{last ? t('Tag (from HEAD, previous {tag})', { tag: last }) : t('Tag (from HEAD)')}</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label>{t('Notes (changelog generated from the commits)')}</label>
        <textarea className="textarea" rows={12} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {s.hosting && (
        <label className="check">
          <input type="checkbox" checked={release} onChange={(e) => setRelease(e.target.checked)} /> {t('Create release on {provider}', { provider: s.hosting.provider.label })}
        </label>
      )}
    </Modal>
  )
}

// ---------------- Archivos, historial, blame y editor ----------------
export function Files() {
  const s = useStore()
  const repo = s.current!.path
  const [files, setFiles] = useState<string[] | null>(null)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [mode, setMode] = useState<'view' | 'blame' | 'history' | 'edit'>('view')
  const [content, setContent] = useState('')
  const [draft, setDraft] = useState('')
  const [blame, setBlame] = useState<BlameLine[] | null>(null)
  const [history, setHistory] = useState<Commit[] | null>(null)
  const [diffSha, setDiffSha] = useState<string | null>(null)
  const [diff, setDiff] = useState('')

  useEffect(() => {
    s.engine.listFiles(repo).then(setFiles).catch(() => setFiles([]))
  }, [repo, s.engine, s.version])
  useEffect(() => {
    if (!sel) return
    setBlame(null)
    setHistory(null)
    s.engine.readFile(repo, sel).then((c) => (setContent(c), setDraft(c))).catch((e) => setContent(String(e.message)))
  }, [sel, repo, s.engine])
  useEffect(() => {
    if (!sel) return
    if (mode === 'blame' && !blame && s.engine.blame) s.engine.blame(repo, sel).then(setBlame).catch(() => setBlame([]))
    if (mode === 'history' && !history) s.engine.fileLog(repo, sel).then(setHistory).catch(() => setHistory([]))
  }, [mode, sel, blame, history, repo, s.engine])
  useEffect(() => {
    if (diffSha && sel) s.engine.diffFile(repo, { path: sel, sha: diffSha }).then(setDiff)
  }, [diffSha, sel, repo, s.engine])

  const shown = useMemo(() => (files ?? []).filter((f) => f.toLowerCase().includes(q.toLowerCase())).slice(0, 500), [files, q])
  const blameColors = useMemo(() => {
    const map = new Map<string, string>()
    const palette = ['var(--blue-10)', 'var(--orange-10)', 'var(--green-10)', 'var(--yellow-10)', 'var(--surface-2)']
    blame?.forEach((b) => !map.has(b.sha) && map.set(b.sha, palette[map.size % palette.length]))
    return map
  }, [blame])

  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Files')}</h1>
        <span className="small muted">{tn(files?.length ?? 0, '{n} file', '{n} files')}</span>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'stretch', gap: 12, minHeight: 0, flex: 1 }}>
        <div className="card" style={{ width: 320, flexShrink: 0, display: 'flex', flexDirection: 'column', maxHeight: '78vh' }}>
          <div style={{ padding: 8 }}>
            <input className="input" placeholder={t('Search file')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div style={{ overflowY: 'auto', padding: '0 8px 8px' }}>
            {!files && <Loading />}
            {shown.map((f) => (
              <div key={f} className={`file-row ${sel === f ? 'sel' : ''}`} onClick={() => (setSel(f), setMode('view'))} title={f}>
                <Icon name="file" />
                <span className="ellipsis">
                  <span className="muted">{f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : ''}</span>
                  {f.split('/').pop()}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="card" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', maxHeight: '78vh' }}>
          {!sel ? (
            <Empty icon="file" title={t('Choose a file')} />
          ) : (
            <>
              <div className="row" style={{ padding: '8px 12px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
                <b className="ellipsis" style={{ flex: 1 }}>
                  {sel}
                </b>
                <nav className="tabs">
                  <button className={mode === 'view' ? 'active' : ''} onClick={() => setMode('view')}>
                    {t('View')}
                  </button>
                  {s.caps.blame && (
                    <button className={mode === 'blame' ? 'active' : ''} onClick={() => setMode('blame')}>
                      {t('Blame')}
                    </button>
                  )}
                  <button className={mode === 'history' ? 'active' : ''} onClick={() => setMode('history')}>
                    {t('History')}
                  </button>
                  <button className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')}>
                    {t('Edit')}
                  </button>
                </nav>
              </div>
              <div style={{ overflow: 'auto', flex: 1 }}>
                {mode === 'view' && (
                  <pre className="mono" style={{ margin: 0, padding: 12, fontSize: 12, lineHeight: '20px' }}>
                    {content.split('\n').map((l, i) => (
                      <div key={i}>
                        <span style={{ display: 'inline-block', width: 44, color: 'var(--text-4)', userSelect: 'none', textAlign: 'right', marginRight: 12 }}>{i + 1}</span>
                        {l}
                      </div>
                    ))}
                  </pre>
                )}
                {mode === 'blame' &&
                  (!blame ? (
                    <Loading />
                  ) : (
                    <table className="mono" style={{ fontSize: 12, borderCollapse: 'collapse', width: '100%' }}>
                      <tbody>
                        {blame.map((b, i) => {
                          const first = i === 0 || blame[i - 1].sha !== b.sha
                          return (
                            <tr key={i} style={{ background: blameColors.get(b.sha) }}>
                              <td style={{ width: 260, padding: '0 8px', whiteSpace: 'nowrap', overflow: 'hidden', fontFamily: 'Roboto', borderTop: first ? '1px solid var(--line)' : undefined }} title={b.summary}>
                                {first ? (
                                  <span className="small">
                                    <b>{b.author}</b> · {ago(b.date)} · <span className="muted">{b.summary.slice(0, 30)}</span>
                                  </span>
                                ) : null}
                              </td>
                              <td style={{ width: 40, color: 'var(--text-4)', textAlign: 'right', padding: '0 8px' }}>{b.line}</td>
                              <td style={{ whiteSpace: 'pre', padding: '0 8px' }}>{b.content}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  ))}
                {mode === 'history' &&
                  (!history ? (
                    <Loading />
                  ) : (
                    history.map((c) => (
                      <div key={c.sha} className="list-row" onClick={() => setDiffSha(c.sha)}>
                        <span className="mono muted">{short(c.sha)}</span>
                        <CommitSubject subject={c.subject} />
                        <span className="small muted">{c.author}</span>
                        <span className="small muted">{ago(c.date)}</span>
                      </div>
                    ))
                  ))}
                {mode === 'edit' && (
                  <div className="col" style={{ padding: 12, height: '100%' }}>
                    <textarea className="textarea mono" style={{ flex: 1, minHeight: 400, fontSize: 12 }} value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} />
                    <div className="row">
                      <button className="btn primary sm" disabled={draft === content} onClick={async () => {
                        if (await s.run(t('Saving…'), async () => (await s.engine.writeFile(repo, sel, draft), true), t('File saved'))) setContent(draft)
                      }}>
                        {t('Save')}
                      </button>
                      <button className="btn ghost sm" onClick={() => setDraft(content)}>
                        {t('Discard edits')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {diffSha && (
        <Modal title={`${sel} · ${short(diffSha)}`} wide onClose={() => setDiffSha(null)}>
          <DiffView diff={diff} path={sel ?? undefined} />
        </Modal>
      )}
    </main>
  )
}

// ---------------- Comparar ----------------
export function Compare() {
  const s = useStore()
  const repo = s.current!.path
  const [refs, setRefs] = useState<string[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [files, setFiles] = useState<CommitFile[] | null>(null)
  const [commits, setCommits] = useState<Commit[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [diff, setDiff] = useState('')
  useEffect(() => {
    Promise.all([s.engine.branches(repo), s.engine.tags(repo)]).then(([bs, ts]) => {
      const names = [...bs.map((b) => b.name), ...ts.map((tg) => tg.name)]
      setRefs(names)
      setFrom(names.includes('origin/main') ? 'origin/main' : names.includes('main') ? 'main' : names[0] ?? '')
      setTo(s.repoState?.head ?? 'HEAD')
    })
  }, [repo, s.engine]) // eslint-disable-line
  const run = () => {
    if (!from || !to) return
    setFiles(null)
    setSel(null)
    s.engine.diffRefs(repo, from, to).then(setFiles).catch((e) => (s.toast(e.message, 'error'), setFiles([])))
    s.engine.log(repo, { ref: `${from}..${to}`, all: false, maxCount: 200 }).then(setCommits).catch(() => setCommits([]))
  }
  useEffect(() => {
    if (sel) s.engine.diffFile(repo, { path: sel, from, to }).then(setDiff)
  }, [sel]) // eslint-disable-line
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Compare')}</h1>
        <input className="input" style={{ width: 200, height: 32 }} list="cmp-refs" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Icon name="right" />
        <input className="input" style={{ width: 200, height: 32 }} list="cmp-refs" value={to} onChange={(e) => setTo(e.target.value)} />
        <datalist id="cmp-refs">
          {refs.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        <button className="btn primary sm" onClick={run}>
          {t('Compare')}
        </button>
      </div>
      {files && (
        <div className="row split-mobile-stack" style={{ alignItems: 'stretch', gap: 12 }}>
          <div className="card" style={{ width: 340, flexShrink: 0, padding: 8, maxHeight: '72vh', overflowY: 'auto' }}>
            <h3 style={{ padding: 8 }}>
              {tn(commits.length, '{n} commit', '{n} commits')} · {tn(files.length, '{n} file', '{n} files')}
            </h3>
            {files.map((f) => (
              <div key={f.path} className={`file-row ${sel === f.path ? 'sel' : ''}`} onClick={() => setSel(f.path)}>
                <FileStat code={f.status} />
                <span className="ellipsis" style={{ flex: 1 }}>
                  {f.path}
                </span>
                <span className="small">
                  <b style={{ color: 'var(--green)' }}>+{f.additions}</b> <b style={{ color: 'var(--red)' }}>−{f.deletions}</b>
                </span>
              </div>
            ))}
          </div>
          <div className="card" style={{ flex: 1, minWidth: 0, overflow: 'auto', maxHeight: '72vh' }}>
            {sel ? <DiffView diff={diff} /> : (
              <div className="col" style={{ padding: 12, gap: 4 }}>
                {commits.map((c) => (
                  <span key={c.sha} className="small row">
                    <span className="mono muted">{short(c.sha)}</span> <CommitSubject subject={c.subject} />
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

// ---------------- Terminal ----------------
export function Terminal() {
  const s = useStore()
  const repo = s.current!.path
  const [cmd, setCmd] = useState('')
  const [out, setOut] = useState<string[]>([`# ${repo}`])
  const [hist, setHist] = useState<string[]>([])
  const [hi, setHi] = useState(-1)
  const [running, setRunning] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollTo(0, ref.current.scrollHeight)
  }, [out])
  const exec = async () => {
    if (!cmd.trim() || !s.engine.exec) return
    const c = cmd
    setCmd('')
    setHist((h) => [c, ...h])
    setHi(-1)
    setOut((o) => [...o, `$ ${c}`])
    setRunning(true)
    const r = await s.engine.exec(repo, c).catch((e) => ({ code: 1, stdout: '', stderr: e.message }))
    setOut((o) => [...o, (r.stdout + r.stderr).replace(/\n$/, '') || (r.code ? t('(exit {code})', { code: r.code }) : '')])
    setRunning(false)
    s.bump()
  }
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Terminal')}</h1>
        <span className="small muted">{t('in {repo} · non-interactive commands, max. 2 min', { repo: s.current!.name })}</span>
      </div>
      <div ref={ref} className="terminal" style={{ flex: 1 }}>
        {out.join('\n')}
        {running && '\n…'}
      </div>
      <div className="row">
        <span className="mono">$</span>
        <input
          className="input mono"
          autoFocus
          value={cmd}
          placeholder="git log --oneline -5"
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') exec()
            if (e.key === 'ArrowUp' && hist.length) {
              const n = Math.min(hi + 1, hist.length - 1)
              setHi(n)
              setCmd(hist[n])
            }
            if (e.key === 'ArrowDown') {
              const n = hi - 1
              setHi(n)
              setCmd(n >= 0 ? hist[n] : '')
            }
          }}
        />
      </div>
    </main>
  )
}

// ---------------- Rebase interactivo ----------------
export function RebaseInteractive() {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current!.path
  const [base, setBase] = useState('')
  const [steps, setSteps] = useState<RebaseStep[]>([])
  const [drag, setDrag] = useState<number | null>(null)
  useEffect(() => {
    s.engine.branches(repo).then((bs) => setBase(bs.find((b) => b.name === 'origin/main')?.name ?? bs.find((b) => b.name === 'main')?.name ?? 'HEAD~5'))
  }, [repo, s.engine])
  const load = () =>
    s.engine
      .log(repo, { ref: `${base}..HEAD`, all: false, maxCount: 100 })
      .then((cs) => setSteps(cs.reverse().filter((c) => c.parents.length < 2).map((c) => ({ action: 'pick', sha: c.sha, subject: c.subject }))))
      .catch((e) => s.toast(e.message, 'error'))
  useEffect(() => {
    if (base) load()
  }, [base]) // eslint-disable-line
  const set = (i: number, patch: Partial<RebaseStep>) => setSteps((st) => st.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const ACTIONS: RebaseAction[] = ['pick', 'reword', 'squash', 'fixup', 'drop']
  const start = async () => {
    if (steps[0] && (steps[0].action === 'squash' || steps[0].action === 'fixup')) return s.toast(t('The first commit cannot be squash or fixup'), 'error')
    const ok = await s.run(t('Rebase…'), () => s.engine.rebaseInteractive!(repo, base, steps), t('Interactive rebase done'))
    if (ok !== undefined) nav('/history')
  }
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Interactive rebase')}</h1>
        <span className="small muted">{t('{branch} onto', { branch: s.repoState?.head ?? '' })}</span>
        <input className="input" style={{ width: 200, height: 32 }} value={base} onChange={(e) => setBase(e.target.value)} onBlur={load} />
        <span className="spacer" />
        <button className="btn primary sm" disabled={!steps.length} onClick={start}>
          {t('Start rebase')}
        </button>
      </div>
      <div className="callout info small">{t('Drag to reorder (the top one is the oldest). squash/fixup are combined with the previous commit.')}</div>
      <div className="card">
        {!steps.length && <Empty icon="rebase" title={t('No commits between {base} and HEAD', { base })} />}
        {steps.map((st, i) => (
          <div
            key={st.sha}
            className="list-row"
            draggable
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (drag === null || drag === i) return
              setSteps((arr) => {
                const next = [...arr]
                const [m] = next.splice(drag, 1)
                next.splice(i, 0, m)
                return next
              })
              setDrag(null)
            }}
            style={{ opacity: st.action === 'drop' ? 0.45 : 1, cursor: 'grab' }}
          >
            <Icon name="menu" />
            <select className="select" style={{ width: 110, height: 30 }} value={st.action} onChange={(e) => set(i, { action: e.target.value as RebaseAction })}>
              {ACTIONS.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <span className="mono muted">{short(st.sha)}</span>
            {st.action === 'reword' || st.action === 'squash' ? (
              <input className="input" style={{ flex: 1, height: 30 }} value={st.message ?? st.subject} onChange={(e) => set(i, { message: e.target.value })} />
            ) : (
              <span className="ellipsis" style={{ flex: 1, textDecoration: st.action === 'drop' ? 'line-through' : undefined }}>
                {st.subject}
              </span>
            )}
          </div>
        ))}
      </div>
    </main>
  )
}

// ---------------- Conflictos ----------------
export function Conflicts() {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current!.path
  const conflicted = s.repoState?.files.filter((f) => f.conflicted) ?? []
  const [sel, setSel] = useState<string | null>(conflicted[0]?.path ?? null)
  const [v, setV] = useState<ConflictVersions | null>(null)
  const [merged, setMerged] = useState('')
  useEffect(() => {
    if (!sel && conflicted[0]) setSel(conflicted[0].path)
  }, [conflicted.length]) // eslint-disable-line
  useEffect(() => {
    if (!sel) return
    s.engine.conflictVersions(repo, sel).then((x) => (setV(x), setMerged(x.merged)))
  }, [sel, repo, s.engine])
  const resolve = async (content: string) => {
    if (!sel) return
    if (content.includes('<<<<<<<') && !confirm(t('There are still conflict markers. Mark as resolved anyway?'))) return
    await s.run(t('Resolving…'), () => s.engine.resolveConflict(repo, sel, content), t('{file} resolved', { file: sel }))
    setSel(null)
    setV(null)
  }
  if (!conflicted.length)
    return (
      <main className="main">
        <div className="card">
          <Empty icon="check" title={t('No conflicts')}>
            {s.repoState?.operation && (
              <button className="btn primary" onClick={() => s.run(t('Continuing…'), () => s.engine.continueOperation(repo), t('Done')).then(() => nav('/history'))}>
                {t('Continue {operation}', { operation: s.repoState.operation })}
              </button>
            )}
          </Empty>
        </div>
      </main>
    )
  // resolver bloque a bloque con «ours/theirs» sobre el archivo con marcadores
  const takeAll = (side: 'ours' | 'theirs') =>
    setMerged((m) =>
      m.replace(/<<<<<<< [^\n]*\n([\s\S]*?)(?:\|\|\|\|\|\|\| [^\n]*\n[\s\S]*?)?=======\n([\s\S]*?)>>>>>>> [^\n]*\n?/g, (_all, ours, theirs) => (side === 'ours' ? ours : theirs)),
    )
  return (
    <main className="main">
      <div className="toolbar">
        <h1>{t('Resolve conflicts')}</h1>
        <span className="small muted">{tn(conflicted.length, '{n} file', '{n} files')}</span>
        <span className="spacer" />
        <button className="btn danger sm" onClick={() => s.run(t('Aborting…'), () => s.engine.abortOperation(repo), t('Operation aborted')).then(() => nav('/history'))}>
          {t('Abort {operation}', { operation: s.repoState?.operation ?? '' })}
        </button>
      </div>
      <div className="row split-mobile-stack" style={{ alignItems: 'stretch', gap: 12 }}>
        <div className="card" style={{ width: 260, flexShrink: 0, padding: 8 }}>
          {conflicted.map((f) => (
            <div key={f.path} className={`file-row ${sel === f.path ? 'sel' : ''}`} onClick={() => setSel(f.path)}>
              <FileStat code="U" />
              <span className="ellipsis">{f.path}</span>
            </div>
          ))}
        </div>
        {v && sel && (
          <div className="col" style={{ flex: 1, minWidth: 0, gap: 12 }}>
            <div className="grid2">
              <div className="card pad col">
                <div className="row">
                  <h3>{t('Our version (HEAD)')}</h3>
                  <span className="spacer" />
                  <button className="btn sm secondary" onClick={() => v.ours !== null && resolve(v.ours)}>
                    {t('Use this')}
                  </button>
                </div>
                <pre className="mono" style={{ margin: 0, maxHeight: 220, overflow: 'auto', fontSize: 11 }}>{v.ours ?? t('(deleted)')}</pre>
              </div>
              <div className="card pad col">
                <div className="row">
                  <h3>{t('Incoming version')}</h3>
                  <span className="spacer" />
                  <button className="btn sm secondary" onClick={() => v.theirs !== null && resolve(v.theirs)}>
                    {t('Use this')}
                  </button>
                </div>
                <pre className="mono" style={{ margin: 0, maxHeight: 220, overflow: 'auto', fontSize: 11 }}>{v.theirs ?? t('(deleted)')}</pre>
              </div>
            </div>
            <div className="card pad col">
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <h3>{t('Result (edit and mark as resolved)')}</h3>
                <span className="spacer" />
                <button className="btn sm ghost" onClick={() => takeAll('ours')}>
                  {t('All hunks: ours')}
                </button>
                <button className="btn sm ghost" onClick={() => takeAll('theirs')}>
                  {t('All hunks: incoming')}
                </button>
              </div>
              <textarea className="textarea mono" style={{ minHeight: 320, fontSize: 12 }} value={merged} onChange={(e) => setMerged(e.target.value)} spellCheck={false} />
              <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => resolve(merged)}>
                {t('Mark as resolved')}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
