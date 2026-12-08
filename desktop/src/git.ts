// Motor de escritorio: ejecuta el git del sistema. Lo usan el proceso main de Electron (por IPC)
// y el bridge de desarrollo (por HTTP local). Respeta la config del usuario: llaves SSH,
// credential helpers, firma GPG/SSH, hooks.
import { spawn } from 'node:child_process'
import { promises as fs, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  Auth, BlameLine, Branch, Capabilities, Commit, CommitFile, ConflictVersions, FileChange,
  FileStatusCode, LogOptions, RebaseStep, ReflogEntry, Remote, RepoState, Stash, Tag, Worktree,
} from '../../app/src/lib/git/types'

function gitBinary(): string {
  if (process.env.GITOS_GIT) return process.env.GITOS_GIT
  // En macOS sin la licencia de Xcode aceptada /usr/bin/git falla; el de CommandLineTools no.
  const clt = '/Library/Developer/CommandLineTools/usr/bin/git'
  if (process.platform === 'darwin' && existsSync(clt)) return clt
  return 'git'
}
const GIT = gitBinary()

export class GitError extends Error {
  constructor(message: string, public stderr: string, public code: number, public args: string[]) {
    super(message)
  }
}

interface RunOpts {
  cwd?: string
  input?: string
  auth?: Auth
  url?: string // para limitar la cabecera de auth al host
  env?: Record<string, string>
  allowFail?: boolean
  onStderr?: (chunk: string) => void
}

function authArgs(auth?: Auth, url?: string): string[] {
  if (!auth) return []
  const header = 'Authorization: Basic ' + Buffer.from(`${auth.username}:${auth.password}`).toString('base64')
  let scope = ''
  try {
    if (url && /^https?:/.test(url)) {
      const u = new URL(url)
      scope = `${u.protocol}//${u.host}/.`
    }
  } catch { /* ignore */ }
  return ['-c', `http.${scope}extraheader=${header}`]
}

export function run(args: string[], opts: RunOpts = {}): Promise<{ stdout: string; stderr: string; code: number }> {
  const full = [...authArgs(opts.auth, opts.url), '-c', 'core.quotepath=false', '-c', 'color.ui=false', ...args]
  return new Promise((resolve, reject) => {
    const child = spawn(GIT, full, {
      cwd: opts.cwd,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_OPTIONAL_LOCKS: '0',
        LC_ALL: 'C',
        ...opts.env,
      },
    })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (d) => out.push(d))
    child.stderr.on('data', (d) => {
      err.push(d)
      opts.onStderr?.(d.toString())
    })
    child.on('error', reject)
    child.on('close', (code) => {
      const stdout = Buffer.concat(out).toString('utf8')
      const stderr = Buffer.concat(err).toString('utf8')
      if (code !== 0 && !opts.allowFail) {
        const msg = (stderr || stdout).trim().split('\n').filter((l) => !l.startsWith('hint:')).join('\n')
        reject(new GitError(msg || `git ${args[0]} failed (${code})`, stderr, code ?? -1, args))
      } else resolve({ stdout, stderr, code: code ?? 0 })
    })
    if (opts.input !== undefined) child.stdin.end(opts.input)
    else child.stdin.end()
  })
}

const git = async (repo: string, args: string[], opts: RunOpts = {}) => (await run(args, { cwd: repo, ...opts })).stdout

async function remoteUrl(repo: string, remote = 'origin'): Promise<string | undefined> {
  const r = await run(['remote', 'get-url', remote], { cwd: repo, allowFail: true })
  return r.code === 0 ? r.stdout.trim() : undefined
}

// ---------- estado ----------

