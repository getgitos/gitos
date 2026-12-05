import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { BlameLine, Commit, FileChange } from '../lib/git'
import { findCardKeys } from '../lib/cards'
import { scanDiff, type SecretHit } from '../lib/secrets-scan'
import { Icon } from '../ui/Icon'
import { CodeView, DiffView, type DiffLayout, type HunkAction } from '../ui/DiffView'
import { highlight, langFor } from '../ui/highlight'
import { Empty, FileStat } from '../ui/misc'
import { load, save } from '../lib/prefs'
import { ago } from '../ui/format'
import { OperationBanner } from './History'
import { t, tn } from '../lib/i18n'

interface Sel {
  path: string
  staged: boolean
}
type Mode = 'diff' | 'file' | 'blame' | 'history'
type DiffMode = 'hunks' | 'inline' | 'split'

function splitPath(p: string) {
  const i = p.lastIndexOf('/')
  return { dir: i === -1 ? '' : p.slice(0, i + 1), name: p.slice(i + 1) }
}

// Cambios sin commit. Va embebido en History: sin archivo elegido, el centro muestra el historial
// (children) y a la derecha la lista de archivos con el commit; al elegir un archivo su diff tapa el historial.
export function Changes({ embedded = false, onExit, children }: { embedded?: boolean; onExit?: () => void; children?: ReactNode } = {}) {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current!.path
  const st = s.repoState
  const files = st?.files ?? []
  const unstaged = files.filter((f) => f.worktree !== ' ' || f.conflicted)
  const staged = files.filter((f) => f.index !== ' ' && !f.conflicted)
  const [sel, setSel] = useState<Sel | null>(null)
  const [summary, setSummary] = useState(() => load(`draft.${repo}.summary`, ''))
  const [desc, setDesc] = useState(() => load(`draft.${repo}.desc`, ''))
  const [amend, setAmend] = useState(false)
  const [hits, setHits] = useState<SecretHit[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const [view, setView] = useState<'path' | 'tree'>(() => load('wip.view', 'path'))
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const branchKey = findCardKeys(st?.head)[0]

  useEffect(() => save(`draft.${repo}.summary`, summary), [summary, repo])
  useEffect(() => save(`draft.${repo}.desc`, desc), [desc, repo])
  useEffect(() => save('wip.view', view), [view])

  const inList = (p: Sel | null) => !!p && files.some((f) => f.path === p.path && (p.staged ? f.index !== ' ' && !f.conflicted : f.worktree !== ' ' || f.conflicted))

  // si el archivo elegido se movió de lista (lo agregaste entero), seguirlo; si no, el primero
  useEffect(() => {
    if (inList(sel)) return
    if (sel && inList({ path: sel.path, staged: !sel.staged })) return setSel({ path: sel.path, staged: !sel.staged })
    if (embedded) return setSel(null)
    const first = unstaged[0] ? { path: unstaged[0].path, staged: false } : staged[0] ? { path: staged[0].path, staged: true } : null
    if (!sel || window.innerWidth > 860) setSel(first)
    else setSel(null)
  }, [st]) // eslint-disable-line

  useEffect(() => setHits(null), [staged.length, s.version])

  const stage = (paths: string[]) => s.run(t('Staging…'), () => s.engine.stage(repo, paths))
  const unstage = (paths: string[]) => s.run(t('Unstaging…'), () => s.engine.unstage(repo, paths))
  const discard = (paths: string[]) => {
    if (!paths.length) return
    if (!confirm(paths.length === 1 ? t("Discard changes to {file}? This can't be undone.", { file: paths[0] }) : t("Discard changes to {n} files? This can't be undone.", { n: paths.length }))) return
    s.run(t('Discarding…'), () => s.engine.discard(repo, paths), t('Changes discarded'))
  }

  const scan = async (): Promise<SecretHit[]> => {
    setScanning(true)
    const out: SecretHit[] = []
    for (const f of staged) {
      if (f.index === 'D') continue
      const d = await s.engine.diffFile(repo, { path: f.path, staged: true }).catch(() => '')
      out.push(...scanDiff(f.path, d))
    }
    setScanning(false)
    setHits(out)
    return out
  }

  const message = (summary.trim() + (desc.trim() ? `\n\n${desc.trim()}` : '')).trim()
  const canCommit = (staged.length > 0 || amend) && summary.trim().length > 0

  const doCommit = async (andPush: boolean, ignoreSecrets = false) => {
    if (!canCommit) return
    const found = hits ?? (await scan())
    if (found.length && !ignoreSecrets) return
    const sha = await s.run(amend ? t('Amending commit…') : t('Commit…'), () => s.engine.commit(repo, message, { amend }), amend ? t('Commit amended') : t('Commit created'))
    if (!sha) return
    setSummary('')
    setDesc('')
    setAmend(false)
    setHits(null)
    if (andPush) {
      const ok = await s.run(t('Push…'), () => s.engine.push(repo, { auth: s.authFor(), force: amend && (st?.ahead ?? 0) === 0 }), t('Push done'))
      if (ok !== undefined && st?.head) s.reportGitEvent({ type: 'commit_pushed', branch: st.head, sha, provider: s.current?.provider })
    }
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        doCommit(e.shiftKey)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const onAmend = async (v: boolean) => {
    setAmend(v)
    if (v && !summary) {
      const [last] = await s.engine.log(repo, { maxCount: 1, all: false })
      if (last) {
        setSummary(last.subject)
        setDesc(last.body)
      }
    }
  }

  const row = (f: FileChange, isStaged: boolean, depth = 0) => {
    const code = isStaged ? f.index : f.conflicted ? 'U' : f.worktree
    const { dir, name } = splitPath(f.path)
    const on = sel?.path === f.path && sel.staged === isStaged
    return (
      <div
        key={(isStaged ? 's:' : 'u:') + f.path}
        className={`file-row ${on ? 'sel' : ''}`}
        style={depth ? { paddingLeft: 10 + depth * 14 } : undefined}
        onClick={() => setSel({ path: f.path, staged: isStaged })}
        onDoubleClick={() => (f.conflicted ? nav('/conflicts') : isStaged ? unstage([f.path]) : stage([f.path]))}
      >
        <FileStat code={code} />
        <span className="ellipsis" style={{ flex: 1 }} title={f.path}>
          {view === 'path' && <span className="muted">{dir}</span>}
          {name}
        </span>
        {f.conflicted ? (
          <button className="wip-btn del" onClick={(e) => (e.stopPropagation(), nav('/conflicts'))}>
            {t('Resolve')}
          </button>
        ) : (
          <span className="row-acts">
            {!isStaged && (
              <button className="icon-btn" title={t('Discard changes')} onClick={(e) => (e.stopPropagation(), discard([f.path]))}>
                <Icon name="trash" />
              </button>
            )}
            <button className={`wip-btn ${isStaged ? 'del' : 'add solid'}`} onClick={(e) => (e.stopPropagation(), isStaged ? unstage([f.path]) : stage([f.path]))}>
              {isStaged ? t('Unstage') : t('Stage')}
            </button>
          </span>
        )}
      </div>
    )
  }

  const tree = (list: FileChange[], isStaged: boolean) => {
    type Node = { dirs: Map<string, Node>; files: FileChange[] }
    const root: Node = { dirs: new Map(), files: [] }
    for (const f of list) {
      const parts = f.path.split('/')
      let n = root
      for (const p of parts.slice(0, -1)) {
        if (!n.dirs.has(p)) n.dirs.set(p, { dirs: new Map(), files: [] })
        n = n.dirs.get(p)!
      }
      n.files.push(f)
    }
    const out: ReactElement[] = []
    const walk = (n: Node, prefix: string, depth: number) => {
      for (const [name, child] of [...n.dirs].sort(([a], [b]) => a.localeCompare(b))) {
        // carpetas con un solo hijo se juntan: src/app/(tabs)
        let label = name
        let c = child
        while (c.files.length === 0 && c.dirs.size === 1) {
          const [k, v] = [...c.dirs][0]
          label += '/' + k
          c = v
        }
        const key = `${isStaged ? 's' : 'u'}:${prefix}${label}`
        out.push(
          <div key={key} className="folder-row" style={{ paddingLeft: 10 + depth * 14 }} onClick={() => setClosed((x) => ({ ...x, [key]: !x[key] }))}>
            <Icon name="chevron" size={12} style={{ transform: closed[key] ? 'rotate(-90deg)' : undefined }} />
            <Icon name="folder" size={14} />
            <span className="ellipsis">{label}</span>
          </div>,
        )
        if (!closed[key]) walk(c, `${prefix}${label}/`, depth + 1)
      }
      for (const f of n.files) out.push(row(f, isStaged, depth))
    }
    walk(root, '', 0)
    return out
  }

  const section = (id: string, title: string, list: FileChange[], isStaged: boolean, action: ReactElement | null, empty?: string) => (
    <div>
      <div className={`wip-sec-head ${closed[id] ? 'closed' : ''}`} onClick={() => setClosed((x) => ({ ...x, [id]: !x[id] }))}>
        <Icon name="chevron" size={12} className="chev" />
        <span>
          {title} ({list.length})
        </span>
        <span className="spacer" />
        <span onClick={(e) => e.stopPropagation()}>{action}</span>
      </div>
      {!closed[id] && (list.length ? (view === 'tree' ? tree(list, isStaged) : list.map((f) => row(f, isStaged))) : empty && <div className="small muted" style={{ padding: '4px 12px 8px' }}>{empty}</div>)}
    </div>
  )

  // Embebido: sin cambios (p. ej. tras el commit) se vuelve al historial normal.
  const nothing = !files.length && !amend
  useEffect(() => {
    if (embedded && nothing && st) onExit?.()
  }, [embedded, nothing, st]) // eslint-disable-line
  if (nothing && embedded) return <main className="main">{children}</main>
  if (nothing)
    return (
      <main className="main">
        {st?.operation && <OperationBanner />}
        <div className="card">
          <Empty icon="check" title={t('Everything committed')}>
            <p>
              {st?.head ? t('No changes on {branch}.', { branch: st.head }) : t('No changes in the repository.')} {st && st.ahead > 0 ? tn(st.ahead, 'You have {n} unpushed commit.', 'You have {n} unpushed commits.') : ''}
            </p>
            <div className="row">
              {st && st.ahead > 0 && (
                <button className="btn primary" onClick={() => s.run(t('Push…'), () => s.engine.push(repo, { auth: s.authFor() }), t('Push done'))}>
                  {t('Push')}
                </button>
              )}
              <button className="btn secondary" onClick={() => onAmend(true)}>
                {t('Amend last commit')}
              </button>
            </div>
          </Empty>
        </div>
      </main>
    )

  const discardable = unstaged.filter((f) => !f.conflicted).map((f) => f.path)

  return (
    <main className="main flush" style={{ flexDirection: 'row', gap: 0 }}>
      <div className="wip">
        <section className="wip-file">
          {sel ? (
            <FilePane
              key={sel.path}
              sel={sel}
              setSel={setSel}
              hasOther={inList({ path: sel.path, staged: !sel.staged })}
              conflicted={!!files.find((f) => f.path === sel.path)?.conflicted}
              onStageToggle={() => (sel.staged ? unstage([sel.path]) : stage([sel.path]))}
              embedded={embedded}
            />
          ) : embedded ? (
            <div className="wip-body" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {children}
            </div>
          ) : (
            <Empty icon="file" title={t('Choose a file')}>
              <p className="muted small">{t('Double-click a file to stage or unstage it.')}</p>
            </Empty>
          )}
        </section>

        <section className="wip-side">
          <div className="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)', gap: 8 }}>
            <button className="icon-btn" title={t('Discard all unstaged changes')} disabled={!discardable.length} onClick={() => discard(discardable)}>
              <Icon name="trash" />
            </button>
            <span className="spacer" />
            <span>
              {tn(files.length, '{n} change on', '{n} changes on')} <span className="pill">{st?.head ?? 'HEAD'}</span>
            </span>
            <span className="spacer" />
            <div className="seg">
              <button className={view === 'path' ? 'on' : ''} onClick={() => setView('path')} title={t('Path')}>
                <Icon name="list" size={13} /> {t('Path')}
              </button>
              <button className={view === 'tree' ? 'on' : ''} onClick={() => setView('tree')}>
                <Icon name="folder" size={13} /> {t('Tree')}
              </button>
            </div>
            {embedded && (
              <button className="icon-btn" title={t('Close')} onClick={onExit}>
                <Icon name="x" />
              </button>
            )}
          </div>
          {st?.operation && (
            <div style={{ padding: 10 }}>
              <OperationBanner />
            </div>
          )}
          <div className="wip-lists">
            {section(
              'u',
              t('Unstaged'),
              unstaged,
              false,
              discardable.length ? (
                <button className="wip-btn add" onClick={() => stage(discardable)}>
                  {t('Stage all')}
                </button>
              ) : null,
            )}
            <div style={{ height: 12 }} />
            {section(
              's',
              t('Staged'),
              staged,
              true,
              staged.length ? (
                <button className="wip-btn del" onClick={() => unstage(staged.map((f) => f.path))}>
                  {t('Unstage all')}
                </button>
              ) : null,
              t('Stage files, hunks or individual lines.'),
            )}
          </div>

          <div className="wip-commit">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="commit" />
              <b>{t('Commit')}</b>
              <span className="spacer" />
              <label className="check small">
                <input type="checkbox" checked={amend} onChange={(e) => onAmend(e.target.checked)} /> {t('Amend last commit')}
              </label>
            </div>
            {branchKey && !summary.includes(branchKey) && (
              <button className="btn sm secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setSummary((v) => `${branchKey}: ${v}`.trim())}>
                {t('Add {key} to the message', { key: branchKey })}
              </button>
            )}
            <div className="wip-msg">
              <div className="row" style={{ gap: 0 }}>
                <input value={summary} maxLength={200} onChange={(e) => setSummary(e.target.value)} placeholder={t('Commit summary')} />
                <span className="count" style={{ color: summary.length > 72 ? 'var(--orange-4)' : undefined }}>
                  {72 - summary.length}
                </span>
              </div>
              <textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={t('Description')} style={{ borderTop: '1px solid var(--line)' }} />
            </div>

            {hits && hits.length > 0 && (
              <div className="callout err">
                <b className="row">
                  <Icon name="shield" /> {tn(hits.length, '{n} possible secret in the commit', '{n} possible secrets in the commit')}
                </b>
                {hits.slice(0, 6).map((h, i) => (
                  <div key={i} className="small">
                    <b>{h.kind}</b> · {h.file}:{h.line}
                    <div className="mono ellipsis" style={{ color: 'var(--text-2)' }}>{h.excerpt}</div>
                  </div>
                ))}
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <button className="btn sm secondary" onClick={() => setSel(hits[0] ? { path: hits[0].file, staged: true } : null)}>
                    {t('View file')}
                  </button>
                  <button className="btn sm danger" onClick={() => doCommit(false, true)}>
                    {t('Commit anyway')}
                  </button>
                </div>
              </div>
            )}
            {hits && hits.length === 0 && (
              <span className="small" style={{ color: 'var(--green)' }}>
                <Icon name="shield" /> {t('No secrets detected')}
              </span>
            )}

            <button className="wip-commit-btn" disabled={!canCommit || scanning} onClick={() => doCommit(false)} title="⌘↵">
              <Icon name="commit" />{' '}
              {amend ? t('Amend commit') : staged.length ? tn(staged.length, 'Commit {n} file', 'Commit {n} files') : t('Stage files to commit')}
            </button>
            <button className="btn ghost sm" disabled={!canCommit || scanning} onClick={() => doCommit(true)} title="⇧⌘↵">
              {amend ? t('Amend and push --force-with-lease') : t('Commit and push')}
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}

function FilePane({ sel, setSel, hasOther, conflicted, onStageToggle, embedded }: { sel: Sel; setSel: (s: Sel | null) => void; hasOther: boolean; conflicted: boolean; onStageToggle: () => void; embedded?: boolean }) {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current!.path
  const [mode, setMode] = useState<Mode>('diff')
  const [diffMode, setDiffMode] = useState<DiffMode>(() => load('wip.diffMode', 'hunks'))
  const [wrap, setWrap] = useState(() => load('wip.wrap', false))
  const [diff, setDiff] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [blame, setBlame] = useState<BlameLine[] | null>(null)
  const [hist, setHist] = useState<Commit[] | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const { dir, name } = splitPath(sel.path)
  const cli = s.caps.engine === 'cli'

  useEffect(() => save('wip.diffMode', diffMode), [diffMode])
  useEffect(() => save('wip.wrap', wrap), [wrap])

  useEffect(() => {
    if (mode !== 'diff') return
    let alive = true
    s.engine
      .diffFile(repo, { path: sel.path, staged: sel.staged, context: diffMode === 'inline' ? 100000 : undefined })
      .then((d) => alive && setDiff(d))
      .catch((e) => alive && setDiff(e.message))
    return () => {
      alive = false
    }
  }, [sel, repo, s.engine, s.version, mode, diffMode])

  useEffect(() => {
    if (mode === 'file') s.engine.readFile(repo, sel.path).then(setText).catch(() => setText(''))
    if (mode === 'blame' && s.engine.blame) s.engine.blame(repo, sel.path).then(setBlame).catch(() => setBlame([]))
    if (mode === 'history') s.engine.fileLog(repo, sel.path).then(setHist).catch(() => setHist([]))
  }, [mode, sel, repo, s.engine, s.version, cli])

  const actions = useMemo<HunkAction[]>(() => {
    if (!s.caps.hunkStaging || !s.engine.stagePatch || conflicted) return []
    if (sel.staged)
      return [{ label: t('Unstage hunk'), linesLabel: t('Unstage lines'), tone: 'del', rule: 'reverse', run: (p) => s.run(t('Unstaging…'), () => s.engine.stagePatch!(repo, p, true)) }]
    const out: HunkAction[] = []
    if (s.engine.discardPatch)
      out.push({
        label: t('Discard hunk'),
        linesLabel: t('Discard lines'),
        tone: 'del',
        rule: 'reverse',
        run: (p) => confirm(t("Discard those changes from the file? This can't be undone.")) && s.run(t('Discarding…'), () => s.engine.discardPatch!(repo, p), t('Discarded')),
      })
    out.push({ label: t('Stage hunk'), linesLabel: t('Stage lines'), tone: 'add', rule: 'forward', run: (p) => s.run(t('Staging…'), () => s.engine.stagePatch!(repo, p)) })
    return out
  }, [s.caps.hunkStaging, s.engine, sel, conflicted, repo]) // eslint-disable-line

  // saltar al cambio anterior o siguiente
  const jump = (dirn: 1 | -1) => {
    const el = body.current
    if (!el) return
    const marks = [...el.querySelectorAll<HTMLElement>('[data-chg]')]
    const top = el.getBoundingClientRect().top
    const cur = 24
    const pos = marks.map((m) => m.getBoundingClientRect().top - top)
    const target = dirn > 0 ? marks[pos.findIndex((p) => p > cur + 4)] : marks[pos.map((p, i) => [p, i] as const).filter(([p]) => p < cur - 4).pop()?.[1] ?? -1]
    if (target) el.scrollBy({ top: target.getBoundingClientRect().top - top - cur, behavior: 'smooth' })
  }

  const saveEdit = async () => {
    if (editing === null) return
    const ok = await s.run(t('Saving…'), () => s.engine.writeFile(repo, sel.path, editing), t('File saved'))
    if (ok !== undefined) {
      setText(editing)
      setEditing(null)
    }
  }

  return (
    <>
      <div className="wip-file-head">
        {embedded && (
          <button className="btn ghost sm" onClick={() => setSel(null)} title={t('Back to history')}>
            <Icon name="chevron" size={12} style={{ transform: 'rotate(90deg)' }} /> {t('History')}
          </button>
        )}
        <Icon name="edit" size={14} />
        <span className="ellipsis" style={{ flex: 1 }} title={sel.path}>
          <span className="muted">{dir}</span>
          <b>{name}</b>
        </span>
        {!conflicted && (
          <button className={`wip-btn ${sel.staged ? 'del' : 'add'}`} onClick={onStageToggle}>
            {sel.staged ? t('Unstage file') : t('Stage file')}
          </button>
        )}
        {conflicted && (
          <button className="wip-btn del" onClick={() => nav('/conflicts')}>
            {t('Resolve conflict')}
          </button>
        )}
        <button className="icon-btn" title={t('Close')} onClick={() => setSel(null)}>
          <Icon name="x" />
        </button>
      </div>
      <div className="wip-tools">
        <button className="btn sm secondary" onClick={() => (setMode('file'), s.engine.readFile(repo, sel.path).then((content) => setEditing(content)))}>
          <Icon name="edit" size={13} /> {t('Edit')}
        </button>
        <div className="seg">
          <button className={!sel.staged ? 'on' : ''} disabled={sel.staged && !hasOther} onClick={() => setSel({ path: sel.path, staged: false })}>
            {t('Unstaged')}
          </button>
          <button className={sel.staged ? 'on' : ''} disabled={!sel.staged && !hasOther} onClick={() => setSel({ path: sel.path, staged: true })}>
            {t('Staged')}
          </button>
        </div>
        <div className="seg">
          <button className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')}>
            {t('File')}
          </button>
          <button className={mode === 'diff' ? 'on' : ''} onClick={() => setMode('diff')}>
            {t('Diff')}
          </button>
        </div>
        <div className="seg">
          {s.engine.blame && s.caps.blame && (
            <button className={mode === 'blame' ? 'on' : ''} onClick={() => setMode('blame')}>
              {t('Blame')}
            </button>
          )}
          <button className={mode === 'history' ? 'on' : ''} onClick={() => setMode('history')}>
            {t('History')}
          </button>
        </div>
        <span className="spacer" />
        {mode === 'diff' && (
          <>
            <div className="seg">
              <button title={t('Previous change')} onClick={() => jump(-1)}>
                <Icon name="chevron" size={13} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <button title={t('Next change')} onClick={() => jump(1)}>
                <Icon name="chevron" size={13} />
              </button>
            </div>
            <div className="seg">
              <button className={diffMode === 'hunks' ? 'on' : ''} title={t('Hunks only')} onClick={() => setDiffMode('hunks')}>
                {t('Hunks')}
              </button>
              <button className={diffMode === 'inline' ? 'on' : ''} title={t('Full file with changes')} onClick={() => setDiffMode('inline')}>
                {t('Full')}
              </button>
              <button className={diffMode === 'split' ? 'on' : ''} title={t('Side by side')} onClick={() => setDiffMode('split')}>
                {t('Side by side')}
              </button>
            </div>
          </>
        )}
        <div className="seg">
          <button className={wrap ? 'on' : ''} title={t('Wrap long lines')} onClick={() => setWrap(!wrap)}>
            ¶
          </button>
        </div>
      </div>
      <div className="wip-body" ref={body}>
        {mode === 'diff' &&
          (diff === null ? (
            <div className="empty">{t('Loading…')}</div>
          ) : (
            <DiffView diff={diff} path={sel.path} actions={actions} layout={(diffMode === 'split' ? 'split' : 'unified') as DiffLayout} wrap={wrap} />
          ))}
        {mode === 'file' &&
          (editing !== null ? (
            <div className="col" style={{ height: '100%', gap: 0 }}>
              <div className="row" style={{ padding: '6px 12px', borderBottom: '1px solid var(--line)' }}>
                <span className="small muted">{t('Editing the file on your computer')}</span>
                <span className="spacer" />
                <button className="btn sm ghost" onClick={() => setEditing(null)}>
                  {t('Cancel')}
                </button>
                <button className="btn sm primary" onClick={saveEdit}>
                  {t('Save')}
                </button>
              </div>
              <textarea
                className="code-edit"
                value={editing}
                spellCheck={false}
                onChange={(e) => setEditing(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                    e.preventDefault()
                    saveEdit()
                  }
                }}
              />
            </div>
          ) : text === null ? (
            <div className="empty">{t('Loading…')}</div>
          ) : (
            <CodeView text={text} path={sel.path} wrap={wrap} />
          ))}
        {mode === 'blame' && (blame === null ? <div className="empty">{t('Loading…')}</div> : <BlameView lines={blame} path={sel.path} onOpen={(sha) => nav(`/history?sha=${sha}`)} />)}
        {mode === 'history' &&
          (hist === null ? (
            <div className="empty">{t('Loading…')}</div>
          ) : hist.length ? (
            hist.map((c) => (
              <div key={c.sha} className="list-row" onClick={() => nav(`/history?sha=${c.sha}`)}>
                <span className="mono small muted">{c.sha.slice(0, 7)}</span>
                <span className="ellipsis" style={{ flex: 1 }}>
                  {c.subject}
                </span>
                <span className="small muted">{c.author}</span>
                <span className="small muted">{ago(c.date)}</span>
              </div>
            ))
          ) : (
            <div className="empty">{t('New file: no commits yet.')}</div>
          ))}
      </div>
    </>
  )
}

function BlameView({ lines, path, onOpen }: { lines: BlameLine[]; path: string; onOpen: (sha: string) => void }) {
  const lang = langFor(path)
  if (!lines.length) return <div className="empty">{t("No blame: the file isn't in any commit yet.")}</div>
  return (
    <div className="diff">
      <table>
        <tbody>
          {lines.map((l, i) => {
            const first = i === 0 || lines[i - 1].sha !== l.sha
            const uncommitted = /^0+$/.test(l.sha)
            return (
              <tr key={i} className={`blame-row ${first ? 'first' : ''}`}>
                <td className="meta" title={first ? l.summary : undefined} onClick={() => !uncommitted && onOpen(l.sha)}>
                  {first ? (uncommitted ? t('Uncommitted') : `${l.sha.slice(0, 7)} · ${l.author.split(' ')[0]} · ${ago(l.date)}`) : ''}
                </td>
                <td className="ln">{l.line}</td>
                <td className="code">{(lang ? highlight(l.content, lang) : l.content) || ' '}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