function parseStatus(raw: string): FileChange[] {
  const files: FileChange[] = []
  const parts = raw.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (!p) continue
    if (p.startsWith('1 ')) {
      const f = p.split(' ')
      files.push({ index: f[1][0] as FileStatusCode | ' ', worktree: f[1][1] as FileStatusCode | ' ', path: f.slice(8).join(' ') })
    } else if (p.startsWith('2 ')) {
      const f = p.split(' ')
      files.push({ index: f[1][0] as FileStatusCode | ' ', worktree: f[1][1] as FileStatusCode | ' ', path: f.slice(9).join(' '), oldPath: parts[++i] })
    } else if (p.startsWith('u ')) {
      const f = p.split(' ')
      files.push({ index: 'U', worktree: 'U', path: f.slice(10).join(' '), conflicted: true })
    } else if (p.startsWith('? ')) {
      files.push({ index: ' ', worktree: '?', path: p.slice(2) })
    }
  }
  for (const f of files) {
    if ((f.index as string) === '.') f.index = ' '
    if ((f.worktree as string) === '.') f.worktree = ' '
  }
  return files
}

async function operation(repo: string): Promise<RepoState['operation']> {
  const gitDir = (await git(repo, ['rev-parse', '--absolute-git-dir'])).trim()
  if (existsSync(path.join(gitDir, 'rebase-merge')) || existsSync(path.join(gitDir, 'rebase-apply'))) return 'rebase'
  if (existsSync(path.join(gitDir, 'MERGE_HEAD'))) return 'merge'
  if (existsSync(path.join(gitDir, 'CHERRY_PICK_HEAD'))) return 'cherry-pick'
  if (existsSync(path.join(gitDir, 'REVERT_HEAD'))) return 'revert'
  return null
}

export async function state(repo: string): Promise<RepoState> {
  const raw = await git(repo, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all'])
  let head: string | null = null
  let headSha: string | null = null
  let upstream: string | null = null
  let ahead = 0
  let behind = 0
  for (const line of raw.split('\0')) {
    if (line.startsWith('# branch.oid ')) headSha = line.slice(13) === '(initial)' ? null : line.slice(13)
    else if (line.startsWith('# branch.head ')) head = line.slice(14) === '(detached)' ? null : line.slice(14)
    else if (line.startsWith('# branch.upstream ')) upstream = line.slice(18)
    else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+) -(\d+)/)
      if (m) { ahead = +m[1]; behind = +m[2] }
    }
  }
  const root = (await git(repo, ['rev-parse', '--show-toplevel'])).trim()
  return {
    path: root,
    name: path.basename(root),
    head,
    headSha,
    detached: head === null,
    upstream,
    ahead,
    behind,
    operation: await operation(repo),
    remotes: await remotes(repo),
    files: parseStatus(raw.split('\0').filter((l) => !l.startsWith('# ')).join('\0')),
  }
}

// ---------- historial ----------

const SEP = '\x1f'
const REC = '\x1e'
const LOG_FMT = ['%H', '%P', '%an', '%ae', '%at', '%s', '%b', '%D'].join(SEP) + REC

function parseLog(raw: string): Commit[] {
  return raw.split(REC).map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
    const [sha, parents, author, email, date, subject, body, refs] = r.split(SEP)
    return {
      sha,
      parents: parents ? parents.split(' ') : [],
      author,
      email,
      date: +date,
      subject,
      body: (body || '').trim(),
      // «grafted» marca el borde de un clon superficial: no es una rama
      refs: refs ? refs.split(', ').map((s) => s.trim()).filter((s) => s && s !== 'grafted') : [],
    }
  })
}

export async function log(repo: string, o: LogOptions = {}): Promise<Commit[]> {
  const args = ['log', `--format=${LOG_FMT}`, '--date-order', `--max-count=${o.maxCount ?? 400}`]
  if (o.skip) args.push(`--skip=${o.skip}`)
  if (o.author) args.push(`--author=${o.author}`)
  if (o.grep) args.push(`--grep=${o.grep}`, '-i')
  if (o.all !== false && !o.ref) args.push('--branches', '--remotes', '--tags', 'HEAD')
  if (o.ref) args.push(o.ref)
  if (o.path) args.push('--', o.path)
  const r = await run(args, { cwd: repo, allowFail: true })
  if (r.code !== 0) {
    if (/does not have any commits|bad default revision|unknown revision/.test(r.stderr)) return []
    throw new GitError(r.stderr.trim(), r.stderr, r.code, args)
  }
  return parseLog(r.stdout)
}

function parseNumstat(numstat: string, namestatus: string): CommitFile[] {
  const files: CommitFile[] = []
  const ns = namestatus.split('\0').filter(Boolean)
  const statusByPath = new Map<string, { status: FileStatusCode; oldPath?: string }>()
  for (let i = 0; i < ns.length; i++) {
    const code = ns[i][0] as FileStatusCode
    if (code === 'R' || code === 'C') {
      const oldPath = ns[++i]
      const newPath = ns[++i]
      statusByPath.set(newPath, { status: code, oldPath })
    } else {
      statusByPath.set(ns[++i], { status: code })
    }
  }
  const parts = numstat.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].replace(/^\n/, '')
    if (!p) continue
    const [a, d, file] = p.split('\t')
    let filePath = file
    if (file === '' || file === undefined) {
      // rename: siguiente dos entradas son old y new
      i++
      filePath = parts[++i]
    }
    const st = statusByPath.get(filePath) ?? { status: 'M' as FileStatusCode }
    files.push({
      path: filePath,
      oldPath: st.oldPath,
      status: st.status,
      additions: a === '-' ? 0 : +a,
      deletions: d === '-' ? 0 : +d,
      binary: a === '-',
    })
  }
  return files
}

export async function commitFiles(repo: string, sha: string): Promise<CommitFile[]> {
  const parents = (await git(repo, ['rev-list', '--parents', '-n', '1', sha])).trim().split(' ').slice(1)
  const base = parents[0] ?? '4b825dc642cb6eb9a060e54bf8d69288fbee4904' // árbol vacío
  return diffRefs(repo, base, sha)
}

export async function diffRefs(repo: string, from: string, to: string): Promise<CommitFile[]> {
  const numstat = await git(repo, ['diff', '--numstat', '-z', '-M', from, to])
  const namestatus = await git(repo, ['diff', '--name-status', '-z', '-M', from, to])
  return parseNumstat(numstat, namestatus)
}

export async function diffFile(repo: string, a: { path: string; sha?: string; staged?: boolean; from?: string; to?: string; context?: number }): Promise<string> {
  const U = a.context != null ? [`-U${a.context}`] : []
  if (a.from && a.to) return git(repo, ['diff', '-M', ...U, a.from, a.to, '--', a.path])
  if (a.sha) {
    const out = await git(repo, ['show', '--format=', '-M', ...U, a.sha, '--', a.path])
    return out
  }
  if (a.staged) return git(repo, ['diff', '--cached', '-M', ...U, '--', a.path])
  // sin seguimiento: mostrar el archivo completo como agregado
  const tracked = await run(['ls-files', '--error-unmatch', '--', a.path], { cwd: repo, allowFail: true })
  if (tracked.code !== 0) {
    const r = await run(['diff', '--no-index', ...U, '--', '/dev/null', a.path], { cwd: repo, allowFail: true })
    return r.stdout
  }
  return git(repo, ['diff', '-M', ...U, '--', a.path])
}

// ---------- staging y commit ----------

export async function stage(repo: string, paths: string[]) {
  await git(repo, ['add', '-A', '--', ...paths])
}
export async function unstage(repo: string, paths: string[]) {
  const hasHead = (await run(['rev-parse', '--verify', 'HEAD'], { cwd: repo, allowFail: true })).code === 0
  if (hasHead) await git(repo, ['reset', '-q', 'HEAD', '--', ...paths])
  else await git(repo, ['rm', '--cached', '-r', '-q', '--', ...paths])
}
export async function discard(repo: string, paths: string[]) {
  const st = await state(repo)
  const untracked = st.files.filter((f) => f.worktree === '?' && paths.includes(f.path)).map((f) => f.path)
  const tracked = paths.filter((p) => !untracked.includes(p))
  if (tracked.length) await git(repo, ['checkout', 'HEAD', '--', ...tracked]).catch(() => git(repo, ['checkout', '--', ...tracked]))
  for (const u of untracked) await fs.rm(path.join(repo, u), { force: true, recursive: true })
}
export async function stagePatch(repo: string, patch: string, reverse = false) {
  const args = ['apply', '--cached', '--recount', '--unidiff-zero', '--whitespace=nowarn']
  if (reverse) args.push('-R')
  args.push('-')
  await git(repo, args, { input: patch })
}
/** Descarta del árbol de trabajo un hunk o unas líneas (el parche viene del diff sin agregar). */
export async function discardPatch(repo: string, patch: string) {
  await git(repo, ['apply', '-R', '--recount', '--unidiff-zero', '--whitespace=nowarn', '-'], { input: patch })
}
export async function commit(repo: string, message: string, o: { amend?: boolean; author?: { name: string; email: string } } = {}) {
  const args = ['commit', '-F', '-']
  if (o.amend) args.push('--amend')
  if (o.author) args.push(`--author=${o.author.name} <${o.author.email}>`)
  await git(repo, args, { input: message })
  return (await git(repo, ['rev-parse', 'HEAD'])).trim()
}

// ---------- ramas ----------

export async function branches(repo: string): Promise<Branch[]> {
  const fmt = ['%(refname)', '%(objectname)', '%(upstream:short)', '%(upstream:track,nobracket)', '%(HEAD)', '%(committerdate:unix)', '%(contents:subject)'].join(SEP)
  const raw = await git(repo, ['for-each-ref', `--format=${fmt}`, 'refs/heads', 'refs/remotes'])
  const list: Branch[] = []
  for (const line of raw.split('\n').filter(Boolean)) {
    const [ref, sha, upstream, track, head, date, subject] = line.split(SEP)
    if (ref.endsWith('/HEAD')) continue
    const isRemote = ref.startsWith('refs/remotes/')
    const name = ref.replace(/^refs\/(heads|remotes)\//, '')
    const ahead = +(track.match(/ahead (\d+)/)?.[1] ?? 0)
    const behind = +(track.match(/behind (\d+)/)?.[1] ?? 0)
    list.push({
      name,
      remote: isRemote ? name.split('/')[0] : null,
      sha,
      upstream: upstream || null,
      ahead,
      behind,
      current: head === '*',
      date: +date,
      subject,
    })
  }
  return list
}
export async function createBranch(repo: string, name: string, from?: string, checkout = true) {
  if (checkout) await git(repo, ['checkout', '-b', name, ...(from ? [from] : [])])
  else await git(repo, ['branch', name, ...(from ? [from] : [])])
}
export async function deleteBranch(repo: string, name: string, force = false) {
  await git(repo, ['branch', force ? '-D' : '-d', name])
}
export async function deleteRemoteBranch(repo: string, remote: string, name: string, auth?: Auth) {
  await git(repo, ['push', remote, '--delete', name], { auth, url: await remoteUrl(repo, remote) })
}
export async function renameBranch(repo: string, from: string, to: string) {
  await git(repo, ['branch', '-m', from, to])
}
export async function checkout(repo: string, ref: string) {
  // si es una rama remota sin local, crear la local con tracking
  const remotes = (await git(repo, ['remote'])).split('\n').filter(Boolean)
  const remote = remotes.find((r) => ref.startsWith(r + '/'))
  if (remote) {
    const local = ref.slice(remote.length + 1)
    const exists = (await run(['rev-parse', '--verify', `refs/heads/${local}`], { cwd: repo, allowFail: true })).code === 0
    if (exists) await git(repo, ['checkout', local])
    else await git(repo, ['checkout', '-b', local, '--track', ref])
    return
  }
  await git(repo, ['checkout', ref])
}
export async function setUpstream(repo: string, branch: string, upstream: string) {
  await git(repo, ['branch', `--set-upstream-to=${upstream}`, branch])
}

// ---------- remotos ----------

export async function fetch(repo: string, o: { remote?: string; prune?: boolean; auth?: Auth } = {}) {
  const args = ['fetch', o.remote ?? '--all', '--tags']
  if (o.prune !== false) args.push('--prune')
  await git(repo, args, { auth: o.auth, url: await remoteUrl(repo, o.remote ?? 'origin') })
}
export async function isShallow(repo: string) {
  return (await git(repo, ['rev-parse', '--is-shallow-repository'])).trim() === 'true'
}
export async function deepen(repo: string, by: number, auth?: Auth) {
  await git(repo, ['fetch', `--deepen=${Math.max(1, Math.floor(by))}`], { auth, url: await remoteUrl(repo, 'origin') })
}
export async function pull(repo: string, o: { remote?: string; branch?: string; rebase?: boolean; auth?: Auth } = {}) {
  const args = ['pull', o.rebase ? '--rebase' : '--no-rebase']
  if (o.remote) args.push(o.remote)
  if (o.branch) args.push(o.branch)
  const r = await run(args, { cwd: repo, auth: o.auth, url: await remoteUrl(repo, o.remote ?? 'origin') })
  return (r.stdout + r.stderr).trim()
}
export async function push(repo: string, o: { remote?: string; branch?: string; force?: boolean; setUpstream?: boolean; tags?: boolean; auth?: Auth } = {}) {
  const st = await state(repo)
  const remote = o.remote ?? (st.upstream ? st.upstream.split('/')[0] : 'origin')
  const branch = o.branch ?? st.head
  const args = ['push']
  if (o.force) args.push('--force-with-lease')
  if (o.setUpstream || !st.upstream) args.push('-u')
  if (o.tags) args.push('--tags')
  args.push(remote)
  if (branch && !o.tags) args.push(branch)
  const r = await run(args, { cwd: repo, auth: o.auth, url: await remoteUrl(repo, remote) })
  return (r.stdout + r.stderr).trim()
}
export async function worktrees(repo: string): Promise<Worktree[]> {
  const out = await git(repo, ['worktree', 'list', '--porcelain'])
  const here = await fs.realpath(repo).catch(() => repo)
  const list: Worktree[] = []
  for (const block of out.split(/\n\n+/).filter((b) => b.trim())) {
    const lines = block.split('\n')
    const get = (k: string) => lines.find((l) => l === k || l.startsWith(k + ' '))
    const p = get('worktree')?.slice(9) ?? ''
    if (get('bare')) continue
    const real = await fs.realpath(p).catch(() => p)
    list.push({
      path: p,
      branch: get('branch')?.slice(7).replace(/^refs\/heads\//, '') ?? null,
      sha: get('HEAD')?.slice(5) ?? '',
      main: list.length === 0,
      current: real === here,
      locked: !!get('locked'),
    })
  }
  return list
}
export async function addWorktree(repo: string, dir: string, branch: string, opts: { create?: boolean; from?: string } = {}) {
  const args = ['worktree', 'add']
  if (opts.create) args.push('-b', branch, dir, ...(opts.from ? [opts.from] : []))
  else args.push(dir, branch)
  await git(repo, args)
  return dir
}
export async function removeWorktree(repo: string, dir: string, force = false) {
  await git(repo, ['worktree', 'remove', ...(force ? ['--force'] : []), dir])
}
export async function remotes(repo: string): Promise<Remote[]> {
  const raw = await git(repo, ['remote', '-v'])
  const map = new Map<string, string>()
  for (const l of raw.split('\n').filter(Boolean)) {
    const [name, url] = l.split(/\s+/)
    if (!map.has(name)) map.set(name, url)
  }
  return [...map].map(([name, url]) => ({ name, url }))
}
export async function addRemote(repo: string, name: string, url: string) {
  await git(repo, ['remote', 'add', name, url])
}
export async function removeRemote(repo: string, name: string) {
  await git(repo, ['remote', 'remove', name])
}

// ---------- integración ----------

export async function merge(repo: string, ref: string, o: { noFf?: boolean; squash?: boolean; message?: string } = {}) {
  const args = ['merge']
  if (o.noFf) args.push('--no-ff')
  if (o.squash) args.push('--squash')
  if (o.message) args.push('-m', o.message)
  else args.push('--no-edit')
  args.push(ref)
  const r = await run(args, { cwd: repo })
  return (r.stdout + r.stderr).trim()
}
export async function rebase(repo: string, onto: string) {
  const r = await run(['rebase', onto], { cwd: repo })
  return (r.stdout + r.stderr).trim()
}
export async function rebaseInteractive(repo: string, base: string, steps: RebaseStep[]) {
  // El todo se arma con un GIT_SEQUENCE_EDITOR que copia nuestro archivo; los reword usan GIT_EDITOR
  // con un script que escribe el mensaje pedido en orden.
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'gitos-rebase-'))
  const todo = steps.map((s) => `${s.action} ${s.sha} ${s.subject}`).join('\n') + '\n'
  const todoFile = path.join(tmp, 'todo')
  await fs.writeFile(todoFile, todo)
  const rewords = steps.filter((s) => s.action === 'reword' || s.action === 'squash')
  const msgDir = path.join(tmp, 'msgs')
  await fs.mkdir(msgDir)
  for (let i = 0; i < rewords.length; i++) await fs.writeFile(path.join(msgDir, String(i)), rewords[i].message ?? rewords[i].subject)
  const counter = path.join(tmp, 'counter')
  await fs.writeFile(counter, '0')
  const editor = path.join(tmp, 'editor.sh')
  await fs.writeFile(editor, `#!/bin/sh\nn=$(cat "${counter}")\nif [ -f "${msgDir}/$n" ]; then cp "${msgDir}/$n" "$1"; fi\necho $((n+1)) > "${counter}"\n`, { mode: 0o755 })
  const seq = path.join(tmp, 'seq.sh')
  await fs.writeFile(seq, `#!/bin/sh\ncp "${todoFile}" "$1"\n`, { mode: 0o755 })
  try {
    const r = await run(['rebase', '-i', base], { cwd: repo, env: { GIT_SEQUENCE_EDITOR: seq, GIT_EDITOR: editor } })
    return (r.stdout + r.stderr).trim()
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
}
export async function abortOperation(repo: string) {
  const op = await operation(repo)
  if (!op) return
  await git(repo, [op, '--abort'])
}
export async function continueOperation(repo: string) {
  const op = await operation(repo)
  if (!op) return ''
  if (op === 'merge') {
    const r = await run(['commit', '--no-edit'], { cwd: repo })
    return r.stdout
  }
  const r = await run([op, '--continue'], { cwd: repo, env: { GIT_EDITOR: 'true' } })
  return (r.stdout + r.stderr).trim()
}
export async function cherryPick(repo: string, sha: string) {
  return (await git(repo, ['cherry-pick', sha])).trim()
}
export async function revert(repo: string, sha: string) {
  return (await git(repo, ['revert', '--no-edit', sha])).trim()
}
export async function reset(repo: string, ref: string, mode: 'soft' | 'mixed' | 'hard') {
  await git(repo, ['reset', `--${mode}`, ref])
}

// ---------- conflictos ----------

async function showStage(repo: string, n: number, p: string): Promise<string | null> {
  const r = await run(['show', `:${n}:${p}`], { cwd: repo, allowFail: true })
  return r.code === 0 ? r.stdout : null
}
export async function conflictVersions(repo: string, p: string): Promise<ConflictVersions> {
  return {
    base: await showStage(repo, 1, p),
    ours: await showStage(repo, 2, p),
    theirs: await showStage(repo, 3, p),
    merged: await fs.readFile(path.join(repo, p), 'utf8').catch(() => ''),
  }
}
export async function resolveConflict(repo: string, p: string, content: string) {
  await fs.writeFile(path.join(repo, p), content)
  await git(repo, ['add', '--', p])
}

// ---------- stash ----------

export async function stashes(repo: string): Promise<Stash[]> {
  const raw = await git(repo, ['stash', 'list', `--format=%gd${SEP}%gs${SEP}%at`])
  return raw.split('\n').filter(Boolean).map((l, i) => {
    const [ref, message, date] = l.split(SEP)
    return { index: i, ref, message, date: +date }
  })
}
export async function stashPush(repo: string, message?: string, includeUntracked = true) {
  const args = ['stash', 'push']
  if (includeUntracked) args.push('-u')
  if (message) args.push('-m', message)
  await git(repo, args)
}
export async function stashApply(repo: string, index: number, pop = false) {
  await git(repo, ['stash', pop ? 'pop' : 'apply', `stash@{${index}}`])
}
export async function stashDrop(repo: string, index: number) {
  await git(repo, ['stash', 'drop', `stash@{${index}}`])
}

// ---------- tags ----------

export async function tags(repo: string): Promise<Tag[]> {
  const raw = await git(repo, ['for-each-ref', '--sort=-creatordate', `--format=%(refname:short)${SEP}%(objectname)${SEP}%(*objectname)${SEP}%(creatordate:unix)${SEP}%(contents:subject)`, 'refs/tags'])
  return raw.split('\n').filter(Boolean).map((l) => {
    const [name, sha, peeled, date, subject] = l.split(SEP)
    return { name, sha: peeled || sha, date: +date, subject }
  })
}
export async function createTag(repo: string, name: string, ref?: string, message?: string) {
  const args = ['tag']
  if (message) args.push('-a', name, '-m', message)
  else args.push(name)
  if (ref) args.push(ref)
  await git(repo, args)
}
export async function deleteTag(repo: string, name: string) {
  await git(repo, ['tag', '-d', name])
}

// ---------- archivos ----------

export async function blame(repo: string, p: string, ref?: string): Promise<BlameLine[]> {
  const raw = await git(repo, ['blame', '--porcelain', ...(ref ? [ref] : []), '--', p])
  const lines: BlameLine[] = []
  const meta = new Map<string, { author: string; date: number; summary: string }>()
  const rows = raw.split('\n')
  let cur: { sha: string; line: number } | null = null
  let pending: { author?: string; date?: number; summary?: string } = {}
  for (const row of rows) {
    const head = row.match(/^([0-9a-f]{40}) \d+ (\d+)/)
    if (head) {
      cur = { sha: head[1], line: +head[2] }
      pending = {}
      continue
    }
    if (!cur) continue
    if (row.startsWith('author ')) pending.author = row.slice(7)
    else if (row.startsWith('author-time ')) pending.date = +row.slice(12)
    else if (row.startsWith('summary ')) pending.summary = row.slice(8)
    else if (row.startsWith('\t')) {
      if (pending.author) meta.set(cur.sha, { author: pending.author, date: pending.date ?? 0, summary: pending.summary ?? '' })
      const m = meta.get(cur.sha) ?? { author: '', date: 0, summary: '' }
      lines.push({ sha: cur.sha, ...m, line: cur.line, content: row.slice(1) })
      cur = null
    }
  }
  return lines
}
export async function fileLog(repo: string, p: string): Promise<Commit[]> {
  const raw = await git(repo, ['log', '--follow', `--format=${LOG_FMT}`, '--max-count=200', '--', p])
  return parseLog(raw)
}
export async function reflog(repo: string): Promise<ReflogEntry[]> {
  const raw = await git(repo, ['reflog', `--format=%H${SEP}%gd${SEP}%gs${SEP}%ct`, '-n', '200'])
  return raw.split('\n').filter(Boolean).map((l) => {
    const [sha, ref, message, date] = l.split(SEP)
    return { sha, ref, message, date: +date }
  })
}
function safeJoin(repo: string, p: string) {
  const full = path.resolve(repo, p)
  if (!full.startsWith(path.resolve(repo))) throw new Error('Path is outside the repository')
  return full
}
export async function readFile(repo: string, p: string, ref?: string) {
  if (ref) return git(repo, ['show', `${ref}:${p}`])
  return fs.readFile(safeJoin(repo, p), 'utf8')
}
export async function writeFile(repo: string, p: string, content: string) {
  const full = safeJoin(repo, p)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, content)
}
export async function listFiles(repo: string, ref?: string) {
  const raw = ref ? await git(repo, ['ls-tree', '-r', '--name-only', ref]) : await git(repo, ['ls-files', '--cached', '--others', '--exclude-standard'])
  return raw.split('\n').filter(Boolean)
}
export async function config(repo: string | null, key: string, value?: string) {
  const scope = repo ? [] : ['--global']
  if (value !== undefined) {
    await run(['config', ...scope, key, value], { cwd: repo ?? os.homedir() })
    return value
  }
  const r = await run(['config', ...scope, '--get', key], { cwd: repo ?? os.homedir(), allowFail: true })
  return r.code === 0 ? r.stdout.trim() : null
}

// ---------- repos ----------

export async function clone(url: string, dir: string, auth?: Auth, onProgress?: (e: { phase: string; loaded?: number; total?: number }) => void) {
  await fs.mkdir(path.dirname(dir), { recursive: true })
  if (existsSync(dir) && (await fs.readdir(dir)).length) throw new Error(`The folder ${dir} already exists and is not empty`)
  await run(['clone', '--progress', url, dir], {
    auth,
    url,
    onStderr: (chunk) => {
      const m = chunk.match(/([A-Za-z ]+):\s+(\d+)% \((\d+)\/(\d+)\)/)
      if (m) onProgress?.({ phase: m[1].trim(), loaded: +m[3], total: +m[4] })
    },
  })
  return dir
}
export async function init(dir: string, defaultBranch = 'main') {
  await fs.mkdir(dir, { recursive: true })
  await run(['init', '-b', defaultBranch], { cwd: dir })
  return dir
}
export async function isRepo(dir: string) {
  if (!existsSync(dir)) return false
  const r = await run(['rev-parse', '--is-inside-work-tree'], { cwd: dir, allowFail: true })
  return r.code === 0 && r.stdout.trim() === 'true'
}
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'Pods', 'build', 'dist', 'target', 'Library', '.Trash'])
/** Busca repos git dentro de `root` (sin entrar en un repo ya encontrado). Para abrir de una vez una carpeta con muchos repos. */
export async function findRepos(root: string, maxDepth = 5, limit = 2000) {
  const found: string[] = []
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (found.length >= limit) return
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    if (entries.some((e) => e.name === '.git')) {
      found.push(dir)
      return
    }
    if (depth >= maxDepth) return
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue
      await walk(path.join(dir, e.name), depth + 1)
    }
  }
  await walk(root, 0)
  return found.sort((a, b) => a.localeCompare(b))
}
/** Comprueba que `dir` sea la raíz de un repo (no una subcarpeta, ni el home) antes de borrarlo. */
export async function repoRootForDelete(dir: string) {
  if (!path.isAbsolute(dir)) throw new Error('Invalid path')
  const real = await fs.realpath(dir)
  if (real === path.parse(real).root || real === (await fs.realpath(os.homedir()))) throw new Error('That folder cannot be deleted')
  const r = await run(['rev-parse', '--show-toplevel'], { cwd: real, allowFail: true })
  if (r.code !== 0 || (await fs.realpath(r.stdout.trim())) !== real) throw new Error(`${dir} is not the root of a git repository`)
  return real
}
/** Sin Electron (bridge de desarrollo) no hay papelera: se borra la carpeta. */
export async function deleteRepo(dir: string) {
  await fs.rm(await repoRootForDelete(dir), { recursive: true, force: true })
}
export async function defaultCloneDir() {
  return path.join(os.homedir(), 'Gitos')
}
export async function capabilities(): Promise<Capabilities> {
  return { engine: 'cli', rebaseInteractive: true, cherryPick: true, revert: true, blame: true, reflog: true, terminal: true, hunkStaging: true, openFolder: true }
}
export async function exec(repo: string, command: string) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    const shell = process.platform === 'win32' ? 'cmd.exe' : process.env.SHELL || '/bin/sh'
    const args = process.platform === 'win32' ? ['/c', command] : ['-lc', command]
    const child = spawn(shell, args, { cwd: repo, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGTERM'), 120_000)
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 0, stdout, stderr })
    })
  })
}
